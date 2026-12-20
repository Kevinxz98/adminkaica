import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { SharedModule } from '../../../shared/shared.module';
import { AgentService } from '../../../shared/services/agent-service.service';
import { BugService } from '../../../shared/services/bug-service.service';
import { BACKEND_URL } from '../../../shared/api-url';

type Channel = 'web' | 'whatsapp' | 'voice';

/** Tipo de agente (servicio) tal como lo devuelve /api/agents. */
interface CatalogAgent {
  id: number;
  name: string;
  slug: string;
  lead: string;
  channel: Channel;
  image: string | null;
  features: string[];
  priceMonthly: number | null;
}

const CHANNELS: Record<Channel, { label: string; icon: string }> = {
  web: { label: 'Chat web', icon: 'ri-chat-3-line' },
  whatsapp: { label: 'WhatsApp', icon: 'ri-whatsapp-line' },
  voice: { label: 'Voz', icon: 'ri-phone-line' },
};

@Component({
  selector: 'app-agents',
  standalone: true,
  imports: [SharedModule, ReactiveFormsModule, RouterLink],
  templateUrl: './agents.html',
  styleUrl: './agents.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Agents implements OnDestroy {
  private agentService = inject(AgentService);
  private bugService = inject(BugService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toastr = inject(ToastrService);

  readonly channels = CHANNELS;

  agents = signal<CatalogAgent[]>([]);
  loading = signal(true);
  loadError = signal(false);
  search = signal('');
  channelFilter = signal<Channel | 'all'>('all');

  usedChannels = computed(() => [...new Set(this.agents().map((a) => a.channel))]);

  filtered = computed(() => {
    const q = normalizeText(this.search().trim());
    const ch = this.channelFilter();
    return this.agents().filter(
      (a) =>
        (ch === 'all' || a.channel === ch) &&
        (!q || normalizeText(`${a.name} ${a.lead} ${a.features.join(' ')}`).includes(q))
    );
  });

  // ==================== Reportar fallos ====================
  reportOpen = signal(false);
  reportStatus = signal<'form' | 'sending' | 'sent'>('form');

  formReport = inject(FormBuilder).group({
    service_id: [null as number | null, Validators.required],
    issueDescription: ['', [Validators.required, Validators.maxLength(5000)]],
    stepsToReproduce: ['', Validators.maxLength(5000)],
  });

  private reportValue = toSignal(this.formReport.valueChanges, { initialValue: this.formReport.value });
  reportAgentName = computed(
    () => this.agents().find((a) => a.id === Number(this.reportValue().service_id))?.name ?? ''
  );

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.agentService.getAgents().subscribe({
      next: (list) => {
        this.agents.set((Array.isArray(list) ? list : []).map(toAgent));
        this.loading.set(false);
        // Desde el inicio se llega con ?reportar=1 para abrir el formulario directamente.
        if (this.route.snapshot.queryParamMap.has('reportar')) {
          this.router.navigate([], { queryParams: { reportar: null }, queryParamsHandling: 'merge', replaceUrl: true });
          if (this.agents().length) this.openReport();
        }
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  clearFilters(): void {
    this.search.set('');
    this.channelFilter.set('all');
  }

  hire(slug: string): void {
    this.router.navigate(['/agents/', slug, 'wizard']);
  }

  fmt(n: number): string {
    return n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
  }

  onImageError(agent: CatalogAgent): void {
    this.agents.update((list) => list.map((a) => (a.id === agent.id ? { ...a, image: null } : a)));
  }

  /** Abre el formulario; con el agente ya elegido si viene de una tarjeta. */
  openReport(agent?: CatalogAgent): void {
    this.formReport.reset({ service_id: agent?.id ?? null, issueDescription: '', stepsToReproduce: '' });
    this.reportStatus.set('form');
    this.reportOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  closeReport(): void {
    if (this.reportStatus() === 'sending') return;
    this.reportOpen.set(false);
    document.body.style.overflow = '';
  }

  newReport(): void {
    const id = this.formReport.value.service_id ?? null;
    this.formReport.reset({ service_id: id, issueDescription: '', stepsToReproduce: '' });
    this.reportStatus.set('form');
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.reportOpen()) this.closeReport();
  }

  invalid(name: 'service_id' | 'issueDescription'): boolean {
    const c = this.formReport.get(name);
    return !!c && c.invalid && c.touched;
  }

  submitReport(): void {
    if (this.reportStatus() === 'sending') return;
    if (this.formReport.invalid) {
      this.formReport.markAllAsTouched();
      return;
    }
    const v = this.formReport.getRawValue();
    this.reportStatus.set('sending');
    this.bugService
      .createReport({
        service_id: Number(v.service_id),
        issueDescription: (v.issueDescription ?? '').trim(),
        stepsToReproduce: (v.stepsToReproduce ?? '').trim() || null,
        page_url: window.location.href,
      })
      .subscribe({
        next: () => {
          this.reportStatus.set('sent');
          this.toastr.success('Reporte enviado. ¡Gracias por avisarnos!', 'Kaica', { timeOut: 4000 });
        },
        error: (error) => {
          this.reportStatus.set('form');
          const message =
            error.status === 429
              ? 'Enviaste varios reportes seguidos. Espera un minuto e inténtalo de nuevo.'
              : error.status === 0
                ? 'No hay conexión. Revisa tu internet e inténtalo de nuevo.'
                : error.error?.message || 'No pudimos enviar tu reporte. Intenta de nuevo más tarde.';
          this.toastr.error(message, 'Kaica', { timeOut: 5000 });
        },
      });
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
  }
}

function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function toAgent(raw: any): CatalogAgent {
  let features: unknown = raw?.features;
  if (typeof features === 'string') {
    try {
      features = JSON.parse(features || '[]');
    } catch {
      features = [];
    }
  }
  const channel: Channel = raw?.channel in CHANNELS ? raw.channel : 'web';
  const price = raw?.price_monthly != null && raw.price_monthly !== '' ? Number(raw.price_monthly) : null;
  return {
    id: Number(raw?.id),
    name: raw?.name ?? '',
    slug: raw?.slug ?? '',
    lead: raw?.lead ?? '',
    channel,
    image: raw?.image ? `${BACKEND_URL}/storage/${raw.image}` : null,
    features: (Array.isArray(features) ? features : []).map((f) => String(f).trim()).filter(Boolean),
    priceMonthly: price != null && !isNaN(price) ? price : null,
  };
}
