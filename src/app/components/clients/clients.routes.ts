import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  {
    path: '',
    children: [
      {
        path: 'clients/view-clients',
        loadComponent: () => import('./view-clients/view-clients').then((m) => m.ViewClients),
      },
      {
        path: 'clients/view-single-client/:id',
        loadComponent: () => import('./view-single-client/view-single-client').then((m) => m.ViewSingleClient),
      },
      {
        path: 'clients/edit-client/:id',
        loadComponent: () => import('./edit-client/edit-client').then((m) => m.EditClient),
        // Avisa si se sale con cambios sin guardar.
        canDeactivate: [(c: { canLeave?: () => boolean }) => c?.canLeave?.() ?? true],
      },
      {
        // Mismo formulario que usa el cliente, en modo administrador.
        path: 'clients/agents/edit/:public_key',
        data: { admin: true },
        loadComponent: () => import('../agents/wizard/wizard').then((m) => m.Wizard),
      },
      {
        // Misma página de prueba que usa el cliente, en modo administrador.
        path: 'clients/agents/test/:public_key',
        data: { admin: true },
        loadComponent: () => import('../agents/test-agent/test-agent').then((m) => m.TestAgent),
      },
      {
        // Mismas estadísticas que ve el cliente, más los errores del agente.
        path: 'clients/agents/view-agent/:public_key/statistics',
        data: { admin: true },
        loadComponent: () =>
          import('../agents/view-agent-statistics/view-agent-statistics').then((m) => m.ViewAgentStatistics),
      },
    ],
  },
];
@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class clientsRoutingModule {
  static routes = routes;
}
