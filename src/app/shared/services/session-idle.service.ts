import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { Auth } from './auth.service';

/** Cada cuánto se guarda la actividad como máximo (evita escribir en cada movimiento del ratón). */
const TOUCH_THROTTLE_MS = 30 * 1000;
/** Cada cuánto se comprueba si la sesión caducó. */
const CHECK_INTERVAL_MS = 60 * 1000;
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'];

/**
 * Cierra la sesión tras 2 horas sin actividad (ver IDLE_TIMEOUT_MS en Auth).
 * La última actividad se guarda en localStorage, así que usar el panel en
 * cualquier pestaña mantiene viva la sesión en todas.
 */
@Injectable({ providedIn: 'root' })
export class SessionIdleService {
  private auth = inject(Auth);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  private started = false;
  private lastTouch = 0;

  start(): void {
    if (this.started) return;
    this.started = true;

    const onActivity = () => this.onActivity();
    ACTIVITY_EVENTS.forEach((e) =>
      window.addEventListener(e, onActivity, { passive: true, capture: true }),
    );

    // Al volver a la pestaña (o despertar el equipo) se comprueba enseguida.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.check();
    });

    // Si en otra pestaña se cerró la sesión, esta también vuelve al login.
    window.addEventListener('storage', (e) => {
      if (e.key === 'auth_token' && !e.newValue && this.isOnPrivateRoute()) {
        this.router.navigate(['/auth/login']);
      }
    });

    setInterval(() => this.check(), CHECK_INTERVAL_MS);
    this.check();
  }

  private onActivity(): void {
    if (!this.auth.isLoggedIn()) return;
    // Si ya caducó, la actividad no la revive: se cierra.
    if (this.auth.isIdleExpired()) {
      this.expire();
      return;
    }
    const now = Date.now();
    if (now - this.lastTouch < TOUCH_THROTTLE_MS) return;
    this.lastTouch = now;
    this.auth.touchActivity();
  }

  private check(): void {
    if (this.auth.isIdleExpired()) this.expire();
  }

  private expire(): void {
    if (!this.auth.isLoggedIn()) return;

    // Se intenta invalidar el token en el backend; la sesión local se borra igual.
    this.auth.logout().subscribe({ error: () => {} });
    this.auth.clearSession();

    if (!this.isOnPrivateRoute()) return;
    this.toastr.info('Tu sesión se cerró tras 2 horas de inactividad', 'Kaica', {
      timeOut: 6000,
      positionClass: 'toast-top-right',
    });
    this.router.navigate(['/auth/login']);
  }

  private isOnPrivateRoute(): boolean {
    const path = location.pathname;
    return !path.startsWith('/auth/') && !path.startsWith('/agents/test-agent/');
  }
}
