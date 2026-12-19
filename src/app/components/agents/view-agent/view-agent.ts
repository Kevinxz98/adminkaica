import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { QuillModule } from 'ngx-quill';
import { AgentService } from '../../../shared/services/agent-service.service';
import { BACKEND_URL } from '../../../shared/api-url';

/** Servicio (tipo de agente) tal como lo devuelve /api/agents/{slug}. */
interface AgentDetail {
  id: number;
  name: string;
  slug: string;
  lead: string;
  description: string | null;
  features: string[];
  image: string | null;
  price_monthly: number | null;
  price_yearly: number | null;
  created_at?: string;
  updated_at?: string;
}

@Component({
  selector: 'app-view-agent',
  standalone: true,
  imports: [QuillModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './view-agent.html',
  styleUrl: './view-agent.scss',
})
export class ViewAgent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private agentService = inject(AgentService);

  agent = signal<AgentDetail | null>(null);
  loading = signal(true);
  notFound = signal(false);
  private allAgents = signal<AgentDetail[]>([]);

  /** Otros agentes activos, sin el que se está viendo. */
  moreAgents = computed(() => {
    const current = this.agent()?.slug;
    return this.allAgents().filter((a) => a.slug !== current).slice(0, 3);
  });

  hasDescription = computed(() => {
    const html = this.agent()?.description ?? '';
    return html.replace(/<[^>]*>/g, '').trim().length > 0 || /<img/i.test(html);
  });

  constructor() {
    // Escucha el slug: al pasar de un agente a otro no se recarga la página.
    this.route.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      const slug = params.get('slug');
      if (slug) this.load(slug);
    });

    this.agentService.getAgents().subscribe({
      next: (list) => this.allAgents.set((list ?? []).map(normalize)),
      error: () => this.allAgents.set([]),
    });
  }

  private load(slug: string): void {
    this.loading.set(true);
    this.notFound.set(false);
    this.agentService.getAgentBySlug(slug).subscribe({
      next: (res) => {
        this.agent.set(normalize(res));
        this.loading.set(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      error: () => {
        this.agent.set(null);
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  hire(slug: string): void {
    this.router.navigate(['/agents/', slug, 'wizard']);
  }
}

function normalize(raw: any): AgentDetail {
  let features: string[] = [];
  if (Array.isArray(raw?.features)) features = raw.features;
  else if (typeof raw?.features === 'string') {
    try {
      const parsed = JSON.parse(raw.features || '[]');
      features = Array.isArray(parsed) ? parsed : [];
    } catch {
      features = [];
    }
  }
  const monthly = raw?.price_monthly != null ? Number(raw.price_monthly) : null;
  return {
    id: raw?.id,
    name: raw?.name ?? '',
    slug: raw?.slug ?? '',
    lead: raw?.lead ?? '',
    description: raw?.description ?? null,
    features: features.map((f) => String(f).trim()).filter(Boolean),
    image: raw?.image ? `${BACKEND_URL}/storage/${raw.image}` : null,
    price_monthly: monthly,
    price_yearly:
      raw?.price_yearly != null ? Number(raw.price_yearly) : monthly != null ? monthly * 11 : null,
    created_at: raw?.created_at,
    updated_at: raw?.updated_at,
  };
}
