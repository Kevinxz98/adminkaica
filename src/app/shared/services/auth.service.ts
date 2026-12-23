import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, BehaviorSubject, catchError, switchMap, tap } from 'rxjs';
import { of } from 'rxjs';

import { API_URL } from '../api-url';
/** Tiempo sin actividad tras el cual se cierra la sesión: 2 horas. */
export const IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;
export const LAST_ACTIVITY_KEY = 'last_activity';
/** Mientras un administrador suplanta a un cliente: su propio token y la página a la que vuelve. */
export const IMPERSONATOR_KEY = 'impersonator_token';
export const IMPERSONATION_RETURN_KEY = 'impersonation_return';

interface RegisterData {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
}

interface LoginData {
  email: string;
  password: string;
}

interface AuthResponse {
  message: string;
  token: string;
  user: any;
  roles: string[];
}

@Injectable({
  providedIn: 'root',
})
export class Auth {
  private sessionChecked = false;
  private apiUrl = `${API_URL}/auth`;
  private tokenKey = 'auth_token';
  private currentUserSubject = new BehaviorSubject<any>(null);
  currentUser$ = this.currentUserSubject.asObservable();

  private loadingSubject = new BehaviorSubject<boolean>(false);
  loading$ = this.loadingSubject.asObservable();

  constructor(private http: HttpClient) {
    const savedToken = localStorage.getItem(this.tokenKey);
    if (savedToken) {
      this.loadUser();
    }
    
  }

  loadUser(): void {
    if (!this.isLoggedIn()) {
      this.currentUserSubject.next(null);
      return;
    }
    
    // Si ya tenemos usuario, no hacemos nada
    if (this.getCurrentUser()) {
      return;
    }
    
    this.loadingSubject.next(true);
    this.fetchUser().subscribe({
      next: (user) => {
        this.currentUserSubject.next(user);
        this.loadingSubject.next(false);
      },
      error: (error) => {
        console.error('Error cargando usuario:', error);
        // Si hay error (token inválido), limpiamos
        if (error.status === 401) {
          this.logout(); // Esto limpiará el localStorage
        }
        this.loadingSubject.next(false);
      }
    });
  }

  me(): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.get<any>(`${this.apiUrl}/me`, { headers });
  }

  register(data: RegisterData): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/register`, data)
      .pipe(tap((response) => this.handleAuthResponse(response)));
  }

  /** Cambia el código de Google o GitHub por una sesión de Kaica; crea la cuenta si no existe. */
  socialLogin(provider: string, code: string, code_verifier: string): Observable<AuthResponse & { created: boolean; password_cleared: boolean }> {
    return this.http
      .post<AuthResponse & { created: boolean; password_cleared: boolean }>(`${this.apiUrl}/social/${provider}`, { code, code_verifier })
      .pipe(tap((response) => this.handleAuthResponse(response)));
  }

  login(data: LoginData): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/login`, data)
      .pipe(tap((response) => this.handleAuthResponse(response)));
  }

  logout(): Observable<any> {
    this.sessionChecked = false;
    if (this.isImpersonating()) {
      // Cerrar sesión durante una suplantación cierra las dos: la del cliente y la del administrador.
      return this.http.post(`${this.apiUrl}/impersonation/stop`, {}).pipe(
        catchError(() => of(null)),
        switchMap(() => {
          localStorage.setItem(this.tokenKey, localStorage.getItem(IMPERSONATOR_KEY) ?? '');
          localStorage.removeItem(IMPERSONATOR_KEY);
          localStorage.removeItem(IMPERSONATION_RETURN_KEY);
          return this.logout();
        })
      );
    }
    const headers = this.getAuthHeaders();
    return this.http.post(`${this.apiUrl}/logout`, {}, { headers }).pipe(
      tap(() => this.clearSession())
    );
  }

  fetchUser(): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http
      .get<any>(`${this.apiUrl}/me`, { headers })
      .pipe(tap((user) => this.currentUserSubject.next(user)));
  }

  // ==================== CONFIRMACIÓN DEL CORREO ====================

  /** Confirma el correo con los datos del enlace recibido. */
  verifyEmail(data: { id: string; expires: string; signature: string }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/verify-email`, data, { headers: { Accept: 'application/json' } }).pipe(
      tap((res) => this.setEmailVerified(res?.email_verified_at, res?.user_id))
    );
  }

  /** Pide otro enlace para el usuario con sesión. */
  resendVerification(): Observable<{ email: string }> {
    return this.http
      .post<{ email: string }>(`${this.apiUrl}/verify-email/resend`, {}, { headers: { Accept: 'application/json' } })
      .pipe(tap({ error: (err) => err?.status === 409 && this.setEmailVerified(err.error?.email_verified_at) }));
  }

  // ==================== CONTRASEÑA OLVIDADA ====================

  /** La respuesta es la misma exista o no la cuenta. */
  forgotPassword(email: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/forgot-password`, { email }, { headers: { Accept: 'application/json' } });
  }

  /** Guarda la contraseña nueva. El backend cierra todas las sesiones, así que aquí también. */
  resetPassword(data: { id: string; token: string; password: string; password_confirmation: string }): Observable<any> {
    return this.http
      .post(`${this.apiUrl}/reset-password`, data, { headers: { Accept: 'application/json' } })
      .pipe(tap(() => this.clearSession()));
  }

  // ==================== SUPLANTACIÓN ====================

  isImpersonating(): boolean {
    return !!localStorage.getItem(IMPERSONATOR_KEY);
  }

  /** Entra a la cuenta de un cliente. Recarga la página para no arrastrar datos del administrador. */
  startImpersonation(token: string, returnUrl: string): void {
    localStorage.setItem(IMPERSONATOR_KEY, localStorage.getItem(this.tokenKey) ?? '');
    localStorage.setItem(IMPERSONATION_RETURN_KEY, returnUrl);
    localStorage.setItem(this.tokenKey, token);
    this.touchActivity();
    location.assign('/dashboards');
  }

  /** Vuelve a la cuenta del administrador; el token temporal se anula aunque falle la red. */
  stopImpersonation(): void {
    const done = () => restoreImpersonator();
    this.http.post(`${this.apiUrl}/impersonation/stop`, {}).subscribe({ next: done, error: done });
  }

  private setEmailVerified(date: string | undefined, userId?: number): void {
    const current = this.getCurrentUser();
    const user = current?.user ?? current;
    // El enlace puede ser de otra cuenta distinta a la que tiene la sesión abierta.
    if (!user || !date || (userId && user.id !== userId)) return;
    const updated = { ...user, email_verified_at: date };
    this.currentUserSubject.next(current.user ? { ...current, user: updated } : updated);
  }

  getCurrentUser() {
    return this.currentUserSubject.getValue();
  }

  getAuthHeaders(): HttpHeaders {
    const token = localStorage.getItem(this.tokenKey);
    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
    });
  }

  private handleAuthResponse(response: AuthResponse) {
    localStorage.setItem(this.tokenKey, response.token);
    this.touchActivity();
    this.currentUserSubject.next(response.user);
  }

  isLoggedIn(): boolean {
    return !!localStorage.getItem(this.tokenKey);
  }

  /** true si hay token y la sesión no ha caducado por inactividad. */
  isAuthenticated(): boolean {
    if (!localStorage.getItem(this.tokenKey)) return false;
    if (this.isIdleExpired()) {
      this.clearSession();
      return false;
    }
    return true;
  }

  // ==================== INACTIVIDAD ====================

  /** Registra "ahora" como última actividad (compartido entre pestañas). */
  touchActivity(): void {
    localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
  }

  /** true si hay sesión y pasaron más de IDLE_TIMEOUT_MS sin actividad. */
  isIdleExpired(): boolean {
    if (!localStorage.getItem(this.tokenKey)) return false;
    const last = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    if (!last) {
      // Sesiones abiertas antes de esta función: empiezan a contar desde ahora.
      this.touchActivity();
      return false;
    }
    return Date.now() - last > IDLE_TIMEOUT_MS;
  }

  /** Borra la sesión local sin llamar al backend. */
  clearSession(): void {
    localStorage.removeItem(this.tokenKey);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    this.sessionChecked = false;
    this.currentUserSubject.next(null);
  }

  checkSession() {
    const headers = this.getAuthHeaders();

    if (this.sessionChecked) {
      // Ya validamos, no molestamos al backend otra vez
      return of(true);
    }

    return this.http.get(`${this.apiUrl}/check`, { headers }).pipe(
      tap(() => this.sessionChecked = true)
    );
  }

  getUserState() {
    return {
      isLoggedIn: this.isLoggedIn(),
      user: this.getCurrentUser(),
      isLoading: this.loadingSubject.getValue()
    };
  }

}

/**
 * Devuelve la sesión al administrador que suplantaba y lo lleva a la ficha del cliente.
 * Fuera del servicio para que el interceptor la use cuando el token temporal vence.
 */
export function restoreImpersonator(): void {
  const admin = localStorage.getItem(IMPERSONATOR_KEY);
  if (!admin) return;
  const back = localStorage.getItem(IMPERSONATION_RETURN_KEY) || '/clients/view-clients';
  localStorage.setItem('auth_token', admin);
  localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
  localStorage.removeItem(IMPERSONATOR_KEY);
  localStorage.removeItem(IMPERSONATION_RETURN_KEY);
  location.assign(back);
}
