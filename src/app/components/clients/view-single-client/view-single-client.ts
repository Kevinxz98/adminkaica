import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, firstValueFrom, takeUntil } from 'rxjs';
import { Chatbot, ClientsService, User, UserDetails } from '../../../shared/services/clients-service.service';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import Swal from 'sweetalert2';
import { resendError } from '../../../shared/resend-error';
import { Auth } from '../../../shared/services/auth.service';
import { NotifyTarget } from '../../../shared/components/notify-dialog/notify-dialog';
import { ClientNotifications } from '../client-notifications/client-notifications';

@Component({
  selector: 'app-view-single-client',
  imports: [CommonModule, RouterLink, ClientNotifications],
  templateUrl: './view-single-client.html',
  styleUrl: './view-single-client.scss',
})
export class ViewSingleClient implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  user: UserDetails | null = null;
  userId!: number;

  isLoading = false;
  error: string | null = null;
  showAsCards = false;
  /** Clave del agente cuyo estado se está guardando. */
  busyAgent: string | null = null;
  sendingReset = false;
  impersonating = false;
  sendingVerification = false;
  

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private clientsService: ClientsService,
    private cdr: ChangeDetectorRef,
    private toastr: ToastrService,
    private auth: Auth
  ) {}

   ngOnInit(): void {
    this.route.params.pipe(
      takeUntil(this.destroy$)
    ).subscribe(params => {
      this.userId = +params['id'];
      this.loadUser();
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadUser(): void {
    this.isLoading = true;
    this.error = null;

    // Primero intenta obtener de memoria (instantáneo)
    const cachedUser = this.clientsService.getUserById(this.userId);
    
    if (cachedUser) {
      this.user = cachedUser;
      this.isLoading = false;
      // Sin esto, al pasar de un cliente a otro se seguía viendo el anterior.
      this.cdr.markForCheck();
    } else {
      // Si no está en memoria, carga del backend
      this.clientsService.getUserDetails(this.userId)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (user) => {
            this.user = user;
            this.isLoading = false;
            this.cdr.detectChanges();
          },
          error: (err) => {
            this.error = err.message || 'No se pudo cargar la información del usuario';
            this.isLoading = false;
            this.cdr.detectChanges();
          }
        });
    }
  }

   goBack(): void {
    this.router.navigate(['/clients/view-clients']);
  }

  editUser(): void {
    this.router.navigate(['/clients/edit-client', this.userId]);
  }

   getAvatarUrl(user: User): string {
    if (user.profile?.profile_image) {
      const img = user.profile.profile_image;
      if (img.startsWith('http') || img.startsWith('./assets/')) {
        return img;
      }
      return `https://backend.kaica.co/storage/${img}`;
    }
    return './assets/images/media/icons/user-icon.png';
  }

  notifyTarget(user: UserDetails): NotifyTarget {
    return { id: user.id, name: user.name, email: user.email, acceptsEmail: user.profile?.email_notifications ?? true };
  }

  get isAdminAccount(): boolean {
    return !!this.user?.roles?.some((r) => r.name === 'admin');
  }

  /** Borra la cuenta y todos sus datos. No se puede deshacer: pide escribir el correo y el motivo. */
  deleteUser(): void {
    const user = this.user;
    if (!user || this.isAdminAccount) return;

    // Los datos del cliente se ponen como texto, nunca como HTML.
    const body = document.createElement('div');
    body.className = 'text-start fs-14';
    body.innerHTML = `
      <p class="mb-2">Se borrarán su cuenta, sus agentes, todas las conversaciones y sus archivos. Sus agentes dejarán de responder. <strong>No se puede deshacer.</strong></p>
      <p class="text-muted fs-13 mb-3">Guardaremos una constancia privada con sus datos de contacto, los agentes que tuvo y cuánto los usó, sin el contenido de las conversaciones.</p>
      <label class="form-label" for="del-reason">Motivo</label>
      <textarea id="del-reason" class="form-control mb-3" rows="2" maxlength="500" placeholder="Por ejemplo: el cliente pidió cerrar su cuenta"></textarea>
      <label class="form-label" for="del-email">Para confirmar, escribe <strong class="text-break" data-email></strong></label>
      <input id="del-email" type="text" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" />`;
    body.querySelector('[data-email]')!.textContent = user.email;
    const reason = body.querySelector<HTMLTextAreaElement>('#del-reason')!;
    const email = body.querySelector<HTMLInputElement>('#del-email')!;

    Swal.fire({
      title: 'Eliminar cliente',
      html: body,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Eliminar definitivamente',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
      reverseButtons: true,
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      allowEscapeKey: () => !Swal.isLoading(),
      didOpen: () => reason.focus(),
      preConfirm: async () => {
        if (reason.value.trim().length < 5) {
          Swal.showValidationMessage('Escribe el motivo (al menos 5 letras).');
          return false;
        }
        if (email.value.trim().toLowerCase() !== user.email.toLowerCase()) {
          Swal.showValidationMessage('El correo no coincide con el del cliente.');
          return false;
        }
        try {
          await firstValueFrom(this.clientsService.deleteClient(user.id, email.value.trim(), reason.value.trim()));
          return true;
        } catch (err) {
          Swal.showValidationMessage(this.deleteError(err));
          return false;
        }
      },
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      this.toastr.success('Eliminamos al cliente y guardamos la constancia.');
      this.router.navigate(['/clients/view-clients']);
    });
  }

  private deleteError(err: any): string {
    const first = Object.values(err?.error?.errors ?? {})[0] as string[] | undefined;
    if (first?.[0]) return first[0];
    switch (err?.status) {
      case 0:
        return 'Se perdió la conexión. Recarga la lista para ver si se eliminó antes de intentarlo de nuevo.';
      case 403:
        // Distingue el aviso del backend (tu cuenta, un administrador) de la falta de permiso.
        return /^No /.test(err?.error?.message ?? '') ? err.error.message : 'Tu cuenta no tiene permiso para eliminar clientes.';
      case 404:
        return 'Este cliente ya no existe. Recarga la lista.';
      default:
        return 'No pudimos eliminar al cliente. No se borró nada.';
    }
  }

  getRoleBadgeClass(roles: any[]): string {
    if (!roles || roles.length === 0) return 'bg-secondary-transparent';
    const roleNames = roles.map(r => r.name);
    if (roleNames.includes('admin')) return 'bg-danger-transparent';
    if (roleNames.includes('manager')) return 'bg-warning-transparent';
    if (roleNames.includes('editor')) return 'bg-info-transparent';
    return 'bg-primary-transparent';
  }

  getRoleDisplayName(roles: any[]): string {
    if (!roles || roles.length === 0) return 'Usuario';
    const roleNames = roles.map(r => r.name);
    if (roleNames.includes('admin')) return 'Administrador';
    if (roleNames.includes('manager')) return 'Manager';
    if (roleNames.includes('editor')) return 'Editor';
    return 'Usuario';
  }

  getPhoneNumber(user: User): string {
    return user.profile?.phone_number || 'No registrado';
  }

  formatDate(dateString: string): string {
    return new Date(dateString).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  // Métodos de acción (simulados)
  sendVerificationEmail(): void {
    const user = this.user;
    if (!user || user.email_verified_at || this.sendingVerification) return;
    this.sendingVerification = true;
    this.clientsService.sendVerification(user.id).subscribe({
      next: (res) => {
        this.sendingVerification = false;
        this.toastr.success(`Enviamos el enlace de confirmación a ${res.email}.`);
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.sendingVerification = false;
        if (err?.status === 409) {
          user.email_verified_at = err.error?.email_verified_at ?? new Date().toISOString();
          this.toastr.info('El cliente ya había confirmado su correo.');
        } else {
          this.toastr.error(this.mailError(err));
        }
        this.cdr.markForCheck();
      },
    });
  }

  resetPassword(): void {
    const user = this.user;
    if (!user || this.sendingReset) return;

    Swal.fire({
      title: '¿Enviar enlace para cambiar la contraseña?',
      // `text` no interpreta HTML: el nombre y el correo los escribe el cliente.
      text: `${user.name} recibirá en ${user.email} un enlace que vence en 60 minutos. Su contraseña actual sigue funcionando hasta que cree una nueva.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, enviar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      this.sendingReset = true;
      this.cdr.markForCheck();
      this.clientsService.sendPasswordReset(user.id).subscribe({
        next: (res) => {
          this.sendingReset = false;
          this.toastr.success(`Enviamos el enlace a ${res.email}.`);
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.sendingReset = false;
          this.toastr.error(this.mailError(err));
          this.cdr.markForCheck();
        },
      });
    });
  }

  private mailError(err: any): string {
    if (err?.status === 403) return 'Tu cuenta no tiene permiso para hacer esto.';
    if (err?.status === 404) return 'Este cliente ya no existe.';
    return resendError(err);
  }

  /** Entra al panel con la cuenta del cliente durante 60 minutos. Pide el motivo y queda registrado. */
  impersonateUser(): void {
    const user = this.user;
    if (!user || this.isAdminAccount || this.impersonating) return;

    Swal.fire({
      title: `¿Ver el panel como ${user.name}?`,
      text: 'Entrarás a su cuenta durante 60 minutos y todo lo que hagas lo hará su cuenta. No podrás cambiar su contraseña. El motivo queda registrado.',
      icon: 'warning',
      input: 'textarea',
      inputLabel: 'Motivo',
      inputPlaceholder: 'Por ejemplo: revisar por qué su agente no responde',
      inputAttributes: { maxlength: '500' },
      showCancelButton: true,
      confirmButtonText: 'Entrar a su cuenta',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      inputValidator: (value) => (value.trim().length < 5 ? 'Escribe el motivo (al menos 5 letras).' : null),
      preConfirm: async (reason: string) => {
        try {
          return await firstValueFrom(this.clientsService.impersonate(user.id, reason.trim()));
        } catch (err: any) {
          const first = Object.values(err?.error?.errors ?? {})[0] as string[] | undefined;
          Swal.showValidationMessage(
            first?.[0] ??
              (err?.status === 403
                ? /^No /.test(err?.error?.message ?? '') ? err.error.message : 'Solo un administrador puede suplantar clientes.'
                : err?.status === 404
                  ? 'Este cliente ya no existe.'
                  : 'No pudimos entrar a su cuenta. Inténtalo de nuevo.')
          );
          return false;
        }
      },
    }).then(({ isConfirmed, value }) => {
      if (!isConfirmed || !value?.token) return;
      this.impersonating = true;
      this.cdr.markForCheck();
      this.auth.startImpersonation(value.token, `/clients/view-single-client/${user.id}`);
    });
  }

   toggleChatbotView(): void {
    this.showAsCards = !this.showAsCards;
  }

  getChatbotAvatar(chatbot: any): string {
    if (chatbot.avatar) {
      if (chatbot.avatar.startsWith('http') || chatbot.avatar.startsWith('/')) {
        return chatbot.avatar;
      }
      return `https://backend.kaica.co/storage/${chatbot.avatar}`;
    }
    return './assets/images/faces/1.jpg';
  }

  getContrastColor(hexColor: string): string {
    // Convierte hex a RGB
    const r = parseInt(hexColor.substr(1, 2), 16);
    const g = parseInt(hexColor.substr(3, 2), 16);
    const b = parseInt(hexColor.substr(5, 2), 16);
    
    // Calcula luminosidad
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    
    // Retorna blanco o negro según contraste
    return luminance > 0.5 ? '#000000' : '#FFFFFF';
  }
  getChatbotStatusClass(chatbot: Chatbot): string {
    if (chatbot.eliminado) return 'badge bg-secondary-transparent';
    switch (chatbot.Status) {
      case 'Activo':
        return 'badge bg-success-transparent';
      case 'Borrador':
        return 'badge bg-warning-transparent';
      default:
        return 'badge bg-danger-transparent';
    }
  }

  /** Mismos nombres que ve el cliente en "Mis agentes". */
  getChatbotStatusText(chatbot: Chatbot): string {
    if (chatbot.eliminado) return 'Eliminado';
    return chatbot.Status === 'Activo' || chatbot.Status === 'Borrador' ? chatbot.Status : 'Inactivo';
  }

  get activeAgents(): number {
    return (this.user?.chatbots ?? []).filter((c) => c.Status === 'Activo' && !c.eliminado).length;
  }

  toggleChatbotStatus(chatbot: Chatbot): void {
    if (this.busyAgent || chatbot.eliminado) return;
    const activate = chatbot.Status !== 'Activo';
    const owner = this.user?.name ?? 'el cliente';

    Swal.fire({
      title: activate ? `¿Activar a ${chatbot.nombre}?` : `¿Desactivar a ${chatbot.nombre}?`,
      text: activate
        ? `El agente de ${owner} volverá a responder.`
        : `El agente de ${owner} dejará de responder hasta que se vuelva a activar. No se borra nada.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: activate ? 'Sí, activar' : 'Sí, desactivar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: activate ? '#16a34a' : '#f59e0b',
      reverseButtons: true,
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      const status = activate ? 'Activo' : 'Inactivo';
      this.busyAgent = chatbot.public_key;
      this.cdr.markForCheck();
      this.clientsService.setAdminAgentStatus(chatbot.public_key, status).subscribe({
        next: () => {
          chatbot.Status = status;
          this.busyAgent = null;
          this.toastr.success(activate ? `Activamos a ${chatbot.nombre}.` : `Desactivamos a ${chatbot.nombre}.`);
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.busyAgent = null;
          this.toastr.error(this.statusError(err));
          this.cdr.markForCheck();
        },
      });
    });
  }

  private statusError(err: any): string {
    switch (err?.status) {
      case 0:
        return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
      case 403:
        return 'Tu cuenta no tiene permiso para cambiar el estado de este agente.';
      case 404:
        return 'No encontramos este agente. Puede que el cliente lo haya eliminado.';
      default:
        return 'No pudimos cambiar el estado. Inténtalo de nuevo.';
    }
  }

  /** Elimina el agente con el motivo, que queda en logs-admin. Sus conversaciones no se borran. */
  deleteChatbot(chatbot: Chatbot): void {
    if (this.busyAgent || chatbot.eliminado) return;
    const owner = this.user?.name ?? 'el cliente';

    Swal.fire({
      title: `¿Eliminar a ${chatbot.nombre}?`,
      text: `El agente de ${owner} dejará de responder en su web y desaparecerá de "Mis agentes". Sus conversaciones y estadísticas se guardan, y puedes restaurarlo desde aquí.`,
      icon: 'warning',
      input: 'textarea',
      inputLabel: 'Motivo',
      inputPlaceholder: 'Por ejemplo: el cliente lo pidió por correo',
      inputAttributes: { maxlength: '500' },
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
      reverseButtons: true,
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      inputValidator: (value) => (value.trim().length < 5 ? 'Escribe el motivo (al menos 5 letras).' : null),
      preConfirm: async (reason: string) => {
        try {
          return await firstValueFrom(this.clientsService.deleteAdminAgent(chatbot.public_key, reason.trim()));
        } catch (err: any) {
          const first = Object.values(err?.error?.errors ?? {})[0] as string[] | undefined;
          Swal.showValidationMessage(first?.[0] ?? this.agentError(err, 'No pudimos eliminar el agente. Inténtalo de nuevo.'));
          return false;
        }
      },
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      chatbot.eliminado = true;
      this.toastr.success(`Eliminamos a ${chatbot.nombre}. Puedes restaurarlo cuando quieras.`);
      this.cdr.markForCheck();
    });
  }

  /** Devuelve un agente eliminado a "Mis agentes" del cliente, con el estado que tenía. */
  restoreChatbot(chatbot: Chatbot): void {
    if (this.busyAgent || !chatbot.eliminado) return;

    Swal.fire({
      title: `¿Restaurar a ${chatbot.nombre}?`,
      text: chatbot.Status === 'Activo'
        ? 'Volverá a "Mis agentes" del cliente y a responder en su web.'
        : 'Volverá a "Mis agentes" del cliente, inactivo como estaba.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, restaurar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#16a34a',
      reverseButtons: true,
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      this.busyAgent = chatbot.public_key;
      this.cdr.markForCheck();
      this.clientsService.restoreAdminAgent(chatbot.public_key).subscribe({
        next: (res) => {
          chatbot.eliminado = false;
          if (res?.Status) chatbot.Status = res.Status;
          this.busyAgent = null;
          this.toastr.success(`Restauramos a ${chatbot.nombre}.`);
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.busyAgent = null;
          this.toastr.error(this.agentError(err, 'No pudimos restaurar el agente. Inténtalo de nuevo.'));
          this.cdr.markForCheck();
        },
      });
    });
  }

  private agentError(err: any, fallback: string): string {
    switch (err?.status) {
      case 0:
        return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
      case 403:
        return 'Tu cuenta no tiene permiso para hacer esto.';
      case 404:
        return err?.error?.message === 'Agente no encontrado'
          ? 'Este agente ya no existe o ya estaba eliminado. Recarga la página.'
          : err?.error?.message ?? 'No encontramos este agente.';
      default:
        return fallback;
    }
  }
}