import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, BehaviorSubject, tap, of, switchMap } from 'rxjs';

import { API_URL } from '../api-url';
interface AuthResponse {
  message: string;
  token: string;
  user: any;
  roles: string[];
}

/** Canal por el que atiende un agente. */
export type AgentChannel = 'web' | 'whatsapp' | 'voice';

export interface Service {
  id?: number;
  name: string;
  description: string;
  lead: string;
  image?: string;
  price: number;
  features?: string[];
  price_monthly: number;
  slug?: string;
  channel?: AgentChannel;
  status?: 'active' | 'inactive';
  message: string;
}

@Injectable({
  providedIn: 'root',
})
export class Servicios {
  private apiUrl = `${API_URL}/services`;
  private tokenKey = 'auth_token';
  private currentUserSubject = new BehaviorSubject<any>(null);
  currentUser$ = this.currentUserSubject.asObservable();

  constructor(private http: HttpClient) {}

  private handleAuthResponse(response: AuthResponse) {
    localStorage.setItem(this.tokenKey, response.token);
    this.currentUserSubject.next(response.user);
  }

  getServices(): Observable<Service[]> {
    const headers = new HttpHeaders({
      Accept: 'application/json',
    });

    return this.http.get<Service[]>(this.apiUrl, { headers });
  }

  getServiceById(id: number): Observable<Service> {
    return this.http.get<Service>(`${this.apiUrl}/${id}`);
  }

  createService(data: FormData): Observable<any> {
    const headers = new HttpHeaders({
      Accept: 'application/json',
    });

    return this.http.post<any>(this.apiUrl, data, { headers });
  }

  updateService(id: number, data: FormData): Observable<any> {
    return this.http
      .post<any>(`${this.apiUrl}/update/${id}?_method=PUT`, data)
      .pipe(
        tap({
          next: (res) => console.log('Respuesta del servidor:', res),
          error: (err) => console.error('Error del servidor:', err),
        })
      );
  }

  deleteService(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/${id}`);
  }

  /** Etiquetas <img src="data:..."> que Quill incrusta al pegar o insertar imágenes. */
  static inlineImageTags(html: string): string[] {
    return html.match(/<img[^>]+src="data:image\/[^">]+"[^>]*>/g) ?? [];
  }

  /**
   * Sube al backend las imágenes base64 de la descripción y guarda la
   * descripción con las URLs definitivas. Si no hay imágenes, no hace nada.
   */
  persistInlineImages(id: number, html: string): Observable<unknown> {
    const tags = Servicios.inlineImageTags(html);
    if (!tags.length) return of(null);

    const fd = new FormData();
    tags.forEach((tag, i) => {
      const src = tag.match(/src="([^"]+)"/)?.[1];
      if (src) fd.append('images_quill[]', base64ToFile(src, `descripcion_${i}.png`));
    });
    fd.append('_method', 'PUT');

    return this.updateService(id, fd).pipe(
      switchMap((res) => {
        let finalHtml = html;
        (res?.uploaded_urls ?? []).forEach((url: string, i: number) => {
          finalHtml = finalHtml.replace(tags[i], `<img src="${url}">`);
        });
        const fd2 = new FormData();
        fd2.append('description', finalHtml);
        fd2.append('_method', 'PUT');
        return this.updateService(id, fd2);
      })
    );
  }
}

function base64ToFile(dataUrl: string, filename: string): File {
  const [meta, data] = dataUrl.split(',');
  const mime = meta.match(/:(.*?);/)?.[1] ?? 'image/png';
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], filename, { type: mime });


}
