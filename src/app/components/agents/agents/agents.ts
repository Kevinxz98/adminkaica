import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { AgentService } from '../../../shared/services/agent-service.service';
import { SpkTitleCard } from '../../../@spk/reusable-ui-elements/spk-cards/spk-title-card/spk-title-card';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { SharedModule } from '../../../shared/shared.module';
import { Router } from '@angular/router';
import { ChangeDetectorRef } from '@angular/core';
import { BugService } from '../../../shared/services/bug-service.service';
import { FormsModule } from '@angular/forms';
import {
  FormBuilder,
  FormGroup,
  Validators,
  FormArray,
  ReactiveFormsModule,
} from '@angular/forms';
import { ToastrModule, ToastrService } from 'ngx-toastr';


import { BACKEND_URL } from '../../../shared/api-url';
@Component({
  selector: 'app-agents',
  imports: [NgbModule, SharedModule, FormsModule, ReactiveFormsModule, ToastrModule],
  templateUrl: './agents.html',
  styleUrl: './agents.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Agents implements OnInit {
  agentCards: any[] = [];
  loading = true;
  formReport!: FormGroup;
  /** Agente sobre el que se está reportando (null = formulario cerrado). */
  reportCard: any = null;
  reportStatus: 'form' | 'sending' | 'sent' = 'form';

  constructor(
    private agentService: AgentService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private bugService: BugService,
    private toastr: ToastrService
  ) {
    this.formReport = new FormBuilder().group({
      issueDescription: ['', Validators.required],
      stepsToReproduce: [''],
    });
  }

  ngOnInit(): void {
    this.loadAgents();
  }

  loadAgents(): void {
    this.loading = true;
    this.agentService.getAgents().subscribe({
      next: (agents) => {
        this.agentCards = agents.map((a: any) => ({
          imageUrl: a.image
            ? `${BACKEND_URL}/storage/${a.image}`
            : 'assets/default-agent.png',
          title: a.name,
          lead: a.lead,
          slug: a.slug,
          chatbotId: a.id,
        }));
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error fetching agents:', error);
        this.loading = false;
        this.cdr.detectChanges();
      },
    });
  }

  goToCreateAgent(slug?: string) {
    if (!slug) {
      console.warn('Agente sin slug, no puedo navegar.');
      return;
    }
    this.router.navigate(['/agents/', slug, 'wizard']);
  }

  goToAgentDetail(slug: string) {
    if (!slug) {
      console.warn('Agente sin slug, no puedo navegar.');
      return;
    }
    this.router.navigate(['/agents/detalle', slug]);
  }

  // ==================== REPORTAR FALLOS ====================

  openFailsForm(card: any) {
    this.reportCard = card;
    this.reportStatus = 'form';
    this.formReport.reset();
    this.cdr.detectChanges();
    document.getElementById('bugReportCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  closeReportForm() {
    this.reportCard = null;
    this.reportStatus = 'form';
    this.formReport.reset();
    this.cdr.detectChanges();
  }

  newReport() {
    this.reportStatus = 'form';
    this.formReport.reset();
    this.cdr.detectChanges();
  }

  submitBugReport() {
    if (!this.reportCard || this.reportStatus === 'sending') return;
    if (this.formReport.invalid) {
      this.formReport.markAllAsTouched();
      this.cdr.detectChanges();
      return;
    }

    this.reportStatus = 'sending';
    this.cdr.detectChanges();

    this.bugService
      .createReport({
        service_id: this.reportCard.chatbotId,
        issueDescription: this.formReport.value.issueDescription.trim(),
        stepsToReproduce: (this.formReport.value.stepsToReproduce || '').trim() || null,
        page_url: window.location.href,
      })
      .subscribe({
        next: () => {
          this.reportStatus = 'sent';
          this.formReport.reset();
          this.toastr.success('Reporte enviado. ¡Gracias por avisarnos!', 'Kaica', {
            timeOut: 4000,
            positionClass: 'toast-top-right',
          });
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Error enviando el reporte:', error);
          this.reportStatus = 'form';
          const message =
            error.status === 429
              ? 'Enviaste varios reportes seguidos. Espera un minuto e inténtalo de nuevo.'
              : error.error?.message || 'No pudimos enviar tu reporte. Intenta de nuevo más tarde.';
          this.toastr.error(message, 'Kaica', {
            timeOut: 5000,
            positionClass: 'toast-top-right',
          });
          this.cdr.detectChanges();
        },
      });
  }

}