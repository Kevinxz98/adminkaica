import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { Auth } from '../../services/auth.service';
import { NotificationsService, PanelNotification, timeAgo } from '../../services/notifications.service';

const PAGE_SIZE = 10;
const REFRESH_MS = 60 * 1000;

const LOOKS: Record<string, { icon: string; color: string }> = {
  message: { icon: 'ri-chat-3-line', color: 'primary' },
  broadcast: { icon: 'ri-megaphone-line', color: 'primary' },
  welcome: { icon: 'ri-hand-heart-line', color: 'success' },
  agent: { icon: 'ri-robot-2-line', color: 'info' },
  agent_errors: { icon: 'ri-error-warning-line', color: 'warning' },
  security: { icon: 'ri-shield-keyhole-line', color: 'danger' },
  new_client: { icon: 'ri-user-add-line', color: 'success' },
  bug_report: { icon: 'ri-bug-line', color: 'danger' },
};

/** Campanita del encabezado. Se actualiza cada minuto mientras la pestaña está a la vista. */
@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [NgbDropdownModule],
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationBell {
  private api = inject(NotificationsService);
  private auth = inject(Auth);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  items = signal<PanelNotification[]>([]);
  unread = signal(0);
  hasMore = signal(false);
  state = signal<'loading' | 'ready' | 'error'>('loading');
  loadingMore = signal(false);

  badge = computed(() => (this.unread() > 9 ? '9+' : `${this.unread()}`));
  label = computed(() => (this.unread() ? `Notificaciones, ${this.unread()} sin leer` : 'Notificaciones'));

  /** Un administrador que ve la cuenta de un cliente no debe marcarle los avisos como leídos. */
  readonly readOnly = this.auth.isImpersonating();
  readonly timeAgo = timeAgo;

  constructor() {
    this.refresh();
    const timer = setInterval(() => this.refresh(), REFRESH_MS);
    const onVisible = () => this.refresh();
    document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
  }

  look(type: string): { icon: string; color: string } {
    return LOOKS[type] ?? { icon: 'ri-notification-3-line', color: 'primary' };
  }

  refresh(): void {
    if (document.visibilityState !== 'visible' || !this.auth.isLoggedIn()) return;
    this.api
      .list(PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          // Los más antiguos que ya se cargaron con "Ver más" se conservan.
          const last = page.items.at(-1)?.id ?? 0;
          const older = page.has_more ? this.items().filter((n) => n.id < last) : [];
          this.items.set([...page.items, ...older]);
          if (!older.length) this.hasMore.set(page.has_more);
          this.unread.set(page.unread);
          this.state.set('ready');
        },
        // Si ya había avisos a la vista, un fallo de red no los borra.
        error: () => this.state.update((s) => (s === 'ready' ? s : 'error')),
      });
  }

  loadMore(): void {
    const last = this.items().at(-1);
    if (!last || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.api
      .list(PAGE_SIZE, last.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.items.update((list) => [...list, ...page.items.filter((n) => !list.some((x) => x.id === n.id))]);
          this.hasMore.set(page.has_more);
          this.loadingMore.set(false);
        },
        error: () => this.loadingMore.set(false),
      });
  }

  open(notification: PanelNotification, dropdown: { close(): void }): void {
    if (!notification.read_at && !this.readOnly) {
      this.markRead((n) => n.id === notification.id);
      this.unread.update((n) => Math.max(0, n - 1));
      this.api.read(notification.id).subscribe({ error: () => this.refresh() });
    }
    if (notification.link) {
      dropdown.close();
      this.router.navigateByUrl(notification.link);
    }
  }

  readAll(): void {
    const newest = this.items()[0];
    if (!newest || this.readOnly) return;
    this.markRead(() => true);
    this.unread.set(0);
    this.api.readAll(newest.id).subscribe({ error: () => this.refresh() });
  }

  private markRead(match: (n: PanelNotification) => boolean): void {
    const now = new Date().toISOString();
    this.items.update((list) => list.map((n) => (!n.read_at && match(n) ? { ...n, read_at: now } : n)));
  }
}
