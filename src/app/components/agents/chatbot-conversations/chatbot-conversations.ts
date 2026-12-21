import {
  Component,
  ElementRef,
  Input,
  OnChanges,
  SimpleChanges,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ChatService, ChatSession, ChatMessage } from '../../../shared/services/chat-service.service';

interface Conversation {
  id: string;
  title: string;
  preview: string;
  count: number;
  errors: number;
  startedAt: Date | null;
  endedAt: Date | null;
  source: string | null;
  ip: string | null;
}

interface ThreadItem {
  kind: 'day' | 'msg';
  key: string;
  label?: string;
  sender?: 'user' | 'bot';
  html?: string;
  time?: string;
  /** Respuesta que no es normal: fallo del agente o agente desactivado. */
  state?: 'error' | 'blocked';
  detail?: string;
}

const MOBILE_QUERY = '(max-width: 991.98px)';

@Component({
  selector: 'app-chatbot-conversations',
  standalone: true,
  imports: [],
  templateUrl: './chatbot-conversations.html',
  styleUrl: './chatbot-conversations.scss',
})
export class ChatbotConversations implements OnChanges {
  @Input({ required: true }) chatbotId!: number | null | undefined;
  /** Nombre que se muestra en las respuestas del agente. */
  @Input() agentName = 'Agente';
  /** Un administrador mira el agente de un cliente: los textos no le hablan al dueño. */
  @Input() admin = false;

  private chat = inject(ChatService);
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  conversations = signal<Conversation[]>([]);
  loading = signal(true);
  listError = signal(false);

  activeId = signal<string | null>(null);
  messages = signal<ChatMessage[]>([]);
  loadingMessages = signal(false);
  messagesError = signal(false);
  showInfo = signal(false);

  agentColor = signal('#2563EB');
  query = signal('');

  /** En celular: true = se ve la conversación, false = la lista. */
  threadOpen = signal(false);

  private requested: string | null = null;

  filtered = computed(() => {
    const q = this.normalize(this.query());
    if (!q) return this.conversations();
    return this.conversations().filter((c) => this.normalize(`${c.title} ${c.preview} ${c.source ?? ''}`).includes(q));
  });

  active = computed(() => this.conversations().find((c) => c.id === this.activeId()) ?? null);

  thread = computed<ThreadItem[]>(() => {
    const out: ThreadItem[] = [];
    let lastDate = '';
    this.messages().forEach((m, i) => {
      if (m.date && m.date !== lastDate) {
        lastDate = m.date;
        out.push({ kind: 'day', key: `d-${m.date}`, label: this.dayLabel(m.date) });
      }
      out.push({
        kind: 'msg',
        key: `m-${i}`,
        sender: m.sender === 'bot' ? 'bot' : 'user',
        html: this.format(m.content ?? ''),
        time: (m.time ?? '').toLowerCase().replace(' ', '\u00a0'),
        state: this.stateOf(m),
        detail: m.error ? [m.error.type, m.error.message].filter(Boolean).join(': ') : undefined,
      });
    });
    return out;
  });

  private stateOf(m: ChatMessage): ThreadItem['state'] {
    if (m.sender !== 'bot') return undefined;
    if (m.event_type === 'error') return 'error';
    if (m.event_type === 'chatbot_disabled') return 'blocked';
    return undefined;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['chatbotId']) {
      this.reset();
      if (this.chatbotId) this.load();
      else this.loading.set(false);
    }
  }

  private reset(): void {
    this.conversations.set([]);
    this.activeId.set(null);
    this.messages.set([]);
    this.threadOpen.set(false);
    this.requested = null;
  }

  load(): void {
    if (!this.chatbotId) return;
    this.loading.set(true);
    this.listError.set(false);
    this.chat.getConversations(this.chatbotId).subscribe({
      next: (res) => {
        if (!res?.success) {
          this.listError.set(true);
          this.loading.set(false);
          return;
        }
        if (res.chatbot?.color) this.agentColor.set(res.chatbot.color);
        const list = (res.conversations ?? []).map((c) => this.toConversation(c));
        this.conversations.set(list);
        this.loading.set(false);

        const keep = list.find((c) => c.id === this.activeId());
        if (keep) return;
        // En escritorio se abre la más reciente; en celular se deja ver la lista.
        if (list.length && !this.isMobile()) this.open(list[0], false);
        else {
          this.activeId.set(null);
          this.messages.set([]);
        }
      },
      error: () => {
        this.listError.set(true);
        this.loading.set(false);
      },
    });
  }

  open(c: Conversation, userAction = true): void {
    this.showInfo.set(false);
    if (userAction) this.threadOpen.set(true);
    if (this.activeId() === c.id && !this.messagesError()) return;
    this.activeId.set(c.id);
    this.loadMessages(c.id);
  }

  back(): void {
    this.threadOpen.set(false);
  }

  loadMessages(sessionId: string): void {
    if (!this.chatbotId) return;
    this.requested = sessionId;
    this.loadingMessages.set(true);
    this.messagesError.set(false);
    this.messages.set([]);
    this.chat.getSessionMessages(this.chatbotId, sessionId).subscribe({
      next: (res) => {
        if (this.requested !== sessionId) return; // respuesta de una conversación anterior
        this.messages.set(res?.success ? res.messages ?? [] : []);
        this.messagesError.set(!res?.success);
        this.loadingMessages.set(false);
        setTimeout(() => this.scrollToBottom());
      },
      error: () => {
        if (this.requested !== sessionId) return;
        this.messagesError.set(true);
        this.loadingMessages.set(false);
      },
    });
  }

  retryMessages(): void {
    const id = this.activeId();
    if (id) this.loadMessages(id);
  }

  private scrollToBottom(): void {
    const el = this.scroller()?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }

  private toConversation(c: ChatSession): Conversation {
    return {
      id: c.session_id,
      title: (c.title || '').trim() || 'Nueva conversación',
      preview: (c.last_message || '').trim(),
      count: Number(c.message_count) || 0,
      errors: Number(c.error_count) || 0,
      startedAt: this.parse(c.created_at),
      endedAt: this.parse(c.last_message_time),
      source: c.source || null,
      ip: c.ip || null,
    };
  }

  /** Fechas del backend: "2026-12-19 10:21:00" (hora del servidor). */
  private parse(v: string | null | undefined): Date | null {
    if (!v) return null;
    const d = new Date(String(v).replace(' ', 'T'));
    return isNaN(d.getTime()) ? null : d;
  }

  when(d: Date | null): string {
    if (!d) return '';
    const days = this.daysAgo(d);
    if (days === 0) return d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
    if (days === 1) return 'Ayer';
    if (days < 7) return d.toLocaleDateString('es-CO', { weekday: 'short' });
    return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }

  fullDate(d: Date | null): string {
    return d
      ? d.toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      : '—';
  }

  private dayLabel(date: string): string {
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const days = this.daysAgo(dt);
    if (days === 0) return 'Hoy';
    if (days === 1) return 'Ayer';
    return dt.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  private daysAgo(d: Date): number {
    const now = new Date();
    const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((a - b) / 86400000);
  }

  initial(text: string): string {
    const ch = text.match(/[\p{L}\p{N}]/u)?.[0];
    return ch ? ch.toUpperCase() : '?';
  }

  textColor(hex: string): string {
    const h = (hex || '#2563EB').replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#fff';
  }

  /** Texto seguro con negritas (**x**), saltos de línea y enlaces. */
  private format(text: string): string {
    const esc = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    return esc
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  private isMobile(): boolean {
    return typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;
  }

  private normalize(s: string): string {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
}
