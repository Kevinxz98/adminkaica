import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { IMPERSONATOR_KEY, restoreImpersonator } from '../shared/services/auth.service';

export const AuthInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const token = localStorage.getItem('auth_token');

  const cloned = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(cloned).pipe(
    catchError((err) => {
      // Venció la sesión temporal de una suplantación: se vuelve a la cuenta del administrador.
      if (err.status === 401 && localStorage.getItem(IMPERSONATOR_KEY)) {
        restoreImpersonator();
        return throwError(() => err);
      }
      if (err.status === 401) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('last_activity');
        router.navigate(['/auth/login']);
      }
      return throwError(() => err);
    })
  );
};
