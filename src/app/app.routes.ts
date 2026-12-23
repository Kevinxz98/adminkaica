import { Routes } from '@angular/router';
import { FullLayout } from './shared/layouts/full-layout/full-layout';
import { Full_Content_Routes } from './shared/routes/content.routes';
import { Authentication_ROUTES } from './shared/routes/authentication.routes';
import { AuthenticationLayout } from './shared/layouts/authentication-layout/authentication-layout';
import { authGuard } from './shared/guards/auth-guard';
import { guestGuard } from './shared/guards/guest-guard';

export const routes: Routes = [

  { path: '', redirectTo: 'auth/login', pathMatch: 'full' },
  {
    path: 'auth/login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('../app/authentication/login-page/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'auth/register',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('../app/authentication/register-page/register-page').then((m) => m.RegisterPage),
  },
  {
    path: 'auth/forgot-password',
    loadComponent: () =>
      import('../app/authentication/forgot-password/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    // Enlace del correo para crear una contraseña nueva: con o sin sesión.
    path: 'auth/reset-password',
    loadComponent: () => import('../app/authentication/reset-password/reset-password').then((m) => m.ResetPassword),
  },
  {
    // Regreso desde Google o GitHub.
    path: 'auth/callback/:provider',
    loadComponent: () =>
      import('../app/authentication/social-callback/social-callback').then((m) => m.SocialCallback),
  },
  {
    // Enlace del correo de confirmación: con o sin sesión.
    path: 'auth/verify-email',
    loadComponent: () => import('../app/authentication/verify-email/verify-email').then((m) => m.VerifyEmail),
  },
  { path: '', component: FullLayout, children: Full_Content_Routes, canActivate: [authGuard] },
  { path: '', component: AuthenticationLayout, children: Authentication_ROUTES },
  {
    path: 'agents/test-agent/:public_key',
    loadComponent: () => import('../app/components/agents/test-agent/test-agent').then((m) => m.TestAgent),
  },
  
];
