/** Idiomas y zonas horarias de "Editar perfil" y de la edición de clientes. */

export interface Option {
  value: string;
  label: string;
}

export const LANGUAGES: Option[] = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Português' },
];

/** Valores viejos que guardaba la versión anterior de "Editar perfil". */
export const LEGACY_LANGUAGES: Record<string, string> = {
  'español': 'es',
  'espanol': 'es',
  'us english': 'en',
  'english': 'en',
};

export const TIMEZONES: { group: string; items: Option[] }[] = [
  {
    group: 'Latinoamérica',
    items: [
      { value: 'America/Bogota', label: 'Bogotá, Lima, Quito (GMT-5)' },
      { value: 'America/Mexico_City', label: 'Ciudad de México (GMT-6)' },
      { value: 'America/Guatemala', label: 'Centroamérica (GMT-6)' },
      { value: 'America/Panama', label: 'Panamá (GMT-5)' },
      { value: 'America/Caracas', label: 'Caracas (GMT-4)' },
      { value: 'America/Santo_Domingo', label: 'Santo Domingo, San Juan (GMT-4)' },
      { value: 'America/La_Paz', label: 'La Paz (GMT-4)' },
      { value: 'America/Santiago', label: 'Santiago de Chile (GMT-4/-3)' },
      { value: 'America/Asuncion', label: 'Asunción (GMT-4/-3)' },
      { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (GMT-3)' },
      { value: 'America/Montevideo', label: 'Montevideo (GMT-3)' },
      { value: 'America/Sao_Paulo', label: 'São Paulo, Brasilia (GMT-3)' },
    ],
  },
  {
    group: 'Norteamérica',
    items: [
      { value: 'America/New_York', label: 'Nueva York, Miami (GMT-5/-4)' },
      { value: 'America/Chicago', label: 'Chicago, Houston (GMT-6/-5)' },
      { value: 'America/Denver', label: 'Denver (GMT-7/-6)' },
      { value: 'America/Los_Angeles', label: 'Los Ángeles (GMT-8/-7)' },
    ],
  },
  {
    group: 'Europa y otros',
    items: [
      { value: 'Europe/Madrid', label: 'Madrid (GMT+1/+2)' },
      { value: 'Europe/London', label: 'Londres, Lisboa (GMT+0/+1)' },
      { value: 'UTC', label: 'UTC (hora universal)' },
    ],
  },
];
