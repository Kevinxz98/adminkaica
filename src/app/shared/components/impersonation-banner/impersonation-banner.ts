import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Auth } from '../../services/auth.service';

/** Aviso fijo mientras un administrador ve el panel con la cuenta de un cliente. */
@Component({
  selector: 'app-impersonation-banner',
  standalone: true,
  template: `
    @if (active) {
      <div class="alert alert-danger d-flex flex-wrap align-items-center gap-2 mt-3 mb-0 border-danger" role="alert"
        style="position: sticky; top: 4.5rem; z-index: 100">
        <i class="ri-spy-line fs-20" aria-hidden="true"></i>
        <span class="flex-fill" style="min-width: 12rem; overflow-wrap: anywhere; color: var(--default-text-color)">
          Estás viendo el panel como <strong>{{ name() || 'el cliente' }}</strong>{{ email() ? ' (' + email() + ')' : '' }}.
          Todo lo que hagas lo hace su cuenta{{ until() ? '. La sesión termina a las ' + until() : '.' }}
        </span>
        <button type="button" class="btn btn-sm btn-danger" (click)="stop()" [disabled]="leaving()">
          {{ leaving() ? 'Volviendo…' : 'Volver a mi cuenta' }}
        </button>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImpersonationBanner {
  private auth = inject(Auth);
  private current = toSignal(this.auth.currentUser$);

  readonly active = this.auth.isImpersonating();
  leaving = signal(false);

  private user = computed(() => this.current()?.user ?? this.current());
  name = computed(() => this.user()?.name ?? '');
  email = computed(() => this.user()?.email ?? '');
  until = computed(() => {
    const end = this.current()?.impersonation_expires_at;
    return end ? new Date(end).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : '';
  });

  stop(): void {
    this.leaving.set(true);
    this.auth.stopImpersonation();
  }
}
