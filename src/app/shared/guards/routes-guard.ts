import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth.service';
import { catchError, map, of } from 'rxjs';

export const routesGuard: CanActivateFn = (route, state) => {
 const authService = inject(Auth);
  const router = inject(Router);

  // Sin token o caducada por inactividad: directo al login.
  if (!authService.isAuthenticated()) {
    return router.createUrlTree(['/auth/login']);
  }

  return authService.checkSession().pipe(
    map(() => true), // sesión válida
    catchError(() => {
      authService.clearSession();
      router.navigate(['/auth/login']);
      return of(false);
    })
  );
};
