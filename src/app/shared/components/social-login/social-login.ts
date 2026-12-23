import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SocialAuth, SocialProviderName, SocialProviders } from '../../services/social-auth.service';

/** Botones de Google y GitHub. No muestra nada si el servidor no tiene ninguno configurado. */
@Component({
  selector: 'app-social-login',
  standalone: true,
  template: `
    @if (providers().google || providers().github) {
      <div class="text-center my-3 authentication-barrier">
        <span class="fs-13 text-muted">O</span>
      </div>
      <div class="d-grid gap-2">
        @if (providers().google) {
          <button type="button" class="btn btn-white border d-flex align-items-center justify-content-center gap-2"
            (click)="go('google')" [disabled]="leaving() !== null">
            @if (leaving() === 'google') {
              <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            } @else {
              <img src="./assets/images/media/apps/google.png" alt="" width="18" height="18" />
            }
            Continuar con Google
          </button>
        }
        @if (providers().github) {
          <button type="button" class="btn btn-white border d-flex align-items-center justify-content-center gap-2"
            (click)="go('github')" [disabled]="leaving() !== null">
            @if (leaving() === 'github') {
              <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            } @else {
              <i class="ri-github-fill fs-18 lh-1" aria-hidden="true"></i>
            }
            Continuar con GitHub
          </button>
        }
      </div>
      @if (failed()) {
        <p class="text-danger fs-13 mt-2 mb-0" role="alert">No pudimos abrir la página de acceso. Inténtalo de nuevo.</p>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SocialLogin {
  private social = inject(SocialAuth);

  providers = toSignal(this.social.providers(), { initialValue: {} as SocialProviders });
  leaving = signal<SocialProviderName | null>(null);
  failed = signal(false);

  /** Al volver con "Atrás" el navegador puede mostrar la página tal como quedó: se reactivan los botones. */
  @HostListener('window:pageshow')
  reset(): void {
    this.leaving.set(null);
  }

  async go(provider: SocialProviderName): Promise<void> {
    const config = this.providers()[provider];
    if (!config || this.leaving()) return;
    this.failed.set(false);
    this.leaving.set(provider);
    try {
      await this.social.start(provider, config);
    } catch {
      this.leaving.set(null);
      this.failed.set(true);
    }
  }
}
