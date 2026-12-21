/** Mensaje para el usuario cuando no se pudo enviar otro enlace. */
export function resendError(err: any): string {
  switch (err?.status) {
    case 0:
      return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
    case 429: {
      const seconds = Number(err?.error?.retry_after) || 60;
      const wait = seconds > 90 ? `${Math.ceil(seconds / 60)} minutos` : `${seconds} segundos`;
      return `Ya enviamos un correo hace poco. Espera ${wait} para pedir otro.`;
    }
    default:
      return 'No pudimos enviar el correo. Inténtalo de nuevo más tarde.';
  }
}
