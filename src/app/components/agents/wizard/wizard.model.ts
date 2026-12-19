export interface ChatbotConfig {
  // Step 1 - Información General
  nombre: string;
  categoria: string;
  idioma: string;
  avatar: File | null;
  
  // Step 2 - Tono y Personalidad
  estilo: string;
  nivelTecnico: number;
  usoEmojis: string;

  nombreEmpresa: string;
  sitioWeb: string;
  descripcionEmpresa: string;
  horarioAtencion: string;
  informacionAdicional: string;
  
  // Step 3 - Mensajes Automáticos
  mensajeBienvenida: string;
  mensajeNoDisponible: string;
  mensajeAusencia: string;
  respuestasRapidas: string[];
  
  // Step 4 - Canales de comunicación
  canales: string[];
  color: string
  posicion: string
  mostrarAvatar: boolean;
  sonidoNotificacion: boolean;
  tamanoWidget: string;
  whatsappBusiness: string;
  
  // Step 5 - Inteligencia / Configuración Smart
  objetivoPrincipal: string;
  preguntasFrecuentes: string;
  temasExcluidos: string;
  datosCapturar: string[];
  
  // Step 7 - Confirmación
  estadoActivacion: string;
}

// ======================================================================
// Opciones y pasos del wizard. Los "value" deben coincidir con la
// validación de ChatbotController (apikaica).
// ======================================================================

export type AgentChannelId = 'web' | 'whatsapp' | 'voice';

export type StepId =
  | 'identidad'
  | 'negocio'
  | 'personalidad'
  | 'conocimiento'
  | 'mensajes'
  | 'widget'
  | 'whatsapp'
  | 'voz'
  | 'revision';

export interface WizardStep {
  id: StepId;
  title: string;
  subtitle: string;
  icon: string;
}

export interface Option {
  value: string;
  label: string;
  hint?: string;
  icon?: string;
}

const COMMON_START: WizardStep[] = [
  { id: 'identidad', title: 'Identidad', subtitle: 'Nombre, idioma y avatar', icon: 'ri-user-smile-line' },
  { id: 'negocio', title: 'Tu negocio', subtitle: 'Lo que el agente debe saber', icon: 'ri-store-2-line' },
  { id: 'personalidad', title: 'Personalidad', subtitle: 'Tono y estilo', icon: 'ri-emotion-line' },
  { id: 'conocimiento', title: 'Objetivo', subtitle: 'Metas y límites', icon: 'ri-focus-3-line' },
  { id: 'mensajes', title: 'Mensajes', subtitle: 'Bienvenida y respuestas', icon: 'ri-message-3-line' },
];

const CHANNEL_STEP: Record<AgentChannelId, WizardStep> = {
  web: { id: 'widget', title: 'Widget', subtitle: 'Cómo se ve en tu web', icon: 'ri-palette-line' },
  whatsapp: { id: 'whatsapp', title: 'WhatsApp', subtitle: 'Número y atención', icon: 'ri-whatsapp-line' },
  voice: { id: 'voz', title: 'Voz', subtitle: 'Voz y llamadas', icon: 'ri-mic-line' },
};

const REVIEW: WizardStep = {
  id: 'revision',
  title: 'Revisar y activar',
  subtitle: 'Confirma y publica',
  icon: 'ri-rocket-2-line',
};

export function stepsFor(channel: AgentChannelId): WizardStep[] {
  return [...COMMON_START, CHANNEL_STEP[channel] ?? CHANNEL_STEP.web, REVIEW];
}

export const CHANNEL_META: Record<AgentChannelId, { label: string; icon: string; noun: string }> = {
  web: { label: 'Chat web', icon: 'ri-chat-smile-3-line', noun: 'chat de tu web' },
  whatsapp: { label: 'WhatsApp', icon: 'ri-whatsapp-line', noun: 'WhatsApp' },
  voice: { label: 'Agente de voz', icon: 'ri-phone-line', noun: 'llamadas' },
};

export const CATEGORIAS: Option[] = [
  { value: 'Ventas', label: 'Ventas', icon: 'ri-shopping-bag-3-line' },
  { value: 'Soporte', label: 'Soporte', icon: 'ri-customer-service-2-line' },
  { value: 'Reservas', label: 'Reservas', icon: 'ri-calendar-check-line' },
  { value: 'Educación', label: 'Educación', icon: 'ri-graduation-cap-line' },
  { value: 'Servicios profesionales', label: 'Servicios profesionales', icon: 'ri-briefcase-4-line' },
  { value: 'Otro', label: 'Otro', icon: 'ri-apps-2-line' },
];

export const IDIOMAS: Option[] = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'Inglés' },
  { value: 'pt', label: 'Portugués' },
  { value: 'fr', label: 'Francés' },
  { value: 'de', label: 'Alemán' },
  { value: 'it', label: 'Italiano' },
];

export const ESTILOS: Option[] = [
  { value: 'Profesional', label: 'Profesional', hint: 'Claro, seguro y confiable.' },
  { value: 'Formal', label: 'Formal', hint: 'Trato de usted y lenguaje cuidado.' },
  { value: 'Casual', label: 'Casual', hint: 'Cercano, como un amigo que sabe.' },
  { value: 'Divertido', label: 'Divertido', hint: 'Con humor y mucha energía.' },
  { value: 'Educativo', label: 'Educativo', hint: 'Explica paso a paso y con paciencia.' },
];

export const USO_EMOJIS: Option[] = [
  { value: 'Sí', label: 'Sí' },
  { value: 'Que los decida según contexto', label: 'Según el contexto' },
  { value: 'No', label: 'No' },
];

export const OBJETIVOS: Option[] = [
  { value: 'Generar ventas', label: 'Generar ventas', icon: 'ri-money-dollar-circle-line' },
  { value: 'Atender clientes', label: 'Atender clientes', icon: 'ri-chat-heart-line' },
  { value: 'Reservas / agendamiento', label: 'Agendar citas', icon: 'ri-calendar-event-line' },
  { value: 'Información rápida', label: 'Información rápida', icon: 'ri-flashlight-line' },
  { value: 'FAQ', label: 'Preguntas frecuentes', icon: 'ri-question-answer-line' },
  { value: 'Todos los anteriores', label: 'Todo lo anterior', icon: 'ri-stack-line' },
];

export const DATOS_CAPTURAR: Option[] = [
  { value: 'Nombre', label: 'Nombre', icon: 'ri-user-line' },
  { value: 'Teléfono', label: 'Teléfono', icon: 'ri-phone-line' },
  { value: 'Email', label: 'Email', icon: 'ri-mail-line' },
  { value: 'Otro campo', label: 'Otro dato', icon: 'ri-add-circle-line' },
];

export const ESTADOS: Option[] = [
  { value: 'Activar', label: 'Activar ahora', hint: 'Empieza a atender en cuanto lo conectes.', icon: 'ri-flashlight-fill' },
  { value: 'Solo guardar', label: 'Guardar sin activar', hint: 'Queda listo; lo activas cuando quieras.', icon: 'ri-save-3-line' },
  { value: 'Guardar como borrador', label: 'Borrador', hint: 'Lo terminas de configurar después.', icon: 'ri-draft-line' },
];
