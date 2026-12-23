import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { API_URL } from '../api-url';

export type SocialProviderName = 'google' | 'github';
export type SocialProviders = Partial<Record<SocialProviderName, { client_id: string; redirect_uri: string }>>;

/** Lo que se guarda en esta pestaña mientras la persona está en Google o GitHub. */
interface Pending {
  provider: SocialProviderName;
  state: string;
  verifier: string;
}

export type SocialReturn =
  | { kind: 'ok'; provider: SocialProviderName; code: string; verifier: string }
  | { kind: 'cancelled' }
  | { kind: 'invalid' };

const PENDING_KEY = 'social_login';

/** Ida y vuelta a Google y GitHub. La sesión la crea el backend: ver Auth.socialLogin. */
@Injectable({ providedIn: 'root' })
export class SocialAuth {
  private http = inject(HttpClient);

  /** Solo los que tienen claves en el servidor. Si falla, no se ofrece ninguno. */
  providers(): Observable<SocialProviders> {
    return this.http.get<{ providers: SocialProviders }>(`${API_URL}/auth/social`).pipe(
      map((res) => res?.providers ?? {}),
      catchError(() => of({}))
    );
  }

  async start(provider: SocialProviderName, config: { client_id: string; redirect_uri: string }): Promise<void> {
    const pending: Pending = { provider, state: random(), verifier: random() };
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));

    const params = new URLSearchParams({
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      response_type: 'code',
      state: pending.state,
      code_challenge: base64Url(new Uint8Array(digest)),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    if (provider === 'google') {
      params.set('scope', 'openid email profile');
      // Tras el "#" los datos no llegan al servidor: HostGator bloquea (406) la respuesta normal.
      params.set('response_mode', 'fragment');
      location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
    } else {
      params.set('scope', 'read:user user:email');
      location.assign(`https://github.com/login/oauth/authorize?${params}`);
    }
  }

  /** Lee la respuesta de la dirección y la borra de ella. Solo sirve una vez. */
  finish(provider: string | null): SocialReturn {
    const params = new URLSearchParams(location.hash.length > 1 ? location.hash.slice(1) : location.search);
    const saved = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    // Después de esta vuelta: el router vuelve a escribir la dirección al terminar de navegar.
    const path = location.pathname;
    setTimeout(() => {
      if (location.pathname === path) history.replaceState(history.state, '', path);
    });

    let pending: Pending | null = null;
    try {
      pending = saved ? JSON.parse(saved) : null;
    } catch {
      pending = null;
    }

    // Sin esta comprobación, un enlace ajeno podría abrirte la sesión de otra persona.
    if (!pending || pending.provider !== provider || params.get('state') !== pending.state) return { kind: 'invalid' };
    if (params.get('error') === 'access_denied') return { kind: 'cancelled' };
    const code = params.get('code');
    return code ? { kind: 'ok', provider: pending.provider, code, verifier: pending.verifier } : { kind: 'invalid' };
  }
}

function random(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
