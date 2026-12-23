import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Auth } from '../../shared/services/auth.service';
import { SocialAuth } from '../../shared/services/social-auth.service';

type State = 'loading' | 'cleared' | 'cancelled' | 'email' | 'error';

/** Página a la que vuelven Google y GitHub después de que la persona acepta. */
@Component({
  selector: 'app-social-callback',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './social-callback.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SocialCallback implements OnDestroy {
  private auth = inject(Auth);
  private router = inject(Router);
  private provider = inject(ActivatedRoute).snapshot.paramMap.get('provider');

  readonly name = this.provider === 'github' ? 'GitHub' : 'Google';
  state = signal<State>('loading');
  message = signal('Inténtalo de nuevo desde el inicio de sesión.');

  constructor() {
    document.body.classList.add('authentication-background');
    const result = inject(SocialAuth).finish(this.provider);

    if (result.kind !== 'ok') {
      this.state.set(result.kind === 'cancelled' ? 'cancelled' : 'error');
      return;
    }

    this.auth.socialLogin(result.provider, result.code, result.verifier).subscribe({
      next: (res) => {
        if (res.password_cleared) this.state.set('cleared');
        else this.router.navigate(['/dashboards'], { replaceUrl: true });
      },
      error: (err) => {
        if (err?.status === 409) {
          this.state.set('email');
          return;
        }
        if (err?.status === 0) this.message.set('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
        else if (err?.status === 429) this.message.set('Hiciste muchos intentos seguidos. Espera un minuto.');
        this.state.set('error');
      },
    });
  }

  ngOnDestroy(): void {
    document.body.classList.remove('authentication-background');
  }
}
