import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { map, startWith } from 'rxjs';
import { SharedModule } from '../../../shared/shared.module';
import { UserService } from '../../../shared/services/user-service.service';
import { UserStateService } from '../../../shared/services/user-state.service';
import { BACKEND_URL } from '../../../shared/api-url';

type NotifKey = 'in_app_notifications' | 'email_notifications' | 'push_notifications' | 'sms_notifications';

interface Option {
  value: string;
  label: string;
}

/** Lo mismo que acepta el backend (UserController@update). */
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGE_MAX = 2 * 1024 * 1024;

const LANGUAGES: Option[] = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Português' },
];

/** Valores viejos que guardaba la versión anterior de esta página. */
const LEGACY_LANGUAGES: Record<string, string> = {
  'español': 'es',
  'espanol': 'es',
  'us english': 'en',
  'english': 'en',
};

const TIMEZONES: { group: string; items: Option[] }[] = [
  {
    group: 'Latinoamérica',
    items: [
      { value: 'America/Bogota', label: 'Bogotá, Lima, Quito (GMT-5)' },
      { value: 'America/Mexico_City', label: 'Ciudad de México (GMT-6)' },
      { value: 'America/Guatemala', label: 'Centroamérica (GMT-6)' },
      { value: 'America/Panama', label: 'Panamá (GMT-5)' },
      { value: 'America/Caracas', label: 'Caracas (GMT-4)' },
      { value: 'America/Santo_Domingo', label: 'Santo Domingo, San Juan (GMT-4)' },
      { value: 'America/La_Paz', label: 'La Paz (GMT-4)' },
      { value: 'America/Santiago', label: 'Santiago de Chile (GMT-4/-3)' },
      { value: 'America/Asuncion', label: 'Asunción (GMT-4/-3)' },
      { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (GMT-3)' },
      { value: 'America/Montevideo', label: 'Montevideo (GMT-3)' },
      { value: 'America/Sao_Paulo', label: 'São Paulo, Brasilia (GMT-3)' },
    ],
  },
  {
    group: 'Norteamérica',
    items: [
      { value: 'America/New_York', label: 'Nueva York, Miami (GMT-5/-4)' },
      { value: 'America/Chicago', label: 'Chicago, Houston (GMT-6/-5)' },
      { value: 'America/Denver', label: 'Denver (GMT-7/-6)' },
      { value: 'America/Los_Angeles', label: 'Los Ángeles (GMT-8/-7)' },
    ],
  },
  {
    group: 'Europa y otros',
    items: [
      { value: 'Europe/Madrid', label: 'Madrid (GMT+1/+2)' },
      { value: 'Europe/London', label: 'Londres, Lisboa (GMT+0/+1)' },
      { value: 'UTC', label: 'UTC (hora universal)' },
    ],
  },
];

const NOTIFICATIONS: { key: NotifKey; label: string; hint: string; icon: string }[] = [
  { key: 'email_notifications', label: 'Correo electrónico', hint: 'Avisos importantes y resúmenes en tu correo.', icon: 'ri-mail-line' },
  { key: 'in_app_notifications', label: 'Dentro del panel', hint: 'Alertas en la campana de Kaica.', icon: 'ri-notification-3-line' },
  { key: 'push_notifications', label: 'Notificaciones push', hint: 'Avisos en tu navegador o celular.', icon: 'ri-smartphone-line' },
  { key: 'sms_notifications', label: 'Mensajes SMS', hint: 'Solo para avisos urgentes.', icon: 'ri-message-2-line' },
];

function matchPasswords(group: AbstractControl): ValidationErrors | null {
  const a = group.get('new_password')?.value;
  const b = group.get('new_password_confirmation')?.value;
  return a && b && a !== b ? { mismatch: true } : null;
}

/** El backend puede mandar true/1/"1": todo lo demás cuenta como apagado. */
function flag(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

@Component({
  selector: 'app-profile-settings',
  standalone: true,
  imports: [SharedModule, RouterLink, ReactiveFormsModule],
  templateUrl: './profile-settings.html',
  styleUrl: './profile-settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileSettings implements OnDestroy {
  private users = inject(UserService);
  private userState = inject(UserStateService);
  private toastr = inject(ToastrService);
  private fb = inject(FormBuilder);

  readonly languages = LANGUAGES;
  readonly timezoneGroups = TIMEZONES;
  readonly notificationItems = NOTIFICATIONS;
  readonly bioMax = 500;

  loading = signal(true);
  loadError = signal(false);
  email = signal('');
  emailVerified = signal(false);

  // ==================== Datos personales ====================
  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(255)]],
    phone_number: ['', [Validators.maxLength(20), Validators.pattern(/^[+\d\s()-]*$/)]],
    age: [null as number | null, [Validators.min(1), Validators.max(120)]],
    bio: ['', Validators.maxLength(500)],
    language: ['es'],
    timezone: [''],
  });

  saving = signal(false);
  private saved = signal('');
  private formValue = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue())
    ),
    { requireSync: true }
  );

  dirty = computed(() => !this.loading() && this.snapshot(this.formValue()) !== this.saved());
  bioLength = computed(() => (this.formValue().bio ?? '').length);

  /** Si la zona guardada no está en la lista, la mostramos igual para no perderla. */
  extraTimezone = signal<string | null>(null);
  /** Idioma viejo que no sabemos traducir: se muestra tal cual. */
  extraLanguage = signal<string | null>(null);

  // ==================== Foto ====================
  avatar = signal<string | null>(null);
  uploading = signal(false);
  removing = signal(false);
  confirmRemove = signal(false);
  dragging = signal(false);

  // ==================== Notificaciones ====================
  notifications = signal<Record<NotifKey, boolean>>({
    in_app_notifications: false,
    email_notifications: false,
    push_notifications: false,
    sms_notifications: false,
  });
  savingNotif = signal<NotifKey | null>(null);
  activeChannels = computed(() => Object.values(this.notifications()).filter(Boolean).length);

  // ==================== Contraseña ====================
  passwordSaving = signal(false);
  showPasswords = signal(false);
  passwordForm = this.fb.group(
    {
      current_password: ['', Validators.required],
      new_password: ['', [Validators.required, Validators.minLength(8)]],
      new_password_confirmation: ['', Validators.required],
    },
    { validators: matchPasswords }
  );

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.users.getProfile().subscribe({
      next: (res: any) => {
        const user = res?.data?.user;
        if (!res?.success || !user) {
          this.fail();
          return;
        }
        const p = res.data.profile ?? {};
        this.email.set(user.email ?? '');
        this.emailVerified.set(!!user.email_verified_at);
        this.avatar.set(p.profile_image ? `${BACKEND_URL}/storage/${p.profile_image}` : null);
        this.notifications.set({
          in_app_notifications: flag(p.in_app_notifications),
          email_notifications: flag(p.email_notifications),
          push_notifications: flag(p.push_notifications),
          sms_notifications: flag(p.sms_notifications),
        });

        const language = this.normalizeLanguage(p.language);
        const timezone = (p.timezone ?? '').trim();
        this.extraTimezone.set(timezone && !this.knownTimezone(timezone) ? timezone : null);

        const age = p.age != null && p.age !== '' ? Number(p.age) : null;
        this.form.reset({
          name: user.name ?? '',
          phone_number: p.phone_number ?? '',
          age: age !== null && !isNaN(age) ? age : null,
          bio: p.bio ?? '',
          language,
          timezone,
        });
        this.saved.set(this.snapshot(this.form.getRawValue()));
        this.loading.set(false);
      },
      error: () => this.fail(),
    });
  }

  private fail(): void {
    this.loadError.set(true);
    this.loading.set(false);
  }

  private normalizeLanguage(raw: unknown): string {
    const value = String(raw ?? '').trim();
    if (!value) return 'es';
    if (LANGUAGES.some((l) => l.value === value.toLowerCase())) return value.toLowerCase();
    const legacy = LEGACY_LANGUAGES[value.toLowerCase()];
    if (legacy) return legacy;
    this.extraLanguage.set(value);
    return value;
  }

  private knownTimezone(tz: string): boolean {
    return TIMEZONES.some((g) => g.items.some((i) => i.value === tz));
  }

  private snapshot(v: ReturnType<typeof this.form.getRawValue>): string {
    return JSON.stringify({
      name: (v.name ?? '').trim(),
      phone_number: (v.phone_number ?? '').trim(),
      age: v.age === null || (v.age as unknown) === '' ? null : Number(v.age),
      bio: (v.bio ?? '').trim(),
      language: v.language ?? '',
      timezone: v.timezone ?? '',
    });
  }

  /** Zona horaria del navegador. */
  deviceTimezone(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  }

  useDeviceTimezone(): void {
    const tz = this.deviceTimezone();
    if (!tz) return;
    if (!this.knownTimezone(tz)) this.extraTimezone.set(tz);
    this.form.patchValue({ timezone: tz });
    this.form.get('timezone')?.markAsDirty();
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.get(name);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  initial(): string {
    const name = this.formValue().name || this.email();
    return (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
  }

  discard(): void {
    const v = JSON.parse(this.saved());
    this.form.reset(v);
  }

  save(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toastr.warning('Revisa los campos marcados en rojo.', 'Kaica', { timeOut: 3500 });
      return;
    }
    const v = JSON.parse(this.snapshot(this.form.getRawValue()));
    const data = new FormData();
    // Un texto vacío llega como null al backend, así se pueden borrar los campos.
    data.append('name', v.name);
    data.append('phone_number', v.phone_number);
    data.append('age', v.age === null ? '' : String(v.age));
    data.append('bio', v.bio);
    data.append('language', v.language);
    data.append('timezone', v.timezone);

    this.saving.set(true);
    this.users.updateProfile(data).subscribe({
      next: (res: any) => {
        this.saving.set(false);
        this.form.reset(v);
        this.saved.set(this.snapshot(this.form.getRawValue()));
        if (res?.user?.profile) this.userState.updateUserProfile(res.user.profile);
        this.toastr.success('Guardamos tus cambios.', 'Kaica', { timeOut: 3000 });
      },
      error: (err) => {
        this.saving.set(false);
        this.toastr.error(this.errorMessage(err, 'No pudimos guardar tus cambios. Intenta de nuevo.'), 'Kaica', { timeOut: 4500 });
      },
    });
  }

  private errorMessage(err: any, fallback: string): string {
    if (err?.status === 0) return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
    const errors = err?.error?.errors;
    const first = errors ? (Object.values(errors)[0] as string[] | undefined) : undefined;
    return first?.[0] || fallback;
  }

  // ==================== Foto ====================
  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite volver a elegir el mismo archivo
    if (file) this.upload(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.uploading()) this.dragging.set(true);
  }

  onDragLeave(): void {
    this.dragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file && !this.uploading()) this.upload(file);
  }

  private upload(file: File): void {
    if (!IMAGE_TYPES.includes(file.type)) {
      this.toastr.warning('Usa una imagen JPG, PNG o WEBP.', 'Kaica', { timeOut: 3500 });
      return;
    }
    if (file.size > IMAGE_MAX) {
      this.toastr.warning('La imagen pesa más de 2 MB. Prueba con una más liviana.', 'Kaica', { timeOut: 3500 });
      return;
    }

    const previous = this.avatar();
    const preview = URL.createObjectURL(file);
    this.avatar.set(preview);
    this.confirmRemove.set(false);
    this.uploading.set(true);

    const data = new FormData();
    data.append('profile_image', file);
    this.users.updateProfile(data).subscribe({
      next: (res: any) => {
        this.uploading.set(false);
        URL.revokeObjectURL(preview);
        const path = res?.user?.profile?.profile_image;
        const url = path ? `${BACKEND_URL}/storage/${path}` : null;
        this.avatar.set(url);
        this.userState.updateProfileImage(url);
        if (res?.user?.profile) this.userState.updateUserProfile(res.user.profile);
        this.toastr.success('Actualizamos tu foto.', 'Kaica', { timeOut: 3000 });
      },
      error: (err) => {
        this.uploading.set(false);
        URL.revokeObjectURL(preview);
        this.avatar.set(previous);
        this.toastr.error(this.errorMessage(err, 'No pudimos subir tu foto. Intenta de nuevo.'), 'Kaica', { timeOut: 4500 });
      },
    });
  }

  removePhoto(): void {
    if (this.removing()) return;
    this.removing.set(true);
    this.users.deleteProfileImage().subscribe({
      next: () => this.photoRemoved(),
      error: (err) => {
        // 404: ya no había foto guardada, el resultado es el mismo.
        if (err?.status === 404) {
          this.photoRemoved();
          return;
        }
        this.removing.set(false);
        this.toastr.error(this.errorMessage(err, 'No pudimos quitar tu foto. Intenta de nuevo.'), 'Kaica', { timeOut: 4500 });
      },
    });
  }

  private photoRemoved(): void {
    this.removing.set(false);
    this.confirmRemove.set(false);
    this.avatar.set(null);
    this.userState.clearProfileImage();
    this.toastr.success('Quitamos tu foto.', 'Kaica', { timeOut: 3000 });
  }

  onAvatarError(): void {
    if (!this.uploading()) this.avatar.set(null);
  }

  // ==================== Notificaciones ====================
  /** Guarda al instante; si falla, vuelve al valor anterior. */
  toggleNotification(key: NotifKey, input?: HTMLInputElement): void {
    if (this.savingNotif()) return;
    const next = !this.notifications()[key];
    this.setNotif(key, next);
    this.savingNotif.set(key);

    const data = new FormData();
    data.append(key, next ? '1' : '0');
    this.users.updateNotification(data).subscribe({
      next: () => {
        this.savingNotif.set(null);
        const label = NOTIFICATIONS.find((n) => n.key === key)?.label ?? 'Notificación';
        this.toastr.success(`${label}: ${next ? 'activadas' : 'desactivadas'}.`, 'Kaica', { timeOut: 2500 });
      },
      error: () => {
        this.setNotif(key, !next);
        // El valor enlazado no cambió entre ciclos, así que devolvemos el interruptor a mano.
        if (input) input.checked = !next;
        this.savingNotif.set(null);
        this.toastr.error('No pudimos guardar el cambio. Intenta de nuevo.', 'Kaica', { timeOut: 4000 });
      },
    });
  }

  private setNotif(key: NotifKey, value: boolean): void {
    this.notifications.update((n) => ({ ...n, [key]: value }));
  }

  // ==================== Contraseña ====================
  passwordInvalid(name: 'current_password' | 'new_password' | 'new_password_confirmation'): boolean {
    const c = this.passwordForm.get(name);
    const mismatch = name === 'new_password_confirmation' && this.passwordForm.hasError('mismatch');
    return !!c && c.touched && (c.invalid || mismatch);
  }

  savePassword(): void {
    if (this.passwordSaving()) return;
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const v = this.passwordForm.getRawValue();
    const data = new FormData();
    data.append('current_password', v.current_password ?? '');
    data.append('password', v.new_password ?? '');
    data.append('password_confirmation', v.new_password_confirmation ?? '');

    this.passwordSaving.set(true);
    this.users.changePassword(data).subscribe({
      next: () => {
        this.passwordSaving.set(false);
        this.passwordForm.reset({ current_password: '', new_password: '', new_password_confirmation: '' });
        this.showPasswords.set(false);
        this.toastr.success('Actualizamos tu contraseña.', 'Kaica', { timeOut: 3500 });
      },
      error: (err) => {
        this.passwordSaving.set(false);
        if (err?.error?.errors?.current_password) {
          this.passwordForm.get('current_password')?.setErrors({ wrong: true });
          this.toastr.error('La contraseña actual no es correcta.', 'Kaica', { timeOut: 4000 });
        } else {
          this.toastr.error(this.errorMessage(err, 'No pudimos cambiar tu contraseña. Intenta de nuevo.'), 'Kaica', { timeOut: 4000 });
        }
      },
    });
  }

  // ==================== Salir sin guardar ====================
  /** Lo usa el guard de la ruta antes de navegar a otra página. */
  canLeave(): boolean {
    // Si la sesión se cerró (por inactividad o al salir), no preguntamos.
    if (!localStorage.getItem('auth_token')) return true;
    return !this.dirty() || window.confirm('Tienes cambios sin guardar. ¿Quieres salir y perderlos?');
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) event.preventDefault();
  }

  ngOnDestroy(): void {
    const a = this.avatar();
    if (a?.startsWith('blob:')) URL.revokeObjectURL(a);
  }
}
