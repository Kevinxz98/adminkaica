import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Auth } from '../../shared/services/auth.service';

/** Página a la que lleva el enlace del correo para crear una contraseña nueva. */
@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPassword implements OnDestroy {
  private auth = inject(Auth);
  private query = inject(ActivatedRoute).snapshot.queryParamMap;
  private id = this.query.get('id');
  private token = this.query.get('token');

  form = inject(FormBuilder).nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
    password_confirmation: ['', Validators.required],
  });
  state = signal<'form' | 'done' | 'invalid'>(this.id && this.token ? 'form' : 'invalid');
  saving = signal(false);
  visible = signal(false);
  error = signal('');

  constructor() {
    document.body.classList.add('authentication-background');
  }

  ngOnDestroy(): void {
    document.body.classList.remove('authentication-background');
  }

  submit(): void {
    if (this.saving()) return;
    const { password, password_confirmation } = this.form.getRawValue();
    if (this.form.controls.password.invalid) {
      this.error.set('La contraseña debe tener entre 8 y 72 caracteres.');
      return;
    }
    if (password !== password_confirmation) {
      this.error.set('Las contraseñas no coinciden.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.auth.resetPassword({ id: this.id!, token: this.token!, password, password_confirmation }).subscribe({
      next: () => {
        this.saving.set(false);
        this.state.set('done');
      },
      error: (err) => {
        this.saving.set(false);
        if (err?.status === 410) {
          this.state.set('invalid');
          return;
        }
        const first = Object.values(err?.error?.errors ?? {})[0] as string[] | undefined;
        this.error.set(
          first?.[0] ??
            (err?.status === 0
              ? 'No hay conexión. Revisa tu internet e inténtalo de nuevo.'
              : err?.status === 429
                ? 'Hiciste demasiados intentos. Espera un minuto.'
                : 'No pudimos guardar la contraseña. Inténtalo de nuevo.')
        );
      },
    });
  }
}
