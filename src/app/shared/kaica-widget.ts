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

function injectScript(id: string, clientId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = id;
    script.src = WIDGET_SRC;
    script.async = true;
    script.dataset['client'] = clientId;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('No se pudo cargar el widget'));
    document.body.appendChild(script);
  });
}

/** Última carga pedida y la cola que las ordena. */
let lastRequest = 0;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Deja un solo widget en la página. Un script que ya se está descargando no se puede
 * cancelar, así que se espera a que termine y se quita lo que haya creado; si no,
 * al cambiar rápido de página quedarían dos chats.
 */
function showWidget(id: string, clientId: string): Promise<void> {
  const request = ++lastRequest;
  removeWidgetElements();
  const result = queue.then(() => {
    if (request !== lastRequest) return; // ya se pidió otro
    removeWidgetElements();
    document.getElementById(TEST_SCRIPT_ID)?.remove();
    document.getElementById(SUPPORT_SCRIPT_ID)?.remove();
    return injectScript(id, clientId);
  });
  queue = result.catch(() => {});
  return result;
}

/**
 * Cambia el chat de soporte por el agente del cliente.
 * Resuelve cuando el botón del agente ya está en la página.
 */
export function mountTestWidget(publicKey: string): Promise<void> {
  return showWidget(TEST_SCRIPT_ID, publicKey);
}

/** Quita el agente de prueba y vuelve a poner el chat de soporte de Kaica. */
export function restoreSupportWidget(): void {
  showWidget(SUPPORT_SCRIPT_ID, SUPPORT_CLIENT).catch(() => {});
}
