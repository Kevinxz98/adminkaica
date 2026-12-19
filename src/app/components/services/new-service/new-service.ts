import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { switchMap } from 'rxjs';
import { SharedModule } from '../../../shared/shared.module';
import { Servicios } from '../../../shared/services/servicios.service';
import { ServiceForm, ServiceFormValue, firstError, serviceFormData } from '../service-form/service-form';

@Component({
  selector: 'app-new-service',
  standalone: true,
  imports: [SharedModule, RouterLink, ServiceForm],
  templateUrl: './new-service.html',
  styleUrls: ['./new-service.scss'],
})
export class NewService {
  private servicios = inject(Servicios);
  private toastr = inject(ToastrService);
  private router = inject(Router);

  saving = signal(false);

  create(v: ServiceFormValue): void {
    this.saving.set(true);

    // El alta no acepta imágenes de Quill: se crea sin ellas y luego se suben
    // con el endpoint de actualización, que devuelve sus URLs definitivas.
    const inline = Servicios.inlineImageTags(v.description);
    const description = inline.reduce((html, tag) => html.replace(tag, ''), v.description);

    this.servicios
      .createService(serviceFormData(v, { description }))
      .pipe(
        switchMap((res) => this.servicios.persistInlineImages(res?.service?.id, v.description))
      )
      .subscribe({
        next: () => {
          this.toastr.success(`"${v.name}" ya está disponible.`, 'Servicio creado');
          this.router.navigate(['/services/view-service']);
        },
        error: (err) => {
          this.saving.set(false);
          this.toastr.error(firstError(err) ?? 'No se pudo crear el servicio.', 'Error');
        },
      });
  }
}
