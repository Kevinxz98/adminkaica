import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Auth } from '../../shared/services/auth.service';

/** "¿Olvidaste tu contraseña?": pide el enlace para crear una nueva. */
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPassword implements OnDestroy {
  private auth = inject(Auth);

  email = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] });
  sending = signal(false);
  sentTo = signal('');
  error = signal('');

  constructor() {
    document.body.classList.add('authentication-background');
  }

  ngOnDestroy(): void {
    document.body.classList.remove('authentication-background');
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.sending()) return;
    if (this.email.invalid) {
      this.error.set('Escribe un correo válido.');
      return;
    }
    const email = this.email.value.trim();
    this.sending.set(true);
    this.error.set('');
    this.auth.forgotPassword(email).subscribe({
      next: () => {
        this.sending.set(false);
        this.sentTo.set(email);
      },
      error: (err) => {
        this.sending.set(false);
        this.error.set(
          err?.status === 0
            ? 'No hay conexión. Revisa tu internet e inténtalo de nuevo.'
            : err?.status === 429
              ? 'Hiciste demasiados intentos. Espera un minuto.'
              : err?.status === 422
                ? 'Escribe un correo válido.'
                : 'No pudimos enviar la solicitud. Inténtalo de nuevo más tarde.'
        );
      },
    });
  }
}
