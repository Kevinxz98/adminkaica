import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { ToastrService } from 'ngx-toastr';
import { SharedModule } from '../../../shared/shared.module';
import { ChatbotService } from '../../../shared/services/chatbot-service.service';
import { BACKEND_URL } from '../../../shared/api-url';
import { firstError } from '../../services/service-form/service-form';

type Channel = 'web' | 'whatsapp' | 'voice';
type StatusKey = 'active' | 'paused' | 'draft';

export interface MyAgent {
  public_key: string;
  nombre: string;
  nombreEmpresa: string;
  objetivoPrincipal: string;
  estadoActivacion: string;
  color: string | null;
  avatarUrl: string | null;
  channel: Channel;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

const CHANNELS: Record<Channel, { label: string; icon: string }> = {
  web: { label: 'Chat web', icon: 'ri-chat-smile-3-line' },
  whatsapp: { label: 'WhatsApp', icon: 'ri-whatsapp-line' },
  voice: { label: 'Voz', icon: 'ri-phone-line' },
};

const STATUSES: Record<StatusKey, { label: string; cls: string }> = {
  active: { label: 'Activo', cls: 'is-active' },
  paused: { label: 'Inactivo', cls: 'is-paused' },
  draft: { label: 'Borrador', cls: 'is-draft' },
};

@Component({
  selector: 'app-my-agents',
  imports: [SharedModule, RouterLink, DatePipe],
  templateUrl: './my-agents.html',
  styleUrl: './my-agents.scss',
})
export class MyAgents implements OnInit {
  private chatbots = inject(ChatbotService);
  private toastr = inject(ToastrService);

  readonly channels = CHANNELS;

  agents = signal<MyAgent[]>([]);
  loading = signal(true);
  loadError = signal(false);
  busy = signal<string | null>(null);
  openMenu = signal<string | null>(null);

  search = signal('');
  statusFilter = signal<StatusKey | 'all'>('all');
  channelFilter = signal<Channel | 'all'>('all');

  counts = computed(() => {
    const c = { all: 0, active: 0, paused: 0, draft: 0 };
    for (const a of this.agents()) {
      c.all++;
      c[this.statusKey(a)]++;
    }
    return c;
  });

  /** Solo se muestra el filtro de canal si hay agentes de más de un canal. */
  usedChannels = computed(() => [...new Set(this.agents().map((a) => a.channel))]);

  filtered = computed(() => {
    const q = this.normalize(this.search());
    const st = this.statusFilter();
    const ch = this.channelFilter();
    return this.agents().filter(
      (a) =>
        (st === 'all' || this.statusKey(a) === st) &&
        (ch === 'all' || a.channel === ch) &&
        (!q || this.normalize(`${a.nombre} ${a.nombreEmpresa}`).includes(q))
    );
  });

  hasFilters = computed(() => !!this.search() || this.statusFilter() !== 'all' || this.channelFilter() !== 'all');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.chatbots.loadMyAgents().subscribe({
      next: (rows) => {
        this.agents.set((rows ?? []).map((r) => this.toAgent(r)));
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  private toAgent(r: any): MyAgent {
    const channel: Channel = r.channel in CHANNELS ? r.channel : 'web';
    let cfg = r.channel_config;
    if (typeof cfg === 'string') {
      try {
        cfg = JSON.parse(cfg);
      } catch {
        cfg = null;
      }
    }
    return {
      public_key: r.public_key,
      nombre: r.nombre ?? 'Sin nombre',
      nombreEmpresa: r.nombreEmpresa ?? '',
      objetivoPrincipal: r.objetivoPrincipal ?? '',
      estadoActivacion: r.estadoActivacion ?? '',
      color: r.color || null,
      avatarUrl: r.avatar ? `${BACKEND_URL}/storage/${r.avatar}` : null,
      channel,
      phone: channel === 'whatsapp' ? cfg?.telefono ?? null : null,
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
  }

  statusKey(a: MyAgent): StatusKey {
    if (a.estadoActivacion === 'Activo') return 'active';
    if (a.estadoActivacion === 'Borrador') return 'draft';
    return 'paused';
  }

  status(a: MyAgent) {
    return STATUSES[this.statusKey(a)];
  }

  objective(a: MyAgent): string {
    return a.objetivoPrincipal === 'Todos los anteriores' ? 'Ventas, soporte y más' : a.objetivoPrincipal;
  }

  initial(a: MyAgent): string {
    return (a.nombre.trim().charAt(0) || 'A').toUpperCase();
  }

  textColor(hex: string | null): string {
    const h = (hex || '#6c757d').replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#fff';
  }

  clearFilters(): void {
    this.search.set('');
    this.statusFilter.set('all');
    this.channelFilter.set('all');
  }

  toggleMenu(key: string, ev: Event): void {
    ev.stopPropagation();
    this.openMenu.update((k) => (k === key ? null : key));
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.openMenu.set(null);
  }

  toggleStatus(a: MyAgent): void {
    this.closeMenu();
    const activate = a.estadoActivacion !== 'Activo';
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
      this.busy.set(a.public_key);
      this.chatbots.toggleAgentStatus(a.public_key, fd).subscribe({
        next: () => {
          this.agents.update((list) =>
            list.map((x) => (x.public_key === a.public_key ? { ...x, estadoActivacion: newStatus } : x))
          );
          this.busy.set(null);
          this.toastr.success(activate ? `Activamos a ${a.nombre}.` : `Desactivamos a ${a.nombre}.`);
        },
        error: (err) => {
          this.busy.set(null);
          this.toastr.error(firstError(err) || 'No pudimos cambiar el estado. Inténtalo de nuevo.');
        },
      });
    });
  }

  remove(a: MyAgent): void {
    this.closeMenu();
    Swal.fire({
      title: `¿Eliminar a ${a.nombre}?`,
      text: 'Dejará de funcionar y ya no aparecerá en tu lista. Esta acción no se puede deshacer.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
      reverseButtons: true,
      focusCancel: true,
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      this.busy.set(a.public_key);
      this.chatbots.deleteAgent(a.public_key).subscribe({
        next: () => {
          this.agents.update((list) => list.filter((x) => x.public_key !== a.public_key));
          this.busy.set(null);
          this.toastr.success(`Eliminamos a ${a.nombre}.`);
        },
        error: (err) => {
          this.busy.set(null);
          this.toastr.error(firstError(err) || 'No pudimos eliminar el agente. Inténtalo de nuevo.');
        },
      });
    });
  }

  private normalize(s: string): string {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
}
