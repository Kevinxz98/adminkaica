import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import Swal from 'sweetalert2';
import { ToastrService } from 'ngx-toastr';
import { SharedModule } from '../../../shared/shared.module';
import { StatisticsService } from '../../../shared/services/statistics-service.service';
import { ChatbotService } from '../../../shared/services/chatbot-service.service';
import { ClientsService } from '../../../shared/services/clients-service.service';
import { BACKEND_URL } from '../../../shared/api-url';
import { ChartAgent } from '../chart-agent/chart-agent';
import { ChatbotConversations } from '../chatbot-conversations/chatbot-conversations';
import { AgentErrors } from '../../clients/agents/agent-errors/agent-errors';
import { firstError } from '../../services/service-form/service-form';
import { embedSnippet } from '../../../shared/kaica-widget';

type Channel = 'web' | 'whatsapp' | 'voice';

interface AgentInfo {
  id: number | null;
  userId: number | null;
  publicKey: string;
  nombre: string;
  nombreEmpresa: string;
  categoria: string;
  sitioWeb: string | null;
  avatarUrl: string | null;
  color: string;
  estadoActivacion: string;
  model: string;
  channel: Channel;
  phone: string | null;
  createdAt: string | null;
  totalMessages: number;
  totalTokens: number;
  lastActivity: string;
  lastActivityAt: string | null;
}

const CHANNELS: Record<Channel, { label: string; icon: string }> = {
  web: { label: 'Chat web', icon: 'ri-chat-smile-3-line' },
  whatsapp: { label: 'WhatsApp', icon: 'ri-whatsapp-line' },
  voice: { label: 'Voz', icon: 'ri-phone-line' },
};

@Component({
  selector: 'app-view-agent-statistics',
  imports: [SharedModule, RouterLink, DatePipe, ChartAgent, ChatbotConversations, AgentErrors],
  templateUrl: './view-agent-statistics.html',
  styleUrl: './view-agent-statistics.scss',
})
export class ViewAgentStatistics implements OnInit {
  private route = inject(ActivatedRoute);
  private statistics = inject(StatisticsService);
  private chatbots = inject(ChatbotService);
  private clients = inject(ClientsService);
  private toastr = inject(ToastrService);
  private destroyRef = inject(DestroyRef);

  publicKey = '';
  readonly channels = CHANNELS;

  /** Abierto desde clients/agents/view-agent: un administrador ve el agente de un cliente. */
  readonly admin = !!this.route.snapshot.data['admin'];
  private source = this.admin ? this.clients : this.statistics;
  owner = signal<{ id: number; name: string; email: string } | null>(null);

  /** A dónde vuelve: la ficha del cliente (admin) o "Mis agentes". */
  backLink = computed<any[]>(() => {
    if (!this.admin) return ['/agents/my-agents'];
    const id = this.owner()?.id ?? this.agent()?.userId;
    return id ? ['/clients/view-single-client', id] : ['/clients/view-clients'];
  });
  backLabel = computed(() => {
    if (!this.admin) return 'Mis agentes';
    return this.owner()?.name ?? (this.agent()?.userId ? 'Volver al cliente' : 'Clientes');
  });
  testLink = computed(() => [this.admin ? '/clients/agents/test' : '/agents/test-agent', this.publicKey]);
  editLink = computed(() =>
    this.admin ? ['/clients/agents/edit', this.publicKey] : ['/agents/my-agents', this.publicKey, 'edit']
  );

  agent = signal<AgentInfo | null>(null);
  loading = signal(true);
  loadError = signal<{ title: string; text: string; retry: boolean } | null>(null);

  week = signal<any>(null);
  weekLoading = signal(true);
  weekError = signal(false);

  toggling = signal(false);
  copied = signal<'code' | 'key' | null>(null);

  isActive = computed(() => this.agent()?.estadoActivacion === 'Activo');

  status = computed(() => {
    const e = this.agent()?.estadoActivacion;
    if (e === 'Activo') return { label: 'Activo', cls: 'is-active' };
    if (e === 'Borrador') return { label: 'Borrador', cls: 'is-draft' };
    return { label: 'Inactivo', cls: 'is-paused' };
  });

  summary = computed(() => this.week()?.data?.summary ?? null);
  trend = computed<number | null>(() => {
    const t = this.week()?.data?.trends;
    if (!t?.previous_week_comparison?.interactions) return null;
    return Math.round(t.interaction_change_percentage);
  });

  avgTokens = computed(() => {
    const a = this.agent();
    return a && a.totalMessages > 0 ? Math.round(a.totalTokens / a.totalMessages) : 0;
  });

  embedCode = computed(
    () => embedSnippet(this.publicKey)
  );

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
      this.publicKey = p.get('public_key') ?? '';
      this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    if (this.admin) this.loadOwner();
    this.source.getBasicStats(this.publicKey).subscribe({
      next: (res) => {
        this.agent.set(this.toAgent(res));
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        if (err?.status === 404) {
          this.loadError.set({
            title: 'No encontramos este agente',
            text: this.admin
              ? 'Puede que el cliente lo haya eliminado o que el enlace esté incompleto.'
              : 'Puede que lo hayas eliminado o que el enlace esté incompleto.',
            retry: false,
          });
        } else if (err?.status === 401 || err?.status === 403) {
          this.loadError.set({
            title: this.admin ? 'No tienes permiso para ver este agente' : 'Este agente no pertenece a tu cuenta',
            text: this.admin
              ? 'Tu cuenta no puede consultar los agentes de los clientes.'
              : 'Solo puedes ver las estadísticas de tus propios agentes.',
            retry: false,
          });
        } else {
          this.loadError.set({
            title: 'No pudimos cargar las estadísticas',
            text: 'Revisa tu conexión e inténtalo de nuevo.',
            retry: true,
          });
        }
      },
    });
    this.loadWeek();
  }

  /** Dueño del agente. Si falla, la página se muestra igual, sin su nombre. */
  private loadOwner(): void {
    this.owner.set(null);
    this.clients.getAdminAgent(this.publicKey).subscribe({
      next: (res) => this.owner.set(res?.owner ?? null),
      error: () => {},
    });
  }

  loadWeek(): void {
    this.weekLoading.set(true);
    this.weekError.set(false);
    this.source.getSevenDaysStats(this.publicKey).subscribe({
      next: (res) => {
        this.week.set(res);
        this.weekLoading.set(false);
      },
      error: () => {
        this.weekError.set(true);
        this.weekLoading.set(false);
      },
    });
  }

  private toAgent(res: any): AgentInfo {
    const s = res?.stats ?? {};
    const channel: Channel = s.channel in CHANNELS ? s.channel : 'web';
    return {
      id: s.id ?? null,
      userId: s.user_id ?? null,
      publicKey: this.publicKey,
      nombre: s.nombre || 'Agente',
      nombreEmpresa: s.nombreEmpresa ?? '',
      categoria: s.categoria ?? '',
      sitioWeb: s.sitioWeb || null,
      avatarUrl: s.avatar ? `${BACKEND_URL}/storage/${s.avatar}` : null,
      color: s.color || '#2563EB',
      estadoActivacion: s.estadoActivacion ?? '',
      model: s.openai_model ?? '',
      channel,
      phone: s.phone ?? null,
      createdAt: s.created_at ?? null,
      totalMessages: Number(res?.total_messages) || 0,
      totalTokens: Number(res?.tokens_used) || 0,
      lastActivity: res?.last_activity || 'Sin actividad reciente',
      lastActivityAt: res?.last_activity_at ?? null,
    };
  }

  fmt(n: number | null | undefined): string {
    return (Number(n) || 0).toLocaleString('es-CO');
  }

  initial(a: AgentInfo): string {
    return (a.nombre.trim().charAt(0) || 'A').toUpperCase();
  }

  textColor(hex: string): string {
    const h = (hex || '#2563EB').replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#fff';
  }

  siteHref(url: string): string {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
  }

  onAvatarError(): void {
    this.agent.update((a) => (a ? { ...a, avatarUrl: null } : a));
  }

  async copy(text: string, what: 'code' | 'key'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(what);
      setTimeout(() => this.copied.set(null), 2000);
    } catch {
      this.toastr.error('No pudimos copiar. Selecciona el texto y cópialo manualmente.');
    }
  }

  toggleStatus(): void {
    const a = this.agent();
    if (!a) return;
    const activate = !this.isActive();
    Swal.fire({
      title: activate ? `¿Activar a ${a.nombre}?` : `¿Desactivar a ${a.nombre}?`,
      text: activate
        ? this.admin ? 'Empezará a responder a los visitantes del cliente.' : 'Empezará a responder a tus clientes.'
        : 'Dejará de responder hasta que lo vuelvas a activar. No se borra nada.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: activate ? 'Sí, activar' : 'Sí, desactivar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: activate ? '#16a34a' : '#f59e0b',
      reverseButtons: true,
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      const newStatus = activate ? 'Activo' : 'Inactivo';
      const fd = new FormData();
      fd.append('estadoActivacion', newStatus);
      const request$ = this.admin
        ? this.clients.setAdminAgentStatus(a.publicKey, newStatus)
        : this.chatbots.toggleAgentStatus(a.publicKey, fd);
      this.toggling.set(true);
      request$.subscribe({
        next: () => {
          if (this.admin && a.userId) {
            this.clients.patchCachedChatbot(a.userId, { public_key: a.publicKey, estadoActivacion: newStatus });
          }
          this.agent.update((x) => (x ? { ...x, estadoActivacion: newStatus } : x));
          this.toggling.set(false);
          this.toastr.success(activate ? `Activamos a ${a.nombre}.` : `Desactivamos a ${a.nombre}.`);
        },
        error: (err) => {
          this.toggling.set(false);
          this.toastr.error(firstError(err) || 'No pudimos cambiar el estado. Inténtalo de nuevo.');
        },
      });
    });
  }
}
