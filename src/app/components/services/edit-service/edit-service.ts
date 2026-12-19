import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { switchMap } from 'rxjs';
import { SharedModule } from '../../../shared/shared.module';
import { Service, Servicios } from '../../../shared/services/servicios.service';
import { BACKEND_URL } from '../../../shared/api-url';
import { ServiceForm, ServiceFormValue, firstError, serviceFormData } from '../service-form/service-form';

@Component({
  selector: 'app-edit-service',
  standalone: true,
  imports: [SharedModule, RouterLink, ServiceForm],
  templateUrl: './edit-service.html',
  styleUrl: './edit-service.scss',
})
export class EditService implements OnInit {
  private servicios = inject(Servicios);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  serviceId = 0;
  service = signal<Service | null>(null);
  currentImage = signal<string | null>(null);
  loading = signal(true);
  loadError = signal(false);
  saving = signal(false);

  ngOnInit(): void {
    this.serviceId = Number(this.route.snapshot.paramMap.get('id'));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.servicios.getServiceById(this.serviceId).subscribe({
      next: (res) => {
        this.service.set(res);
        this.currentImage.set(res.image ? `${BACKEND_URL}/storage/${res.image}` : null);
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  update(v: ServiceFormValue): void {
    this.saving.set(true);

    // Primero los datos (sin imágenes incrustadas) y luego las imágenes de la
    // descripción, que el backend sube y devuelve con su URL definitiva.
    const inline = Servicios.inlineImageTags(v.description);
    const description = inline.reduce((html, tag) => html.replace(tag, ''), v.description);
    const fd = serviceFormData(v, { description, includeStatus: true });
    fd.append('_method', 'PUT');

    this.servicios
      .updateService(this.serviceId, fd)
      .pipe(switchMap(() => this.servicios.persistInlineImages(this.serviceId, v.description)))
      .subscribe({
        next: () => {
          this.toastr.success(`Se guardaron los cambios de "${v.name}".`, 'Servicio actualizado');
          this.router.navigate(['/services/view-service']);
        },
        error: (err) => {
          this.saving.set(false);
          this.toastr.error(firstError(err) ?? 'No se pudo actualizar el servicio.', 'Error');
        },
      });
  }
}
