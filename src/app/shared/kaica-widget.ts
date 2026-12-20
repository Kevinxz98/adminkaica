/**
 * Widget de chat de Kaica (bot.kaica.co).
 *
 * El panel carga en index.html el chat de soporte de Kaica. El mismo script sirve
 * para los agentes de los clientes, pero crea elementos con IDs fijos
 * (#chat-toggle, #cb-input, ...), así que solo puede haber uno en la página.
 */

/** Script que pegan los clientes en su sitio y que usa la página de prueba. */
export const WIDGET_SRC = 'https://bot.kaica.co/widget/embed.js';

/** Agente de soporte de Kaica (el mismo de index.html). */
const SUPPORT_CLIENT = '90b0c362ac87f7acc6b5f9486193b943';

const TEST_SCRIPT_ID = 'kaica-test-widget';
const SUPPORT_SCRIPT_ID = 'kaica-support-widget';

/** Código que el cliente copia para instalar su agente. */
export function embedSnippet(publicKey: string): string {
  return `<script src="${WIDGET_SRC}" data-client="${publicKey}"></script>`;
}

/** Quita de la página el widget que esté abierto (soporte o prueba). */
function removeWidgetElements(): void {
  document.querySelectorAll('.chatbot-widget, #chat-toggle').forEach((el) => el.remove());
}

function injectScript(id: string, clientId: string): HTMLScriptElement {
  document.getElementById(id)?.remove();
  const script = document.createElement('script');
  script.id = id;
  script.src = WIDGET_SRC;
  script.async = true;
  script.dataset['client'] = clientId;
  document.body.appendChild(script);
  return script;
}

/**
 * Cambia el chat de soporte por el agente del cliente.
 * Resuelve cuando el botón del agente ya está en la página.
 */
export function mountTestWidget(publicKey: string): Promise<void> {
  removeWidgetElements();
  return new Promise((resolve, reject) => {
    const script = injectScript(TEST_SCRIPT_ID, publicKey);
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('No se pudo cargar el widget'));
  });
}

/** Quita el agente de prueba y vuelve a poner el chat de soporte de Kaica. */
export function restoreSupportWidget(): void {
  document.getElementById(TEST_SCRIPT_ID)?.remove();
  removeWidgetElements();
  injectScript(SUPPORT_SCRIPT_ID, SUPPORT_CLIENT);
}
