import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ShepherdService } from 'angular-shepherd';
import { addSteps, defaultStepOptions } from './tour.data';
import { ClientsService } from '../../../shared/services/clients-service.service';
import { mountTestWidget, restoreSupportWidget } from '../../../shared/kaica-widget';

/** Datos del agente que solo se piden cuando lo prueba un administrador. */
interface AdminAgentInfo {
  nombre: string;
  estadoActivacion: string | null;
  owner: { id: number; name: string; email: string } | null;
}

const TOUR_KEY = 'kaica_test_tour_done';

@Component({
  selector: 'app-test-agent',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './test-agent.html',
  styleUrl: './test-agent.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestAgent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private shepherd = inject(ShepherdService);
  private clients = inject(ClientsService);

  /** Abierto desde clients/agents/test: un administrador prueba el agente de un cliente. */
  readonly admin = !!this.route.snapshot.data['admin'];
  agent = signal<AdminAgentInfo | null>(null);
  errorText = signal('');

  publicKey = '';
  status = signal<'loading' | 'ready' | 'error'>('loading');
  private destroyed = false;
  private tourTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    this.publicKey = this.route.snapshot.paramMap.get('public_key') ?? '';
    this.load();
  }

  load(): void {
    if (!this.publicKey) {
      this.status.set('error');
      return;
    }
    this.status.set('loading');
    this.errorText.set('');
    if (this.admin) this.loadAsAdmin();
    else this.mount();
  }

  /** Comprueba permisos y trae el dueño y el estado antes de mostrar el chat. */
  private loadAsAdmin(): void {
    this.clients.getAdminAgent(this.publicKey).subscribe({
      next: (agent) => {
        if (this.destroyed) return;
        this.agent.set(agent);
        this.mount();
      },
      error: (err) => {
        if (this.destroyed) return;
        if (err?.status === 404) this.errorText.set('No encontramos este agente. Puede que el cliente lo haya eliminado.');
        if (err?.status === 403) this.errorText.set('Tu cuenta no tiene permiso para probar los agentes de los clientes.');
        this.status.set('error');
      },
    });
  }

  /** A dónde vuelve: la ficha del cliente (admin) o "Mis agentes". */
  backLink(): any[] {
    if (!this.admin) return ['/agents/my-agents'];
    const owner = this.agent()?.owner;
    return owner ? ['/clients/view-single-client', owner.id] : ['/clients/view-clients'];
  }

  private mount(): void {
    mountTestWidget(this.publicKey).then(
      () => {
        if (this.destroyed) return;
        this.status.set('ready');
        this.maybeStartTour();
      },
      () => {
        if (!this.destroyed) this.status.set('error');
      }
    );
  }

  /** Abre el chat del agente, como si se tocara el botón flotante. */
  openChat(): void {
    document.getElementById('chat-toggle')?.click();
  }

  /** El tour se muestra solo la primera vez, y cuando el botón ya es el del agente. */
  private maybeStartTour(): void {
    if (this.admin || localStorage.getItem(TOUR_KEY)) return; // el tour le habla al cliente
    this.tourTimer = setTimeout(() => {
      if (this.destroyed || !document.getElementById('chat-toggle')) return;
      localStorage.setItem(TOUR_KEY, '1');
      this.shepherd.defaultStepOptions = defaultStepOptions;
      this.shepherd.modal = true;
      this.shepherd.confirmCancel = false;
      this.shepherd.addSteps(addSteps);
      this.shepherd.start();
    }, 600);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.tourTimer);
    if (this.shepherd.isActive) this.shepherd.cancel();
    restoreSupportWidget();
  }
}
