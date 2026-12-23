import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../api-url';

export interface PanelNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string | null;
  emailed: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPage {
  items: PanelNotification[];
  has_more: boolean;
  unread: number;
}

export interface NotificationDraft {
  title: string;
  body: string;
  link: string | null;
}

/** null: no se pidió. disabled: el cliente apagó los correos en su perfil. */
export type EmailResult = 'sent' | 'failed' | 'disabled' | null;

/** Avisos del panel: los propios (campanita) y los que un administrador escribe a los clientes. */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private http = inject(HttpClient);

  list(limit: number, before?: number): Observable<NotificationPage> {
    let params = new HttpParams().set('limit', limit);
    if (before) params = params.set('before', before);
    return this.http.get<NotificationPage>(`${API_URL}/notifications`, { params });
  }

  read(id: number): Observable<unknown> {
    return this.http.post(`${API_URL}/notifications/${id}/read`, {});
  }

  /** Marca hasta el más reciente que se ve; uno que llegue en ese momento sigue sin leer. */
  readAll(upTo: number): Observable<unknown> {
    return this.http.post(`${API_URL}/notifications/read-all`, { up_to: upTo });
  }

  forClient(clientId: number): Observable<{ items: PanelNotification[] }> {
    return this.http.get<{ items: PanelNotification[] }>(`${API_URL}/admin/clients/${clientId}/notifications`);
  }

  sendToClient(clientId: number, draft: NotificationDraft & { email: boolean }): Observable<{ email: EmailResult }> {
    return this.http.post<{ email: EmailResult }>(`${API_URL}/admin/clients/${clientId}/notifications`, draft);
  }

  sendToAll(draft: NotificationDraft): Observable<{ total: number }> {
    return this.http.post<{ total: number }>(`${API_URL}/admin/notifications/broadcast`, draft);
  }
}

/** "Ahora", "hace 5 min", "hace 3 h", "ayer" o la fecha. */
export function timeAgo(iso: string): string {
  const date = new Date(iso);
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 24 * 60) return `hace ${Math.floor(minutes / 60)} h`;
  if (minutes < 48 * 60) return 'ayer';
  return date.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
}
