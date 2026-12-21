import { Component, OnChanges, SimpleChanges, inject, input, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { AgentErrorLog, ClientsService } from '../../../../shared/services/clients-service.service';

/** Errores recientes del agente de un cliente. Solo para la sección de administración. */
@Component({
  selector: 'app-agent-errors',
  standalone: true,
  imports: [],
  templateUrl: './agent-errors.html',
  styleUrl: './agent-errors.scss',
})
export class AgentErrors implements OnChanges {
  publicKey = input.required<string>();

  private clients = inject(ClientsService);
  private request?: Subscription;

  errors = signal<AgentErrorLog[]>([]);
  total = signal(0);
  lastWeek = signal(0);
  loading = signal(true);
  failed = signal(false);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['publicKey']) this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    if (!this.publicKey()) return;
    this.loading.set(true);
    this.failed.set(false);
    this.request = this.clients.getAgentErrors(this.publicKey()).subscribe({
      next: (res) => {
        this.errors.set(res?.errors ?? []);
        this.total.set(res?.total ?? 0);
        this.lastWeek.set(res?.last_7_days ?? 0);
        this.failed.set(!res?.success);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  /** Fechas del backend: "2026-12-19 10:21:00" (hora del servidor). */
  date(v: string | null): string {
    const d = v ? new Date(v.replace(' ', 'T')) : null;
    return d && !isNaN(d.getTime())
      ? d.toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      : 'Sin fecha';
  }
}
