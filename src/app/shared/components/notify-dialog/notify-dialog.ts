import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { Observable } from 'rxjs';
import { EmailResult, NotificationsService } from '../../services/notifications.service';

export interface NotifyTarget {
  id: number;
  name: string;
  email: string;
  /** false: apagó los correos en su perfil. */
  acceptsEmail: boolean;
}

export type NotifyResult = { email?: EmailResult; total?: number };

/** Ventana para escribir un aviso. Sin `target` se envía a todos los clientes. */
@Component({
  selector: 'app-notify-dialog',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './notify-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotifyDialog {
  readonly modal = inject(NgbActiveModal);
  private api = inject(NotificationsService);

  target = signal<NotifyTarget | null>(null);
  title = signal('');
  body = signal('');
  link = signal('');
  email = signal(false);

  sending = signal(false);
  error = signal('');
  /** El envío a todos no se puede deshacer: pide un segundo clic. */
  confirming = signal(false);

  readonly links = [
    { value: '', label: 'Ninguna' },
    { value: '/agents/my-agents', label: 'Mis agentes' },
    { value: '/agents/view-agents', label: 'Agentes disponibles' },
    { value: '/pages/profile-settings', label: 'Editar perfil' },
  ];

  /** Al cambiar el texto se quita el error y hay que volver a confirmar. */
  edited(): void {
    this.error.set('');
    this.confirming.set(false);
  }

  send(): void {
    if (this.sending()) return;
    const title = this.title().trim();
    const body = this.body().trim();
    if (title.length < 3 || body.length < 3) {
      this.error.set('Escribe un título y un mensaje de al menos 3 letras.');
      return;
    }
    this.error.set('');

    const target = this.target();
    if (!target && !this.confirming()) {
      this.confirming.set(true);
      return;
    }

    const draft = { title, body, link: this.link() || null };
    const request: Observable<NotifyResult> = target
      ? this.api.sendToClient(target.id, { ...draft, email: this.email() })
      : this.api.sendToAll(draft);

    this.sending.set(true);
    request.subscribe({
      next: (res) => this.modal.close(res),
      error: (err) => {
        this.sending.set(false);
        this.confirming.set(false);
        this.error.set(this.message(err));
      },
    });
  }

  private message(err: any): string {
    const first = Object.values(err?.error?.errors ?? {})[0] as string[] | undefined;
    if (first?.[0]) return first[0];
    switch (err?.status) {
      case 0:
        return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
      case 403:
        return 'Tu cuenta no tiene permiso para enviar avisos.';
      case 404:
        return 'Este cliente ya no existe.';
      case 429:
        return 'Enviaste varios avisos seguidos. Espera un minuto.';
      default:
        return 'No pudimos enviar el aviso. Inténtalo de nuevo.';
    }
  }
}
