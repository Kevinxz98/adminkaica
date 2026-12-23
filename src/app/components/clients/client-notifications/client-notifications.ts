import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { ToastrService } from 'ngx-toastr';
import { NotifyDialog, NotifyResult, NotifyTarget } from '../../../shared/components/notify-dialog/notify-dialog';
import { NotificationsService, PanelNotification, timeAgo } from '../../../shared/services/notifications.service';

/** Tarjeta de la ficha del cliente: avisos que le escribimos y si ya los leyó. */
@Component({
  selector: 'app-client-notifications',
  standalone: true,
  template: `
    <div class="card mt-3">
      <div class="card-header d-flex align-items-center justify-content-between gap-2">
        <h5 class="card-title mb-0">Avisos</h5>
        <button type="button" class="btn btn-sm btn-primary text-nowrap" (click)="compose()">
          <i class="ri-send-plane-line" aria-hidden="true"></i> Enviar aviso
        </button>
      </div>
      <div class="card-body">
        @for (n of items(); track n.id) {
          <div class="py-2" [class.border-bottom]="!$last">
            <div class="fw-semibold" style="overflow-wrap: anywhere">{{ n.title }}</div>
            <div class="text-muted fs-12" style="overflow-wrap: anywhere; white-space: pre-line">{{ n.body }}</div>
            <div class="fs-12 mt-1">
              <span class="text-muted">{{ timeAgo(n.created_at) }}{{ n.type === 'broadcast' ? ' · a todos' : '' }}{{ n.emailed ? ' · también por correo' : '' }} · </span>
              <span [class.text-success]="n.read_at" [class.text-muted]="!n.read_at">{{ n.read_at ? 'Leído ' + timeAgo(n.read_at).toLowerCase() : 'Sin leer' }}</span>
            </div>
          </div>
        } @empty {
          @switch (state()) {
            @case ('loading') { <span class="spinner-border spinner-border-sm" role="status" aria-label="Cargando"></span> }
            @case ('error') {
              <p class="text-muted mb-2">No pudimos cargar los avisos.</p>
              <button type="button" class="btn btn-sm btn-light" (click)="load(client().id)">Reintentar</button>
            }
            @default { <p class="text-muted mb-0">Todavía no le has enviado avisos.</p> }
          }
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientNotifications {
  private api = inject(NotificationsService);
  private modal = inject(NgbModal);
  private toastr = inject(ToastrService);

  client = input.required<NotifyTarget>();
  items = signal<PanelNotification[]>([]);
  state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly timeAgo = timeAgo;

  private loadedId = 0;

  constructor() {
    effect(() => {
      const id = this.client().id;
      if (id === this.loadedId) return;
      this.loadedId = id;
      this.items.set([]);
      this.load(id);
    });
  }

  load(id: number): void {
    this.state.set('loading');
    this.api.forClient(id).subscribe({
      next: (res) => {
        // Se pasó a otro cliente mientras cargaba.
        if (id !== this.loadedId) return;
        this.items.set(res.items);
        this.state.set('ready');
      },
      error: () => id === this.loadedId && this.state.set('error'),
    });
  }

  compose(): void {
    const client = this.client();
    const ref = this.modal.open(NotifyDialog, { centered: true, backdrop: 'static' });
    (ref.componentInstance as NotifyDialog).target.set(client);
    ref.result.then(
      (res: NotifyResult) => {
        if (res.email === 'failed') this.toastr.warning('El aviso está en su campanita, pero no pudimos enviar el correo.');
        else if (res.email === 'disabled') this.toastr.info('El aviso está en su campanita. No enviamos el correo porque el cliente los apagó.');
        else this.toastr.success(res.email === 'sent' ? `Enviamos el aviso a ${client.name}, también por correo.` : `Enviamos el aviso a ${client.name}.`);
        if (client.id === this.loadedId) this.load(client.id);
      },
      () => {}
    );
  }
}
