import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { ChartAgent } from '../../agents/chart-agent/chart-agent';
import { UserService } from '../../../shared/services/user-service.service';
import { ChatbotService } from '../../../shared/services/chatbot-service.service';
import { StatisticsService } from '../../../shared/services/statistics-service.service';
import { AgentService } from '../../../shared/services/agent-service.service';
import { BACKEND_URL } from '../../../shared/api-url';

type Channel = 'web' | 'whatsapp' | 'voice';
type StatusKey = 'active' | 'draft' | 'paused';

interface HomeAgent {
  publicKey: string;
  name: string;
  company: string;
  channel: Channel;
  status: StatusKey;
  color: string | null;
  avatar: string | null;
  messages: number;
  lastAt: Date | null;
}

interface CatalogItem {
  name: string;
  slug: string;
  lead: string;
  channel: Channel;
  image: string | null;
  price: number | null;
}

interface DayStat {
  date: string;
  interactions: number;
  tokens_used: number;
}

interface Step {
  label: string;
  hint: string;
  done: boolean;
  link: string;
  cta: string;
}

const CHANNELS: Record<Channel, { label: string; icon: string }> = {
  web: { label: 'Chat web', icon: 'ri-chat-3-line' },
  whatsapp: { label: 'WhatsApp', icon: 'ri-whatsapp-line' },
  voice: { label: 'Voz', icon: 'ri-phone-line' },
};

const STATUSES: Record<StatusKey, { label: string; cls: string }> = {
  active: { label: 'Activo', cls: 'is-active' },
  draft: { label: 'Borrador', cls: 'is-draft' },
  paused: { label: 'Inactivo', cls: 'is-paused' },
};

/** Máximo de agentes de los que pedimos la actividad semanal. */
const WEEK_LIMIT = 10;

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet, ChartAgent],
  templateUrl: './main.html',
  styleUrl: './main.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Main {
  private users = inject(UserService);
  private chatbots = inject(ChatbotService);
  private statistics = inject(StatisticsService);
  private catalogService = inject(AgentService);
  private router = inject(Router);

  readonly channels = CHANNELS;
  readonly statuses = STATUSES;

  firstName = signal('');
  profileComplete = signal(false);

  agents = signal<HomeAgent[]>([]);
  loading = signal(true);
  loadError = signal(false);

  week = signal<any>(null);
  weekLoading = signal(true);
  weekError = signal(false);
  weekPrev = signal<number | null>(null);

  catalog = signal<CatalogItem[]>([]);

  readonly today = capitalize(
    new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })
  );

  greeting = computed(() => {
    const h = new Date().getHours();
    const base = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
    return this.firstName() ? `${base}, ${this.firstName()}` : base;
  });

  activeCount = computed(() => this.agents().filter((a) => a.status === 'active').length);
  totalMessages = computed(() => this.agents().reduce((t, a) => t + a.messages, 0));

  lastActivity = computed(() =>
    this.agents().reduce<Date | null>((best, a) => (a.lastAt && (!best || a.lastAt > best) ? a.lastAt : best), null)
  );

  weekMessages = computed(() =>
    ((this.week()?.data?.daily_stats ?? []) as DayStat[]).reduce((t, d) => t + (Number(d.interactions) || 0), 0)
  );

  /** Cambio frente a la semana anterior; null si no hay con qué comparar. */
  trend = computed(() => {
    const prev = this.weekPrev();
    if (!prev) return null;
    return Math.round(((this.weekMessages() - prev) / prev) * 100);
  });

  /** Agentes que necesitan algo del usuario. */
  alerts = computed(() =>
    this.agents()
      .filter((a) => a.status !== 'active')
      .slice(0, 3)
      .map((a) =>
        a.status === 'draft'
          ? {
              agent: a,
              tone: 'warning',
              icon: 'ri-edit-2-line',
              text: `${a.name} está en borrador. Termina de configurarlo para que empiece a atender.`,
              cta: 'Terminar',
              link: ['/agents/my-agents', a.publicKey, 'edit'],
            }
          : {
              agent: a,
              tone: 'secondary',
              icon: 'ri-pause-circle-line',
              text: `${a.name} está desactivado y no está respondiendo a tus clientes.`,
              cta: 'Revisar',
              link: ['/agents/my-agents', a.publicKey, 'statistics'],
            }
      )
  );

  /** Los agentes con actividad más reciente primero. */
  topAgents = computed(() =>
    [...this.agents()]
      .sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0) || b.messages - a.messages)
      .slice(0, 5)
  );

  /** Del catálogo, primero los canales que el usuario aún no tiene. */
  recommended = computed(() => {
    const owned = new Set(this.agents().map((a) => a.channel));
    return [...this.catalog()]
      .sort((a, b) => Number(owned.has(a.channel)) - Number(owned.has(b.channel)))
      .slice(0, 3);
  });

  steps = computed<Step[]>(() => {
    const has = this.agents().length > 0;
    const firstKey = this.agents()[0]?.publicKey;
    return [
      {
        label: 'Crea tu cuenta',
        hint: 'Ya eres parte de Kaica.',
        done: true,
        link: '/pages/profile',
        cta: '',
      },
      {
        label: 'Completa tu perfil',
        hint: 'Agrega tu foto y tu teléfono.',
        done: this.profileComplete(),
        link: '/pages/profile-settings',
        cta: 'Completar',
      },
      {
        label: 'Contrata tu primer agente',
        hint: 'Elige uno del catálogo.',
        done: has,
        link: '/agents/view-agents',
        cta: 'Ver agentes',
      },
      {
        label: 'Activa tu agente',
        hint: 'Termina el asistente de configuración.',
        done: this.activeCount() > 0,
        link: firstKey ? `/agents/my-agents/${firstKey}/edit` : '/agents/my-agents',
        cta: 'Activar',
      },
      {
        label: 'Recibe tu primer mensaje',
        hint: 'Instálalo en tu web o pruébalo tú mismo.',
        done: this.totalMessages() > 0,
        link: firstKey ? `/agents/my-agents/${firstKey}/statistics` : '/agents/my-agents',
        cta: 'Ver cómo',
      },
    ];
  });

  stepsDone = computed(() => this.steps().filter((s) => s.done).length);
  onboardingDone = computed(() => !this.loading() && this.stepsDone() === this.steps().length);

  constructor() {
    this.loadProfile();
    this.load();
    this.catalogService.getAgents().subscribe({
      next: (list) => this.catalog.set((Array.isArray(list) ? list : []).map(toCatalog)),
      error: () => this.catalog.set([]),
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.chatbots.loadMyAgents().subscribe({
      next: (rows) => {
        const agents = (Array.isArray(rows) ? rows : []).map(toAgent);
        this.agents.set(agents);
        this.loading.set(false);
        this.loadWeek();
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
        this.weekLoading.set(false);
      },
    });
  }

  /** Suma la actividad de los últimos 7 días de todos los agentes. */
  loadWeek(): void {
    const keys = this.agents()
      .filter((a) => a.status !== 'draft')
      .slice(0, WEEK_LIMIT)
      .map((a) => a.publicKey);

    this.weekError.set(false);
    if (!keys.length) {
      this.week.set(null);
      this.weekPrev.set(null);
      this.weekLoading.set(false);
      return;
    }

    this.weekLoading.set(true);
    forkJoin(
      keys.map((k) => this.statistics.getSevenDaysStats(k).pipe(catchError(() => of(null))))
    )
      .pipe(map((list) => list.filter(Boolean)))
      .subscribe((list: any[]) => {
        if (!list.length) {
          this.weekError.set(true);
          this.weekLoading.set(false);
          return;
        }
        const byDate = new Map<string, DayStat>();
        let prev = 0;
        let period: any = null;
        for (const res of list) {
          const data = res?.data ?? {};
          period ??= data.period ?? null;
          prev += Number(data.trends?.previous_week_comparison?.interactions) || 0;
          for (const d of (data.daily_stats ?? []) as DayStat[]) {
            const cur = byDate.get(d.date) ?? { date: d.date, interactions: 0, tokens_used: 0 };
            cur.interactions += Number(d.interactions) || 0;
            cur.tokens_used += Number(d.tokens_used) || 0;
            byDate.set(d.date, cur);
          }
        }
        this.week.set({ data: { daily_stats: [...byDate.values()], period } });
        this.weekPrev.set(prev || null);
        this.weekLoading.set(false);
      });
  }

  private loadProfile(): void {
    this.users.getProfile().subscribe({
      next: (res: any) => {
        const user = res?.data?.user;
        const profile = res?.data?.profile;
        this.firstName.set(String(user?.name ?? '').trim().split(/\s+/)[0] ?? '');
        this.profileComplete.set(!!(profile?.profile_image && profile?.phone_number));
      },
      error: () => {},
    });
  }

  fmt(n: number): string {
    return (Number(n) || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 });
  }

  /** "hace 5 min", "hace 3 h", "ayer", "12 dic". */
  ago(d: Date | null): string {
    if (!d) return 'Sin actividad';
    const mins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return 'Justo ahora';
    if (mins < 60) return `Hace ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `Hace ${hours} h`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Ayer';
    if (days < 7) return `Hace ${days} días`;
    return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }

  initial(name: string): string {
    return (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
  }

  textColor(hex: string | null): string {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '');
    if (!m) return '#fff';
    const n = parseInt(m[1], 16);
    const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return lum > 0.65 ? '#1f2937' : '#fff';
  }

  onAvatarError(a: HomeAgent): void {
    this.agents.update((list) => list.map((x) => (x.publicKey === a.publicKey ? { ...x, avatar: null } : x)));
  }

  onCatalogImageError(item: CatalogItem): void {
    this.catalog.update((list) => list.map((x) => (x.slug === item.slug ? { ...x, image: null } : x)));
  }

  hire(slug: string): void {
    this.router.navigate(['/agents/', slug, 'wizard']);
  }

  /** Abre el chat de soporte de Kaica si el widget está cargado. */
  hasSupportChat(): boolean {
    return !!document.getElementById('chat-toggle');
  }

  openSupportChat(): void {
    const btn = document.getElementById('chat-toggle');
    if (btn) btn.click();
    else this.router.navigate(['/agents/view-agents'], { queryParams: { reportar: 1 } });
  }
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function toAgent(r: any): HomeAgent {
  const channel: Channel = r?.channel in CHANNELS ? r.channel : 'web';
  const status: StatusKey =
    r?.estadoActivacion === 'Activo' ? 'active' : r?.estadoActivacion === 'Borrador' ? 'draft' : 'paused';
  const last = r?.last_interaction ? new Date(String(r.last_interaction).replace(' ', 'T')) : null;
  return {
    publicKey: r?.public_key ?? '',
    name: r?.nombre || 'Sin nombre',
    company: r?.nombreEmpresa ?? '',
    channel,
    status,
    color: r?.color || null,
    avatar: r?.avatar ? `${BACKEND_URL}/storage/${r.avatar}` : null,
    messages: Number(r?.total_messages) || 0,
    lastAt: last && !isNaN(last.getTime()) ? last : null,
  };
}

function toCatalog(raw: any): CatalogItem {
  const price = raw?.price_monthly != null && raw.price_monthly !== '' ? Number(raw.price_monthly) : null;
  return {
    name: raw?.name ?? '',
    slug: raw?.slug ?? '',
    lead: raw?.lead ?? '',
    channel: raw?.channel in CHANNELS ? raw.channel : 'web',
    image: raw?.image ? `${BACKEND_URL}/storage/${raw.image}` : null,
    price: price != null && !isNaN(price) ? price : null,
  };
}
