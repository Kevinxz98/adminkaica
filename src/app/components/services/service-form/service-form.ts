import {
  Component,
  DestroyRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { DecimalPipe } from '@angular/common';
import { QuillModule } from 'ngx-quill';
import { AgentChannel, Service } from '../../../shared/services/servicios.service';

/** Lo que el formulario entrega al guardar. */
export interface ServiceFormValue {
  name: string;
  lead: string;
  description: string;
  price_monthly: number;
  features: string[];
  status: 'active' | 'inactive';
  channel: AgentChannel;
  image: File | null;
}

/** Arma el FormData que espera el backend (ServiceController). */
export function serviceFormData(
  v: ServiceFormValue,
  opts: { description?: string; includeStatus?: boolean } = {}
): FormData {
  const fd = new FormData();
  fd.append('name', v.name);
  fd.append('lead', v.lead);
  fd.append('description', opts.description ?? v.description);
  fd.append('price_monthly', String(v.price_monthly));
  fd.append('channel', v.channel);
  v.features.forEach((f, i) => fd.append(`features[${i}]`, f));
  if (opts.includeStatus) fd.append('status', v.status);
  if (v.image) fd.append('image', v.image);
  return fd;
}

/** Primer mensaje de validación de Laravel, si lo hay. */
export function firstError(err: any): string | null {
  const errors = err?.error?.errors;
  if (errors) {
    const first = Object.values(errors)[0];
    if (Array.isArray(first) && first.length) return String(first[0]);
  }
  return err?.error?.message ?? null;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // igual que el backend (max:2048)
const IMAGE_TYPES = ['image/jpeg', 'image/png'];
export const LEAD_RECOMMENDED = 160;

/** Canales disponibles, con el texto que ve el administrador. */
export const CHANNEL_OPTIONS: { value: AgentChannel; label: string; icon: string; hint: string }[] = [
  { value: 'web', label: 'Chat web', icon: 'ri-chat-smile-3-line', hint: 'Widget que el cliente pega en su página.' },
  { value: 'whatsapp', label: 'WhatsApp', icon: 'ri-whatsapp-line', hint: 'Responde en el número de WhatsApp del negocio.' },
  { value: 'voice', label: 'Voz', icon: 'ri-phone-line', hint: 'Atiende llamadas telefónicas con voz.' },
];

@Component({
  selector: 'app-service-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DragDropModule, QuillModule, DecimalPipe],
  templateUrl: './service-form.html',
  styleUrl: './service-form.scss',
  encapsulation: ViewEncapsulation.None,
})
export class ServiceForm {
  private fb = inject(FormBuilder);

  /** create: botón "Crear servicio"; edit: muestra estado e imagen actual. */
  mode = input<'create' | 'edit'>('create');
  initial = input<Service | null>(null);
  currentImageUrl = input<string | null>(null);
  saving = input(false);

  save = output<ServiceFormValue>();

  readonly leadRecommended = LEAD_RECOMMENDED;
  readonly channels = CHANNEL_OPTIONS;

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    lead: ['', [Validators.required, Validators.maxLength(2550)]],
    description: ['', Validators.required],
    price_monthly: this.fb.control<number | null>(null, [Validators.required, Validators.min(0)]),
    status: this.fb.nonNullable.control<'active' | 'inactive'>('active'),
    channel: this.fb.nonNullable.control<AgentChannel>('web'),
    features: this.fb.array<FormControl<string>>([]),
  });

  newFeature = new FormControl('', { nonNullable: true });

  submitted = signal(false);
  wordCount = signal(0);
  imageFile = signal<File | null>(null);
  imagePreview = signal<string | null>(null);
  imageError = signal<string | null>(null);
  dragging = signal(false);

  private value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  slug = computed(() => slugify(this.value().name ?? ''));
  leadLength = computed(() => (this.value().lead ?? '').length);
  yearly = computed(() => {
    const p = Number(this.value().price_monthly);
    return Number.isFinite(p) && p > 0 ? p * 11 : null;
  });
  previewImage = computed(() => this.imagePreview() ?? this.currentImageUrl());
  previewFeatures = computed(() =>
    (this.value().features ?? []).map((f) => (f ?? '').trim()).filter(Boolean)
  );

  quillModules = {
    toolbar: [
      [{ header: [2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ list: 'ordered' }, { list: 'bullet' }],
      ['blockquote', 'link', 'image'],
      [{ align: [] }],
      ['clean'],
    ],
  };

  constructor() {
    // Carga los datos del servicio cuando llegan (modo edición).
    effect(() => {
      const s = this.initial();
      if (!s) return;
      const features: string[] = Array.isArray(s.features)
        ? s.features
        : safeJsonArray(s.features as unknown as string);
      this.featuresArray.clear({ emitEvent: false });
      features.forEach((f) => this.featuresArray.push(this.featureControl(f), { emitEvent: false }));
      this.form.patchValue({
        name: s.name ?? '',
        lead: s.lead ?? '',
        description: s.description ?? '',
        price_monthly: s.price_monthly ?? null,
        status: s.status === 'inactive' ? 'inactive' : 'active',
        channel: s.channel ?? 'web',
      });
    });

    inject(DestroyRef).onDestroy(() => this.revokePreview());
  }

  get featuresArray(): FormArray<FormControl<string>> {
    return this.form.controls.features;
  }

  showError(name: 'name' | 'lead' | 'description' | 'price_monthly'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  /** Campos que faltan, para el resumen de la barra inferior. */
  missing = computed(() => {
    this.value();
    this.submitted();
    const labels: Record<string, string> = {
      name: 'nombre',
      lead: 'resumen',
      description: 'descripción',
      price_monthly: 'precio',
    };
    return Object.keys(labels)
      .filter((k) => this.form.get(k)?.invalid)
      .map((k) => labels[k]);
  });

  // ---- Características ----
  private featureControl(value = ''): FormControl<string> {
    return new FormControl(value, { nonNullable: true });
  }

  addFeature(event?: Event): void {
    event?.preventDefault();
    const text = this.newFeature.value.trim();
    if (!text) return;
    this.featuresArray.push(this.featureControl(text));
    this.newFeature.reset();
  }

  removeFeature(i: number): void {
    this.featuresArray.removeAt(i);
  }

  dropFeature(e: CdkDragDrop<unknown>): void {
    if (e.previousIndex === e.currentIndex) return;
    const ctrl = this.featuresArray.at(e.previousIndex);
    this.featuresArray.removeAt(e.previousIndex, { emitEvent: false });
    this.featuresArray.insert(e.currentIndex, ctrl);
  }

  // ---- Descripción ----
  onContentChanged(e: { text?: string }): void {
    const words = (e.text ?? '').trim().split(/\s+/).filter(Boolean);
    this.wordCount.set(words.length);
  }

  // ---- Imagen ----
  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setImage(input.files?.[0] ?? null);
    input.value = '';
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(true);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    this.setImage(e.dataTransfer?.files?.[0] ?? null);
  }

  removeImage(): void {
    this.revokePreview();
    this.imageFile.set(null);
    this.imagePreview.set(null);
    this.imageError.set(null);
  }

  private setImage(file: File | null): void {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      this.imageError.set('Usa una imagen JPG o PNG.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      this.imageError.set('La imagen pesa más de 2 MB.');
      return;
    }
    this.revokePreview();
    this.imageError.set(null);
    this.imageFile.set(file);
    this.imagePreview.set(URL.createObjectURL(file));
  }

  private revokePreview(): void {
    const url = this.imagePreview();
    if (url) URL.revokeObjectURL(url);
  }

  // ---- Guardar ----
  submit(): void {
    this.submitted.set(true);
    // Si dejó escrita una característica sin pulsar "Agregar", la incluimos.
    this.addFeature();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      document.querySelector('.svc-form .is-invalid, .svc-form .svc-editor.invalid')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const v = this.form.getRawValue();
    this.save.emit({
      name: v.name.trim(),
      lead: v.lead.trim(),
      description: v.description,
      price_monthly: Number(v.price_monthly),
      features: v.features.map((f) => f.trim()).filter(Boolean),
      status: v.status,
      channel: v.channel,
      image: this.imageFile(),
    });
  }
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function safeJsonArray(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
