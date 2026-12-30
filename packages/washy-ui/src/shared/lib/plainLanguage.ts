/**
 * Mapeos de lenguaje claro (ISO 24495-1:2023) para Washy OS.
 * Evita mostrar claves técnicas, enums en inglés o UUIDs en la interfaz.
 */

export function formatClockTime(value: number | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatHourDecimal(hourDecimal: number): string {
  const hours = Math.floor(hourDecimal) % 24;
  const mins = Math.round((hourDecimal - Math.floor(hourDecimal)) * 60);
  const adjustedHours = mins === 60 ? (hours + 1) % 24 : hours;
  const adjustedMins = mins === 60 ? 0 : mins;
  const date = new Date();
  date.setHours(adjustedHours, adjustedMins, 0, 0);
  return formatClockTime(date);
}

export function formatBatchStatusLabel(
  status: string,
  needsHanging = false,
  location?: string
): string {
  if (status === 'WASHING') {
    if (location === 'TRANSPORT_BOX_WET') return 'En caja húmeda';
    if (needsHanging) return 'Por colgar';
    return 'Lavando';
  }
  if (status === 'DRYING' && location === 'TRANSPORT_BOX_DRY') {
    return 'Por subir';
  }
  switch (status) {
    case 'BACKLOG':
      return 'En espera';
    case 'SOAKING':
      return 'En remojo';
    case 'DRYING':
      return 'Secándose';
    case 'READY_TO_FOLD':
      return 'En el cuarto';
    case 'DONE':
      return 'Cerrada';
    default:
      return 'En curso';
  }
}

export function formatWaterTempLabel(temp: string): string {
  switch (temp.toUpperCase()) {
    case 'COLD':
      return 'Agua fría';
    case 'WARM':
      return 'Agua tibia';
    case 'HOT':
      return 'Agua caliente';
    default:
      return temp;
  }
}

export function formatCycleTypeLabel(cycle: string): string {
  switch (cycle.toUpperCase()) {
    case 'EXPRESS':
      return 'Ciclo rápido';
    case 'DELICATE':
      return 'Ciclo delicado';
    case 'NORMAL':
      return 'Ciclo normal';
    case 'HEAVY':
      return 'Ciclo pesado';
    default:
      return cycle;
  }
}

export interface ProfileCopy {
  title: string;
  subtitle: string;
  detail: string;
}

export function formatNaggingProfileLabel(profile: string): ProfileCopy {
  switch (profile.toUpperCase()) {
    case 'SOFT':
      return {
        title: 'Suave',
        subtitle: 'Baja energía, cero presión',
        detail: 'Un solo aviso al terminar el lavado. Si no puedes atenderlo hoy, no insiste más.',
      };
    case 'HARD':
      return {
        title: 'Firme',
        subtitle: 'Avisos frecuentes contra el olvido',
        detail: 'Recordatorios cada 15 minutos mientras haya ropa húmeda esperando en la lavadora.',
      };
    case 'MEDIUM':
    default:
      return {
        title: 'Equilibrado',
        subtitle: 'Recordatorios espaciados',
        detail: 'Avisos cada 45 minutos si la ropa sigue húmeda en la lavadora o en el tendedero.',
      };
  }
}

/**
 * Elimina emojis iniciales heredados de registros antiguos en BD cuando se renderiza junto a iconos Lucide.
 */
export function formatCategoryPlainName(name: string): string {
  const plain = name.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim();
  const category = (plain.split(/[ (]/)[0] ?? '').toLowerCase();
  const labels: Record<string, string> = {
    armor: 'Ropa resistente',
    soft: 'Ropa suave',
    tech: 'Ropa deportiva',
    delicate: 'Ropa delicada',
  };
  return labels[category] ?? (plain || 'Ropa');
}

export function formatRitualStepLabel(step?: string): string {
  switch (step) {
    case 'TIME_CHECK':
      return 'Paso 1 · Energía';
    case 'ANCHOR':
      return 'Paso 2 · Preparar';
    case 'CLASSIFICATION':
      return 'Paso 3 · Clasificar';
    case 'TRANSPORT_TO_WASHER':
      return 'Paso 4 · Llevar a lavadora';
    case 'LOAD_WASHER':
      return 'Paso 5 · Cargar y encender';
    case 'SOAKING':
      return 'Remojo nocturno';
    case 'WASHING':
      return 'En lavadora';
    case 'HANGING':
      return 'Por colgar';
    case 'DRYING':
      return 'Secándose';
    case 'CLOSURE':
      return 'Por doblar';
    case 'DONE':
      return 'Cerrada';
    default:
      return 'Por iniciar';
  }
}

export function formatBatchRailLabel(
  status: string,
  soakingLocation?: string,
  location?: string
): string {
  if (status === 'WASHING' && location === 'TRANSPORT_BOX_WET') return 'En caja húmeda';
  if (status === 'DRYING' && location === 'TRANSPORT_BOX_DRY') return 'En caja seca';
  switch (status) {
    case 'WASHING':
      return 'En lavadora';
    case 'SOAKING':
      return soakingLocation === 'BUCKET' || location === 'BUCKET' ? 'En cubeta' : 'En lavadora';
    case 'DRYING':
      return 'En tendedero';
    case 'READY_TO_FOLD':
      return 'En el cuarto';
    case 'BACKLOG':
      return 'En espera';
    case 'DONE':
      return 'Cerrada';
    default:
      return 'En curso';
  }
}
