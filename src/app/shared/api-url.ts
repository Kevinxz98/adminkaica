import { Environment as local } from './environment';
import { Environment as production } from './environment.prod';

/** true cuando el panel se abre en la máquina de desarrollo (ng serve). */
export const IS_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(
  globalThis.location?.hostname ?? ''
);

/**
 * Raíz pública del backend (la carpeta public/ de Laravel).
 * - Local:      http://localhost:8000          (php artisan serve)
 * - Producción: https://backend.kaica.co/public
 * Úsala para archivos: `${BACKEND_URL}/storage/...`, `${BACKEND_URL}/chatbots/avatar/...`
 */
export const BACKEND_URL = IS_LOCAL ? local.backendUrl : `${production.backendUrl}/public`;

/** Base de la API: `${API_URL}/auth/login`, `${API_URL}/agents`, ... */
export const API_URL = `${BACKEND_URL}/api`;
