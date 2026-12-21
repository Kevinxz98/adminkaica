import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ToastrService } from 'ngx-toastr';
import { resendError } from '../../resend-error';
import { Auth } from '../../services/auth.service';

/** Aviso para quien todavía no ha confirmado su correo. No bloquea el panel. */
@Component({
  selector: 'app-verify-email-banner',
  standalone: true,
  template: `
    @if (pendingEmail(); as email) {
      <div class="alert alert-warning d-flex flex-wrap align-items-center gap-2 mt-3 mb-0" role="status">
        <i class="ri-mail-line fs-18" aria-hidden="true"></i>
        <span class="flex-fill" style="min-width: 12rem; overflow-wrap: anywhere; color: var(--default-text-color)">
          Confirma tu correo <strong>{{ email }}</strong>.
          {{ sent() ? 'Te enviamos un enlace; revisa también la carpeta de spam.' : 'Abre el enlace que te enviamos o pide uno nuevo.' }}
        </span>
        @if (!sent()) {
          <button type="button" class="btn btn-sm btn-warning" (click)="resend()" [disabled]="sending()">
            {{ sending() ? 'Enviando…' : 'Enviar enlace' }}
          </button>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailBanner {
  private auth = inject(Auth);
  private toastr = inject(ToastrService);
  private current = toSignal(this.auth.currentUser$);

  sending = signal(false);
  sent = signal(false);

  pendingEmail = computed(() => {
    // Al recargar llega { user, roles }; al iniciar sesión, el usuario directamente.
    // Mientras un administrador ve la cuenta, el aviso no es para él.
    if (this.auth.isImpersonating()) return null;
    const user = this.current()?.user ?? this.current();
    return user?.email && !user.email_verified_at ? (user.email as string) : null;
  });

  /** El enlace suele abrirse en otra pestaña: al volver a esta se comprueba si ya lo confirmó. */
  @HostListener('document:visibilitychange')
  onVisible(): void {
    if (document.visibilityState === 'visible' && this.pendingEmail() && this.auth.isLoggedIn()) {
      this.auth.fetchUser().subscribe({ error: () => {} });
    }
  }

  resend(): void {
    if (this.sending()) return;
    this.sending.set(true);
    this.auth.resendVerification().subscribe({
      next: () => {
        this.sending.set(false);
        this.sent.set(true);
      },
      error: (err) => {
        this.sending.set(false);
        // 409: ya estaba confirmado (el servicio actualiza al usuario y el aviso desaparece).
        if (err?.status === 409) this.toastr.success('Tu correo ya está confirmado.');
        else if (err?.status !== 401) this.toastr.warning(resendError(err));
      },
    });
  }
}
