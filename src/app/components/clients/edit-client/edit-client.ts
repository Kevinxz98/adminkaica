import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { map, startWith } from 'rxjs';
import Swal from 'sweetalert2';
import { SharedModule } from '../../../shared/shared.module';
import { ClientsService, UserDetails } from '../../../shared/services/clients-service.service';
import { LANGUAGES, LEGACY_LANGUAGES, TIMEZONES } from '../../../shared/profile-options';

type Values = Record<'name' | 'email' | 'phone_number' | 'age' | 'bio' | 'language' | 'timezone', string>;

/** Un administrador edita la cuenta de un cliente. Comparte estilos con "Editar perfil". */
@Component({
  selector: 'app-edit-client',
  standalone: true,
  imports: [SharedModule, RouterLink, ReactiveFormsModule],
  templateUrl: './edit-client.html',
  styleUrl: '../../pages/profile-settings/profile-settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditClient {
  private clients = inject(ClientsService);
  private toastr = inject(ToastrService);
  private router = inject(Router);
  private fb = inject(FormBuilder);

  readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));
  readonly backLink = ['/clients/view-single-client', this.id];
  readonly timezoneGroups = TIMEZONES;
  readonly bioMax = 500;

  client = signal<UserDetails | null>(null);
  loading = signal(true);
  loadError = signal<{ title: string; text: string; retry: boolean } | null>(null);
  saving = signal(false);
  /** Mensaje del backend para el correo (por ejemplo, si ya lo usa otra cuenta). */
  emailError = signal('');

  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(255)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone_number: ['', [Validators.maxLength(20), Validators.pattern(/^[+\d\s()-]*$/)]],
    age: [null as number | null, [Validators.min(1), Validators.max(120), Validators.pattern(/^\d+$/)]],
    bio: ['', Validators.maxLength(500)],
    language: ['es'],
    timezone: [''],
  });

  private saved = signal<Values | null>(null);
  private formValue = toSignal(this.form.valueChanges.pipe(startWith(null), map(() => this.values())), {
    requireSync: true,
  });

  /** Campos distintos a lo guardado: solo esos se envían. */
  changed = computed(() => {
    const saved = this.saved();
    const now = this.formValue();
    return saved ? (Object.keys(now) as (keyof Values)[]).filter((k) => now[k] !== saved[k]) : [];
  });
  dirty = computed(() => this.changed().length > 0);
  emailChanged = computed(() => this.changed().includes('email'));
  bioLength = computed(() => this.formValue().bio.length);

  /** Valores guardados que no están en las listas: se muestran para no perderlos. */
  languages = computed(() => {
    const v = this.saved()?.language;
    return v && !LANGUAGES.some((l) => l.value === v) ? [...LANGUAGES, { value: v, label: v }] : LANGUAGES;
  });
  extraTimezone = computed(() => {
    const v = this.saved()?.timezone;
    return v && !TIMEZONES.some((g) => g.items.some((i) => i.value === v)) ? v : null;
  });

  constructor() {
    this.form.controls.email.valueChanges.subscribe(() => this.emailError.set(''));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    // Siempre del backend: la lista en memoria puede estar desactualizada.
    this.clients.getUserDetails(this.id).subscribe({
      next: (user) => {
        this.client.set(user);
        this.fill(user);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(
          err?.status === 404
            ? { title: 'No encontramos este cliente', text: 'Puede que la cuenta ya no exista.', retry: false }
            : err?.status === 403
              ? { title: 'No tienes permiso', text: 'Tu cuenta no puede consultar los clientes.', retry: false }
              : { title: 'No pudimos cargar el cliente', text: 'Revisa tu conexión e inténtalo de nuevo.', retry: true }
        );
        this.loading.set(false);
      },
    });
  }

  private fill(user: UserDetails): void {
    const p = user.profile;
    const language = (p?.language ?? '').trim();
    this.form.reset({
      name: user.name ?? '',
      email: user.email ?? '',
      phone_number: p?.phone_number ?? '',
      age: p?.age ?? null,
      bio: p?.bio ?? '',
      language: LEGACY_LANGUAGES[language.toLowerCase()] ?? (language || 'es'),
      timezone: p?.timezone ?? '',
    });
    this.saved.set(this.values());
  }

  private values(): Values {
    const v = this.form.getRawValue();
    const text = (x: unknown) => String(x ?? '').trim();
    return {
      name: text(v.name),
      email: text(v.email),
      phone_number: text(v.phone_number),
      age: text(v.age),
      bio: text(v.bio),
      language: text(v.language),
      timezone: text(v.timezone),
    };
  }

  invalid(name: keyof Values): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  discard(): void {
    const user = this.client();
    if (user) this.fill(user);
  }

  save(): void {
    if (this.saving() || !this.dirty()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toastr.warning('Revisa los campos marcados en rojo.');
      return;
    }
    if (!this.emailChanged()) {
      this.send();
      return;
    }
    Swal.fire({
      title: '¿Cambiar el correo de acceso?',
      text: `${this.client()?.name} tendrá que iniciar sesión con ${this.values().email}. El correo anterior dejará de funcionar. Su contraseña no cambia.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, cambiar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then(({ isConfirmed }) => {
      if (isConfirmed) this.send();
    });
  }

  private send(): void {
    const values = this.values();
    const data = new FormData();
    // Un texto vacío llega como null al backend, así se pueden borrar los campos.
    this.changed().forEach((k) => data.append(k, values[k]));

    this.saving.set(true);
    this.clients.updateClient(this.id, data).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.client.set(res.data);
        this.fill(res.data);
        if (res.verification_sent === false) {
          this.toastr.warning('Guardamos los cambios, pero no pudimos enviar el correo de confirmación. Reenvíalo desde la ficha.');
        } else {
          this.toastr.success(
            res.verification_sent
              ? `Guardamos los cambios y enviamos el enlace de confirmación a ${res.data.email}.`
              : 'Guardamos los cambios del cliente.'
          );
        }
        this.router.navigate(this.backLink);
      },
      error: (err) => {
        this.saving.set(false);
        const errors = err?.error?.errors ?? {};
        if (errors.email?.[0]) this.emailError.set(errors.email[0]);
        this.toastr.error(this.errorMessage(err));
      },
    });
  }

  private errorMessage(err: any): string {
    const first = Object.values(err?.error?.errors ?? {})[0] as string[] | undefined;
    if (first?.[0]) return first[0];
    switch (err?.status) {
      case 0:
        return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
      case 403:
        return 'Tu cuenta no tiene permiso para editar este cliente.';
      case 404:
        return 'No encontramos este cliente. Puede que la cuenta ya no exista.';
      default:
        return 'No pudimos guardar los cambios. Inténtalo de nuevo.';
    }
  }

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
}
