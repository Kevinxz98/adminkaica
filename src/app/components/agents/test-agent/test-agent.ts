import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ShepherdService } from 'angular-shepherd';
import { addSteps, defaultStepOptions } from './tour.data';
import { mountTestWidget, restoreSupportWidget } from '../../../shared/kaica-widget';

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
    if (localStorage.getItem(TOUR_KEY)) return;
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
