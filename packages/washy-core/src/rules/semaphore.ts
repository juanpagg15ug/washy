export type SemaphoreColor = 'GREEN' | 'YELLOW' | 'RED';

export interface SemaphoreStatus {
  color: SemaphoreColor;
  sunlightHoursRemaining: number;
  finishTimeString: string;
  sunsetTimeString: string;
  message: string;
}

/**
 * Módulo Semáforo (Washy Core):
 * Evalúa si es viable iniciar una nueva tanda basándose en las horas de sol restantes,
 * el tiempo de secado estimado y la probabilidad de lluvia en las próximas horas.
 * Calcula la hora exacta de finalización de secado en formato de reloj.
 */
export function checkSemaphore(
  currentDate: Date = new Date(),
  sunsetHour: number = 18,
  dryingHours: number = 4,
  rainLikely: boolean = false
): SemaphoreStatus {
  const currentHourDecimal = currentDate.getHours() + currentDate.getMinutes() / 60;
  const remainingHours = Math.max(0, sunsetHour - currentHourDecimal);

  const finishDate = new Date(currentDate.getTime() + dryingHours * 60 * 60 * 1000);
  const sunsetDate = new Date(currentDate);
  sunsetDate.setHours(0, Math.round(sunsetHour * 60), 0, 0);
  const clockOptions = { hour: '2-digit', minute: '2-digit' } as const;
  const finishTimeString = finishDate.toLocaleTimeString([], clockOptions);
  const sunsetTimeString = sunsetDate.toLocaleTimeString([], clockOptions);
  const times = { finishTimeString, sunsetTimeString };

  if (rainLikely) {
    return {
      color: 'RED',
      sunlightHoursRemaining: remainingHours,
      ...times,
      message: 'Lluvia probable en las próximas horas. Mejor secado en interiores o remojo nocturno.',
    };
  }

  if (remainingHours >= dryingHours) {
    return {
      color: 'GREEN',
      sunlightHoursRemaining: remainingHours,
      ...times,
      message: `Clima óptimo. Si lavas ahora, tu ropa estará seca a las ${finishTimeString} (antes del atardecer, ~${sunsetTimeString}).`,
    };
  }

  if (remainingHours >= (dryingHours / 2) && remainingHours > 0) {
    return {
      color: 'YELLOW',
      sunlightHoursRemaining: remainingHours,
      ...times,
      message: `Queda poco sol. Si lavas ahora, terminarías a las ${finishTimeString} (cerca del atardecer, ~${sunsetTimeString}).`,
    };
  }

  return {
    color: 'RED',
    sunlightHoursRemaining: remainingHours,
    ...times,
    message: `Muy tarde para secar afuera. Terminarías a las ${finishTimeString} (después del sol). Solo secado interior o remojo nocturno.`,
  };
}
