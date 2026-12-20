import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import Swal from 'sweetalert2';
import { ToastrService } from 'ngx-toastr';
import { SharedModule } from '../../../shared/shared.module';
import { StatisticsService } from '../../../shared/services/statistics-service.service';
import { ChatbotService } from '../../../shared/services/chatbot-service.service';
import { BACKEND_URL } from '../../../shared/api-url';
import { ChartAgent } from '../chart-agent/chart-agent';
import { ChatbotConversations } from '../chatbot-conversations/chatbot-conversations';
import { firstError } from '../../services/service-form/service-form';

type Channel = 'web' | 'whatsapp' | 'voice';

interface AgentInfo {
  id: number | null;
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

const WIDGET_SRC = 'https://chatbotv2-auerf7dbcpdudjfs.mexicocentral-01.azurewebsites.net/widget/embed.js';

@Component({
  selector: 'app-view-agent-statistics',
  imports: [SharedModule, RouterLink, DatePipe, ChartAgent, ChatbotConversations],
  templateUrl: './view-agent-statistics.html',
  styleUrl: './view-agent-statistics.scss',
})
export class ViewAgentStatistics implements OnInit {
  private route = inject(ActivatedRoute);
  private statistics = inject(StatisticsService);
  private chatbots = inject(ChatbotService);
  private toastr = inject(ToastrService);
  private destroyRef = inject(DestroyRef);

  readonly channels = CHANNELS;

  publicKey = '';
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
    () => `<script src="${WIDGET_SRC}" data-client="${this.publicKey}"></script>`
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
    this.statistics.getBasicStats(this.publicKey).subscribe({
      next: (res) => {
        this.agent.set(this.toAgent(res));
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        if (err?.status === 404) {
          this.loadError.set({
            title: 'No encontramos este agente',
            text: 'Puede que lo hayas eliminado o que el enlace esté incompleto.',
            retry: false,
          });
        } else if (err?.status === 401 || err?.status === 403) {
          this.loadError.set({
            title: 'Este agente no pertenece a tu cuenta',
            text: 'Solo puedes ver las estadísticas de tus propios agentes.',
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

  loadWeek(): void {
    this.weekLoading.set(true);
    this.weekError.set(false);
    this.statistics.getSevenDaysStats(this.publicKey).subscribe({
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
        ? 'Empezará a responder a tus clientes.'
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
      this.toggling.set(true);
      this.chatbots.toggleAgentStatus(a.publicKey, fd).subscribe({
        next: () => {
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
