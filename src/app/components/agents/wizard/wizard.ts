import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { ChatbotService } from '../../../shared/services/chatbot-service.service';
import { AgentService } from '../../../shared/services/agent-service.service';
import { ClientsService } from '../../../shared/services/clients-service.service';
import { AgentChannel } from '../../../shared/services/servicios.service';
import { BACKEND_URL } from '../../../shared/api-url';
import {
  CATEGORIAS,
  CHANNEL_META,
  DATOS_CAPTURAR,
  ESTADOS,
  ESTILOS,
  IDIOMAS,
  OBJETIVOS,
  StepId,
  USO_EMOJIS,
  WizardStep,
  stepsFor,
} from './wizard.model';

const PHONE = /^\+?[0-9 ]{7,20}$/;
const MAX_AVATAR = 2 * 1024 * 1024;
const DEFAULT_COLOR = '#2563EB';

/** Estado guardado por el backend → opción del formulario. */
const ESTADO_INVERSO: Record<string, string> = {
  Activo: 'Activar',
  Guardado: 'Solo guardar',
  Borrador: 'Guardar como borrador',
};

@Component({
  selector: 'app-wizard',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './wizard.html',
  styleUrl: './wizard.scss',
})
export class Wizard implements OnInit {
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private chatbotService = inject(ChatbotService);
  private agentService = inject(AgentService);
  private clients = inject(ClientsService);
  private toastr = inject(ToastrService);

  // Opciones (los valores coinciden con la validación del backend).
  readonly categorias = CATEGORIAS;
  readonly idiomas = IDIOMAS;
  readonly estilos = ESTILOS;
  readonly usoEmojisOptions = USO_EMOJIS;
  readonly objetivos = OBJETIVOS;
  readonly datosOptions = DATOS_CAPTURAR;
  readonly estados = ESTADOS;
  readonly colores = ['#2563EB', '#7C3AED', '#DB2777', '#DC2626', '#EA580C', '#16A34A', '#0D9488', '#111827'];

  slug: string | null = null;
  publicKey: string | null = null;
  isEdit = false;
  /** Abierto desde clients/agents/edit: un administrador edita el agente de un cliente. */
  readonly admin = !!inject(ActivatedRoute).snapshot.data['admin'];
  owner = signal<{ id: number; name: string; email: string } | null>(null);

  agentName = signal('');
  channel = signal<AgentChannel>('web');
  loading = signal(true);
  loadError = signal<string | null>(null);
  saving = signal(false);
  saved = signal(false);
  submitError = signal<string | null>(null);

  stepIndex = signal(0);
  /** Pasos en los que el usuario intentó avanzar: ahí se muestran los errores. */
  private attempted = signal<Set<StepId>>(new Set());
  /** Paso más lejano al que llegó (para permitir saltar con el menú). */
  private furthest = signal(0);
  furthestIndex = this.furthest.asReadonly();

  avatarFile = signal<File | null>(null);
  avatarPreview = signal<string | null>(null);
  avatarError = signal<string | null>(null);
  previewOpen = signal(true);

  form = this.fb.nonNullable.group({
    // Identidad
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    categoria: ['', Validators.required],
    idioma: ['es', Validators.required],
    // Negocio
    nombreEmpresa: ['', [Validators.required, Validators.maxLength(150)]],
    sitioWeb: ['', urlValidator()],
    descripcionEmpresa: ['', [Validators.required, Validators.maxLength(1000)]],
    horarioAtencion: ['', Validators.maxLength(200)],
    informacionAdicional: ['', Validators.maxLength(500)],
    // Personalidad
    estilo: ['', Validators.required],
    nivelTecnico: [50],
    usoEmojis: ['Que los decida según contexto', Validators.required],
    // Conocimiento
    objetivoPrincipal: ['', Validators.required],
    preguntasFrecuentes: ['', Validators.maxLength(1000)],
    temasExcluidos: ['', Validators.maxLength(500)],
    datosCapturar: this.fb.nonNullable.control<string[]>([]),
    // Mensajes
    mensajeBienvenida: ['', [Validators.required, Validators.maxLength(250)]],
    mensajeNoDisponible: ['', [Validators.required, Validators.maxLength(200)]],
    mensajeAusencia: ['', [Validators.required, Validators.maxLength(200)]],
    respuestasRapidas: this.fb.array<FormControl<string>>([]),
    // Web
    color: [DEFAULT_COLOR, Validators.required],
    posicion: ['bottom-right'],
    tamanoWidget: ['mediano'],
    mostrarAvatar: [true],
    sonidoNotificacion: [false],
    // WhatsApp
    wa: this.fb.nonNullable.group({
      telefono: ['', [Validators.required, Validators.pattern(PHONE)]],
      nombreVisible: ['', Validators.maxLength(60)],
      respuestaFueraHorario: [true],
      derivarHumano: [false],
      telefonoDerivacion: ['', Validators.pattern(PHONE)],
    }),
    // Voz
    voice: this.fb.nonNullable.group({
      voz: ['femenina', Validators.required],
      velocidad: [1, [Validators.required, Validators.min(0.75), Validators.max(1.25)]],
      transferirA: ['', Validators.pattern(PHONE)],
      grabarLlamadas: [false],
    }),
    // Revisión
    estadoActivacion: ['Activar', Validators.required],
  });

  newQuickReply = new FormControl('', { nonNullable: true });

  /** Valores del formulario como señal, para la vista previa. */
  v = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  meta = computed(() => CHANNEL_META[this.channel()]);
  steps = computed<WizardStep[]>(() => stepsFor(this.channel()));
  step = computed(() => this.steps()[this.stepIndex()]);
  isLast = computed(() => this.stepIndex() === this.steps().length - 1);
  progress = computed(() => Math.round(((this.stepIndex() + 1) / this.steps().length) * 100));
  maxQuickReplies = computed(() => (this.channel() === 'whatsapp' ? 3 : 6));

  avatarSrc = computed(() => this.avatarPreview());
  initial = computed(() => (this.v().nombre || 'A').trim().charAt(0).toUpperCase());

  constructor() {
    this.slug = this.route.snapshot.paramMap.get('slug');
    this.publicKey = this.route.snapshot.paramMap.get('public_key');
    this.isEdit = !!this.publicKey;
    inject(DestroyRef).onDestroy(() => this.revokeAvatar());

    // Normaliza el sitio web: "miempresa.com" → "https://www.miempresa.com".
    const web = this.form.controls.sitioWeb;
    web.valueChanges.subscribe((value) => {
      const url = (value ?? '').trim();
      if (!url || /^https?:\/\//i.test(url)) return;
      if (/^(www\.)?[a-z0-9-]+(\.[a-z]{2,})+$/i.test(url)) {
        web.setValue('https://www.' + url.replace(/^www\./i, ''), { emitEvent: false });
      }
    });

    // El número de derivación solo cuenta si la derivación está activa.
    this.form.controls.wa.controls.derivarHumano.valueChanges.subscribe(() => this.syncDerivacion());

    // Solo se exige lo del canal elegido.
    this.applyChannelValidators('web');
  }

  private syncDerivacion(): void {
    const wa = this.form.controls.wa;
    const tel = wa.controls.telefonoDerivacion;
    if (wa.enabled && wa.controls.derivarHumano.value) tel.enable({ emitEvent: false });
    else tel.disable({ emitEvent: false });
  }

  ngOnInit(): void {
    if (this.isEdit) this.loadChatbot();
    else this.loadService();
  }

  // ==================== Carga ====================
  private loadService(): void {
    if (!this.slug) {
      this.loadError.set('No se indicó qué agente quieres contratar.');
      this.loading.set(false);
      return;
    }
    this.agentService.getAgentBySlug(this.slug).subscribe({
      next: (agent) => {
        this.agentName.set(agent?.name ?? '');
        this.setChannel(agent?.channel ?? 'web');
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set('No encontramos este tipo de agente.');
        this.loading.set(false);
      },
    });
  }

  private loadChatbot(): void {
    const load$ = this.admin
      ? this.clients.getAdminAgent(this.publicKey!)
      : this.chatbotService.getChatbotByPublicKey(this.publicKey!);
    load$.subscribe({
      next: (c) => {
        if (this.admin) this.owner.set(c.owner ?? null);
        this.setChannel(c.channel ?? 'web');
        this.agentName.set(c.nombre ?? '');
        // Sin nulos: los controles del formulario no los admiten.
        const cfg = Object.fromEntries(
          Object.entries(c.channel_config ?? {}).filter(([, val]) => val !== null && val !== undefined)
        );
        this.form.patchValue({
          nombre: c.nombre ?? '',
          categoria: c.categoria ?? '',
          idioma: c.idioma ?? 'es',
          nombreEmpresa: c.nombreEmpresa ?? '',
          sitioWeb: c.sitioWeb ?? '',
          descripcionEmpresa: c.descripcionEmpresa ?? '',
          horarioAtencion: c.horarioAtencion ?? '',
          informacionAdicional: c.informacionAdicional ?? '',
          estilo: c.estilo ?? '',
          nivelTecnico: c.nivelTecnico ?? 50,
          usoEmojis: USO_EMOJIS.some((o) => o.value === c.usoEmojis)
            ? c.usoEmojis
            : 'Que los decida según contexto',
          objetivoPrincipal: c.objetivoPrincipal ?? '',
          preguntasFrecuentes: c.preguntasFrecuentes ?? '',
          temasExcluidos: c.temasExcluidos ?? '',
          datosCapturar: Array.isArray(c.datosCapturar) ? c.datosCapturar : [],
          mensajeBienvenida: c.mensajeBienvenida ?? '',
          mensajeNoDisponible: c.mensajeNoDisponible ?? '',
          mensajeAusencia: c.mensajeAusencia ?? '',
          color: c.color || DEFAULT_COLOR,
          posicion: c.posicion || 'bottom-right',
          tamanoWidget: c.tamanoWidget || 'mediano',
          mostrarAvatar: !!c.mostrarAvatar,
          sonidoNotificacion: !!c.sonidoNotificacion,
          wa: { ...this.form.controls.wa.getRawValue(), ...(c.channel === 'whatsapp' ? cfg : {}) },
          voice: { ...this.form.controls.voice.getRawValue(), ...(c.channel === 'voice' ? cfg : {}) },
          estadoActivacion: ESTADO_INVERSO[c.estadoActivacion] ?? 'Activar',
        });
        this.quickReplies.clear();
        (Array.isArray(c.respuestasRapidas) ? c.respuestasRapidas : []).forEach((r: string) =>
          this.quickReplies.push(new FormControl(r, { nonNullable: true }))
        );
        if (c.avatar) this.avatarPreview.set(`${BACKEND_URL}/storage/${c.avatar}`);
        // Al editar, todos los pasos están disponibles.
        this.furthest.set(this.steps().length - 1);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(
          err?.status === 403
            ? this.admin
              ? 'Tu cuenta no tiene permiso para ver los agentes de los clientes.'
              : 'Este agente no pertenece a tu cuenta.'
            : err?.status === 404
              ? 'No encontramos este agente. Puede que lo hayas eliminado.'
              : 'No pudimos cargar este agente.'
        );
        this.loading.set(false);
      },
    });
  }

  private setChannel(channel: AgentChannel): void {
    const valid: AgentChannel[] = ['web', 'whatsapp', 'voice'];
    const ch = valid.includes(channel) ? channel : 'web';
    this.channel.set(ch);
    this.applyChannelValidators(ch);
  }

  /** Desactiva los grupos de otros canales para que no bloqueen la validación. */
  private applyChannelValidators(ch: AgentChannel): void {
    const { wa, voice, usoEmojis } = this.form.controls;
    ch === 'whatsapp' ? wa.enable({ emitEvent: false }) : wa.disable({ emitEvent: false });
    ch === 'voice' ? voice.enable({ emitEvent: false }) : voice.disable({ emitEvent: false });
    // En llamadas no hay emojis.
    ch === 'voice' ? usoEmojis.disable({ emitEvent: false }) : usoEmojis.enable({ emitEvent: false });
    this.syncDerivacion();
    this.form.updateValueAndValidity();
  }

  // ==================== Navegación ====================
  get quickReplies(): FormArray<FormControl<string>> {
    return this.form.controls.respuestasRapidas;
  }

  /** Controles que se validan en cada paso. */
  private stepControls(id: StepId): AbstractControl[] {
    const c = this.form.controls;
    switch (id) {
      case 'identidad':
        return [c.nombre, c.categoria, c.idioma];
      case 'negocio':
        return [c.nombreEmpresa, c.sitioWeb, c.descripcionEmpresa, c.horarioAtencion, c.informacionAdicional];
      case 'personalidad':
        return [c.estilo, c.usoEmojis];
      case 'conocimiento':
        return [c.objetivoPrincipal, c.preguntasFrecuentes, c.temasExcluidos];
      case 'mensajes':
        return [c.mensajeBienvenida, c.mensajeNoDisponible, c.mensajeAusencia];
      case 'widget':
        return [c.color];
      case 'whatsapp':
        return [c.wa];
      case 'voz':
        return [c.voice];
      default:
        return [c.estadoActivacion];
    }
  }

  stepValid(id: StepId): boolean {
    this.v(); // recalcula con cada cambio
    return this.stepControls(id).every((ctrl) => ctrl.disabled || ctrl.valid);
  }

  canOpen(i: number): boolean {
    return i <= this.furthest();
  }

  next(): void {
    const id = this.step().id;
    if (!this.stepValid(id)) {
      this.attempted.update((s) => new Set(s).add(id));
      this.stepControls(id).forEach((ctrl) => ctrl.markAllAsTouched());
      setTimeout(() =>
        document.querySelector('.wz-body .is-invalid, .wz-body .wz-invalid')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      );
      return;
    }
    if (!this.isLast()) this.goTo(this.stepIndex() + 1);
  }

  prev(): void {
    if (this.stepIndex() > 0) this.goTo(this.stepIndex() - 1);
  }

  goTo(i: number): void {
    if (i < 0 || i >= this.steps().length) return;
    this.stepIndex.set(i);
    this.furthest.update((f) => Math.max(f, i));
    document.querySelector('.wz-main')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  goToStep(id: StepId): void {
    const i = this.steps().findIndex((s) => s.id === id);
    if (i >= 0) this.goTo(i);
  }

  /** Error visible de un control: tras tocarlo o tras intentar avanzar. */
  err(ctrl: AbstractControl): boolean {
    return ctrl.invalid && (ctrl.touched || this.attempted().has(this.step().id));
  }

  // ==================== Campos ====================
  toggleDato(dato: string): void {
    const ctrl = this.form.controls.datosCapturar;
    const list = ctrl.value;
    ctrl.setValue(list.includes(dato) ? list.filter((d) => d !== dato) : [...list, dato]);
  }

  addQuickReply(event?: Event): void {
    event?.preventDefault();
    const text = this.newQuickReply.value.trim();
    if (!text || this.quickReplies.length >= this.maxQuickReplies()) return;
    this.quickReplies.push(new FormControl(text, { nonNullable: true }));
    this.newQuickReply.reset();
  }

  removeQuickReply(i: number): void {
    this.quickReplies.removeAt(i);
  }

  generateMessages(): void {
    const nombre = this.form.controls.nombre.value || 'tu asistente virtual';
    const empresa = this.form.controls.nombreEmpresa.value || 'nuestro equipo';
    const ch = this.channel();
    const patch =
      ch === 'voice'
        ? {
            mensajeBienvenida: `Hola, gracias por llamar a ${empresa}. Te atiende ${nombre}, ¿en qué puedo ayudarte?`,
            mensajeNoDisponible: `Gracias por llamar a ${empresa}. En este momento estamos fuera de horario; vuelve a llamarnos en nuestro horario de atención.`,
            mensajeAusencia: '¿Sigues ahí? Si necesitas algo más, dímelo; si no, puedes colgar cuando quieras.',
          }
        : {
            mensajeBienvenida: `¡Hola! Soy ${nombre}, el asistente de ${empresa}. ¿En qué puedo ayudarte hoy?`,
            mensajeNoDisponible: `¡Gracias por escribirnos! Ahora estamos fuera de horario, pero te responderemos apenas volvamos.`,
            mensajeAusencia: '¿Sigues ahí? Si necesitas algo más, escríbeme y con gusto te ayudo.',
          };
    this.form.patchValue(patch);
    this.toastr.info('Puedes editarlos como quieras.', 'Mensajes de ejemplo listos');
  }

  // ---- Avatar ----
  onAvatarInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type)) {
      this.avatarError.set('Usa una imagen JPG, PNG o GIF.');
      return;
    }
    if (file.size > MAX_AVATAR) {
      this.avatarError.set('La imagen pesa más de 2 MB.');
      return;
    }
    this.revokeAvatar();
    this.avatarError.set(null);
    this.avatarFile.set(file);
    this.avatarPreview.set(URL.createObjectURL(file));
  }

  removeAvatar(): void {
    this.revokeAvatar();
    this.avatarFile.set(null);
    this.avatarPreview.set(null);
  }

  private revokeAvatar(): void {
    const url = this.avatarPreview();
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  }

  // ==================== Textos de apoyo ====================
  label(list: { value: string; label: string }[], value: string | null | undefined): string {
    return list.find((o) => o.value === value)?.label ?? (value || '—');
  }

  // ==================== Guardar ====================
  submit(): void {
    const invalid = this.steps().find((s) => !this.stepValid(s.id));
    if (invalid) {
      this.attempted.update((s) => new Set(s).add(invalid.id));
      this.stepControls(invalid.id).forEach((c) => c.markAllAsTouched());
      this.goToStep(invalid.id);
      this.toastr.warning(`Revisa el paso "${invalid.title}".`, 'Falta información');
      return;
    }

    this.saving.set(true);
    this.submitError.set(null);
    const fd = this.buildFormData();
    const req = this.admin
      ? this.clients.updateAdminAgent(this.publicKey!, fd)
      : this.isEdit
        ? this.chatbotService.updateChatbot(this.publicKey!, fd)
        : this.chatbotService.saveChatbot(fd);

    req.subscribe({
      next: (res) => {
        this.saving.set(false);
        const owner = this.owner();
        if (this.admin && owner && res?.data) this.clients.patchCachedChatbot(owner.id, res.data);
        this.saved.set(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      error: (err) => {
        this.saving.set(false);
        const msg = firstError(err) ?? 'No pudimos guardar tu agente. Intenta de nuevo.';
        this.submitError.set(msg);
        this.toastr.error(msg, 'Error');
      },
    });
  }

  private buildFormData(): FormData {
    const v = this.form.getRawValue();
    const ch = this.channel();
    const fd = new FormData();
    const put = (k: string, val: unknown) => fd.append(k, val == null ? '' : String(val));

    if (!this.isEdit && this.slug) put('service_slug', this.slug);
    put('nombre', v.nombre.trim());
    put('categoria', v.categoria);
    put('idioma', v.idioma);
    if (this.avatarFile()) fd.append('avatar', this.avatarFile()!);

    put('nombreEmpresa', v.nombreEmpresa.trim());
    put('sitioWeb', v.sitioWeb.trim());
    put('descripcionEmpresa', v.descripcionEmpresa.trim());
    put('horarioAtencion', v.horarioAtencion.trim());
    put('informacionAdicional', v.informacionAdicional.trim());

    put('estilo', v.estilo);
    put('nivelTecnico', v.nivelTecnico);
    put('usoEmojis', ch === 'voice' ? 'No' : v.usoEmojis);

    put('objetivoPrincipal', v.objetivoPrincipal);
    put('preguntasFrecuentes', v.preguntasFrecuentes.trim());
    put('temasExcluidos', v.temasExcluidos.trim());
    v.datosCapturar.forEach((d, i) => put(`datosCapturar[${i}]`, d));

    put('mensajeBienvenida', v.mensajeBienvenida.trim());
    put('mensajeNoDisponible', v.mensajeNoDisponible.trim());
    put('mensajeAusencia', v.mensajeAusencia.trim());
    const replies = ch === 'voice' ? [] : v.respuestasRapidas.map((r) => r.trim()).filter(Boolean);
    put('respuestasRapidas', JSON.stringify(replies));

    // El backend exige color en todos los canales; en WhatsApp y voz es el de marca.
    put('color', v.color || DEFAULT_COLOR);
    put('posicion', v.posicion);
    put('tamanoWidget', v.tamanoWidget);
    put('mostrarAvatar', v.mostrarAvatar ? 1 : 0);
    put('sonidoNotificacion', v.sonidoNotificacion ? 1 : 0);

    if (ch === 'whatsapp') {
      const wa = v.wa;
      put('channel_config', JSON.stringify({
        telefono: wa.telefono.trim(),
        nombreVisible: wa.nombreVisible.trim() || null,
        respuestaFueraHorario: wa.respuestaFueraHorario,
        derivarHumano: wa.derivarHumano,
        telefonoDerivacion: wa.derivarHumano ? wa.telefonoDerivacion.trim() || null : null,
      }));
    } else if (ch === 'voice') {
      const vo = v.voice;
      put('channel_config', JSON.stringify({
        voz: vo.voz,
        velocidad: Number(vo.velocidad),
        transferirA: vo.transferirA.trim() || null,
        grabarLlamadas: vo.grabarLlamadas,
      }));
    }

    put('estadoActivacion', v.estadoActivacion);
    return fd;
  }

  goToMyAgents(): void {
    this.router.navigate(this.backLink());
  }

  /** A dónde vuelve: la ficha del cliente (admin) o "Mis agentes". */
  backLink(): any[] {
    const owner = this.owner();
    if (this.admin) return owner ? ['/clients/view-single-client', owner.id] : ['/clients/view-clients'];
    return ['/agents/my-agents'];
  }
}

function urlValidator(): ValidatorFn {
  return (control) => {
    const value = (control.value ?? '').trim();
    if (!value) return null;
    return /^https?:\/\/(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/.*)?$/i.test(value)
      ? null
      : { url: true };
  };
}

function firstError(err: any): string | null {
  const errors = err?.error?.errors;
  if (errors) {
    const first = Object.values(errors)[0];
    if (Array.isArray(first) && first.length) return String(first[0]);
  }
  return err?.error?.message ?? null;
}
