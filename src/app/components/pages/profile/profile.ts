import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { SharedModule } from '../../../shared/shared.module';
import { UserService } from '../../../shared/services/user-service.service';
import { ChatbotService } from '../../../shared/services/chatbot-service.service';
import { BACKEND_URL } from '../../../shared/api-url';

type NotifKey = 'in_app_notifications' | 'email_notifications' | 'push_notifications' | 'sms_notifications';

interface ProfileView {
  name: string;
  email: string;
  emailVerified: boolean;
  avatar: string | null;
  phone: string;
  age: number | null;
  bio: string;
  language: string;
  timezone: string;
  active: boolean;
  memberSince: Date | null;
  twoFactor: boolean;
  notifications: Record<NotifKey, boolean>;
}

const LANGUAGES: Record<string, string> = {
  es: 'Español',
  en: 'English',
  pt: 'Português',
  fr: 'Français',
};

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

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [SharedModule, RouterLink, ReactiveFormsModule],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile implements OnDestroy {
  private users = inject(UserService);
  private chatbots = inject(ChatbotService);
  private toastr = inject(ToastrService);

  readonly notificationItems = NOTIFICATIONS;

  profile = signal<ProfileView | null>(null);
  loading = signal(true);
  loadError = signal(false);
  savingNotif = signal<NotifKey | null>(null);

  agentsCount = signal<number | null>(null);
  activeAgents = signal(0);
  totalMessages = signal(0);

  /** Campos que cuentan para el perfil completo. */
  completion = computed(() => {
    const p = this.profile();
    if (!p) return { done: 0, total: 5, pct: 0, missing: [] as string[] };
    const fields: [string, boolean][] = [
      ['tu foto', !!p.avatar],
      ['tu teléfono', !!p.phone],
      ['una descripción', !!p.bio],
      ['tu edad', p.age !== null],
      ['tu zona horaria', !!p.timezone],
    ];
    const done = fields.filter(([, ok]) => ok).length;
    return {
      done,
      total: fields.length,
      pct: Math.round((done / fields.length) * 100),
      missing: fields.filter(([, ok]) => !ok).map(([l]) => l),
    };
  });

  activeChannels = computed(() => {
    const n = this.profile()?.notifications;
    return n ? Object.values(n).filter(Boolean).length : 0;
  });

  // ==================== Cambio de contraseña ====================
  passwordOpen = signal(false);
  passwordSaving = signal(false);
  showPasswords = signal(false);

  passwordForm = inject(FormBuilder).group(
    {
      current_password: ['', Validators.required],
      new_password: ['', [Validators.required, Validators.minLength(8)]],
      new_password_confirmation: ['', Validators.required],
    },
    { validators: matchPasswords }
  );

  constructor() {
    this.load();
    this.chatbots.loadMyAgents().subscribe({
      next: (rows) => {
        const list = Array.isArray(rows) ? rows : [];
        this.agentsCount.set(list.length);
        this.activeAgents.set(list.filter((r: any) => r?.estadoActivacion === 'Activo').length);
        this.totalMessages.set(list.reduce((t: number, r: any) => t + (Number(r?.total_messages) || 0), 0));
      },
      error: () => this.agentsCount.set(null),
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.users.getProfile().subscribe({
      next: (res: any) => {
        const user = res?.data?.user;
        if (!res?.success || !user) {
          this.loadError.set(true);
          this.loading.set(false);
          return;
        }
        this.profile.set(toView(user, res.data.profile ?? {}));
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  initial(name: string): string {
    return (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
  }

  languageLabel(code: string): string {
    return LANGUAGES[code?.toLowerCase()] ?? code;
  }

  memberSince(d: Date | null): string {
    if (!d) return '';
    return d.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  }

  fmt(n: number): string {
    return (Number(n) || 0).toLocaleString('es-CO');
  }

  onAvatarError(): void {
    this.profile.update((p) => (p ? { ...p, avatar: null } : p));
  }

  /** Guarda al instante; si falla, vuelve al valor anterior. */
  toggleNotification(key: NotifKey, input?: HTMLInputElement): void {
    const p = this.profile();
    if (!p || this.savingNotif()) return;
    const next = !p.notifications[key];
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
    this.profile.update((p) => (p ? { ...p, notifications: { ...p.notifications, [key]: value } } : p));
  }

  openPassword(): void {
    this.passwordForm.reset({ current_password: '', new_password: '', new_password_confirmation: '' });
    this.showPasswords.set(false);
    this.passwordOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  closePassword(): void {
    if (this.passwordSaving()) return;
    this.passwordOpen.set(false);
    document.body.style.overflow = '';
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.passwordOpen()) this.closePassword();
  }

  invalid(name: 'current_password' | 'new_password' | 'new_password_confirmation'): boolean {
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
        this.closePassword();
        this.toastr.success('Actualizamos tu contraseña.', 'Kaica', { timeOut: 3500 });
      },
      error: (err) => {
        this.passwordSaving.set(false);
        const errors = err?.error?.errors ?? {};
        if (errors.current_password) {
          this.passwordForm.get('current_password')?.setErrors({ wrong: true });
          this.toastr.error('La contraseña actual no es correcta.', 'Kaica', { timeOut: 4000 });
        } else if (err.status === 0) {
          this.toastr.error('No hay conexión. Revisa tu internet e inténtalo de nuevo.', 'Kaica', { timeOut: 4000 });
        } else {
          const first = Object.values(errors)[0] as string[] | undefined;
          this.toastr.error(first?.[0] || 'No pudimos cambiar tu contraseña. Intenta de nuevo.', 'Kaica', { timeOut: 4000 });
        }
      },
    });
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
  }
}

/** El backend puede mandar true/1/"1": todo lo demás cuenta como apagado. */
function flag(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

function toView(user: any, profile: any): ProfileView {
  const since = profile?.created_at ? new Date(profile.created_at) : null;
  const age = profile?.age != null && profile.age !== '' ? Number(profile.age) : null;
  return {
    name: user?.name ?? '',
    email: user?.email ?? '',
    emailVerified: !!user?.email_verified_at,
    avatar: profile?.profile_image ? `${BACKEND_URL}/storage/${profile.profile_image}` : null,
    phone: profile?.phone_number ?? '',
    age: age !== null && !isNaN(age) ? age : null,
    bio: profile?.bio ?? '',
    language: profile?.language ?? '',
    timezone: profile?.timezone ?? '',
    active: profile?.is_active == null ? true : flag(profile.is_active),
    memberSince: since && !isNaN(since.getTime()) ? since : null,
    twoFactor: flag(profile?.is_two_factor_enabled),
    notifications: {
      in_app_notifications: flag(profile?.in_app_notifications),
      email_notifications: flag(profile?.email_notifications),
      push_notifications: flag(profile?.push_notifications),
      sms_notifications: flag(profile?.sms_notifications),
    },
  };
}
