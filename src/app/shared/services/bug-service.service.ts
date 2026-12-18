import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../api-url';

/** Reporte de fallo sobre un tipo de agente (tabla services del backend). */
export interface BugReport {
  service_id: number;
  issueDescription: string;
  stepsToReproduce: string | null;
  page_url?: string;
}

@Injectable({
  providedIn: 'root',
})
export class BugService {
  private readonly apiUrl = `${API_URL}/report-bug`;

  constructor(private http: HttpClient) {}

  /** Envía el reporte; el backend lo manda por correo al equipo de Kaica. */
  createReport(data: BugReport): Observable<{ message: string }> {
    const headers = new HttpHeaders({ Accept: 'application/json' });
    return this.http.post<{ message: string }>(this.apiUrl, data, { headers });
  }
}
