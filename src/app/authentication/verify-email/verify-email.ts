import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Auth } from '../../shared/services/auth.service';
import { resendError } from '../../shared/resend-error';

type State = 'loading' | 'done' | 'invalid' | 'error';

/** Página a la que lleva el enlace del correo de confirmación. Funciona con o sin sesión. */
@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './verify-email.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmail implements OnDestroy {
  private auth = inject(Auth);
  private query = inject(ActivatedRoute).snapshot.queryParamMap;

  state = signal<State>('loading');
  sending = signal(false);
  /** Resultado de pedir otro enlace. */
  notice = signal<{ ok: boolean; text: string } | null>(null);
  loggedIn = signal(this.auth.isAuthenticated());

  constructor() {
    document.body.classList.add('authentication-background');
    this.verify();
  }

  ngOnDestroy(): void {
    document.body.classList.remove('authentication-background');
  }

  verify(): void {
    const id = this.query.get('id');
    const expires = this.query.get('expires');
    const signature = this.query.get('signature');
    if (!id || !expires || !signature) {
      this.state.set('invalid');
      return;
    }
    this.state.set('loading');
    this.auth.verifyEmail({ id, expires, signature }).subscribe({
      next: () => this.state.set('done'),
      error: (err) => this.state.set(err?.status === 422 ? 'invalid' : 'error'),
    });
  }

  resend(): void {
    if (this.sending()) return;
    this.sending.set(true);
    this.notice.set(null);
    this.auth.resendVerification().subscribe({
      next: (res) => {
        this.sending.set(false);
        this.notice.set({ ok: true, text: `Enviamos un enlace nuevo a ${res.email}.` });
      },
      error: (err) => {
        this.sending.set(false);
        if (err?.status === 409) this.state.set('done');
        else if (err?.status === 401) this.loggedIn.set(false);
        else this.notice.set({ ok: false, text: resendError(err) });
      },
    });
  }
}
