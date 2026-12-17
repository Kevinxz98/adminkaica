import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth.service';

/**
 * Para pantallas de invitado (login, registro): si ya hay sesión guardada,
 * manda directo al panel en lugar de mostrar el formulario.
 * Si el token ya no es válido, el routesGuard de dashboards lo borra y
 * devuelve al login, así que no hay bucle.
 */
export const guestGuard: CanActivateFn = () => {
  const authService = inject(Auth);
  const router = inject(Router);

  return authService.isAuthenticated() ? router.createUrlTree(['/dashboards']) : true;
};
