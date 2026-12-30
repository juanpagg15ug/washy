import type { BusyInterval } from './calendarConflict';

export interface WashWindowCandidate {
  startIso: string;
  hangAtIso: string;
  dryFinishIso: string;
  dayOffset: number; // 0 = hoy, 1 = mañana
  solarQuality: 'OPTIMAL' | 'TIGHT' | 'SOAK_ONLY';
  calendarFree: boolean;
  reason: string;
}

/**
 * Sugiere las mejores ventanas horarias (hoy / mañana) cruzando
 * horas de sol, duración de lavadora y bloques ocupados de Google Calendar.
 */
export function suggestWashWindows(input: {
  nowMs?: number;
  daysAhead?: number;
  washerMins?: number;
  dryingHours?: number;
  sunsetHour?: number;
  dayStartHour?: number;
  dayEndHour?: number;
  bufferMins?: number;
  busyIntervals?: BusyInterval[];
  maxResults?: number;
}): WashWindowCandidate[] {
  const nowMs = input.nowMs ?? Date.now();
  const daysAhead = Math.min(3, Math.max(1, Math.round(input.daysAhead ?? 2)));
  const washerMins =
    typeof input.washerMins === 'number' && Number.isFinite(input.washerMins) && input.washerMins > 0
      ? input.washerMins
      : 30;
  const dryingHours =
    typeof input.dryingHours === 'number' && Number.isFinite(input.dryingHours) && input.dryingHours > 0
      ? input.dryingHours
      : 4;
  const sunsetHour = input.sunsetHour ?? 18;
  const dayStartHour = input.dayStartHour ?? 8;
  const dayEndHour = input.dayEndHour ?? Math.max(dayStartHour + 2, Math.floor(sunsetHour) + 2);
  const bufferMs = (input.bufferMins ?? 10) * 60 * 1000;
  const maxResults = Math.min(6, Math.max(1, Math.round(input.maxResults ?? 3)));

  const parsedBusy = (input.busyIntervals ?? [])
    .map((b) => ({ start: Date.parse(b.start), end: Date.parse(b.end) }))
    .filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start);

  const isMomentBusy = (ms: number, padMs: number) =>
    parsedBusy.some((b) => b.start <= ms + padMs && b.end >= ms - padMs);

  const candidates: Array<WashWindowCandidate & { score: number }> = [];
  const stepMs = 30 * 60 * 1000;
  const nowDate = new Date(nowMs);

  for (let dayOffset = 0; dayOffset < daysAhead; dayOffset++) {
    const dayStart = new Date(nowDate);
    dayStart.setDate(nowDate.getDate() + dayOffset);
    dayStart.setHours(dayStartHour, 0, 0, 0);

    const dayEnd = new Date(dayStart);
    dayEnd.setHours(dayEndHour, 0, 0, 0);

    const sunsetDate = new Date(dayStart);
    sunsetDate.setHours(0, Math.round(sunsetHour * 60), 0, 0);

    const minStartMs = dayOffset === 0 ? Math.max(dayStart.getTime(), nowMs + 15 * 60 * 1000) : dayStart.getTime();
    // Redondear al siguiente múltiplo de 30 min
    const alignedStartMs = Math.ceil(minStartMs / stepMs) * stepMs;

    for (let startMs = alignedStartMs; startMs <= dayEnd.getTime() - washerMins * 60 * 1000; startMs += stepMs) {
      const hangAtMs = startMs + washerMins * 60 * 1000;
      const dryFinishMs = hangAtMs + dryingHours * 60 * 60 * 1000;

      const startBusy = isMomentBusy(startMs, 5 * 60 * 1000);
      const hangBusy = isMomentBusy(hangAtMs, bufferMs);
      if (startBusy || hangBusy) continue;

      const msUntilSunset = sunsetDate.getTime() - hangAtMs;
      const hoursUntilSunset = msUntilSunset / (60 * 60 * 1000);

      let solarQuality: WashWindowCandidate['solarQuality'] = 'SOAK_ONLY';
      let score = 0;
      let reason = 'Libre en calendario; ideal para remojo nocturno o secado interior.';

      if (hoursUntilSunset >= dryingHours) {
        solarQuality = 'OPTIMAL';
        score = 100 - dayOffset * 10 - (startMs - alignedStartMs) / (60 * 60 * 1000);
        reason = 'Libre al iniciar y al colgar, con sol suficiente para secar.';
      } else if (hoursUntilSunset >= dryingHours / 2) {
        solarQuality = 'TIGHT';
        score = 60 - dayOffset * 10 - (startMs - alignedStartMs) / (60 * 60 * 1000);
        reason = 'Libre en calendario, pero la ventana de sol es justa.';
      } else {
        score = 20 - dayOffset * 5 - (startMs - alignedStartMs) / (60 * 60 * 1000);
      }

      candidates.push({
        startIso: new Date(startMs).toISOString(),
        hangAtIso: new Date(hangAtMs).toISOString(),
        dryFinishIso: new Date(dryFinishMs).toISOString(),
        dayOffset,
        solarQuality,
        calendarFree: true,
        reason,
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  // Evitar devolver 3 horarios pegados (separa por al menos 90 min si es posible)
  const picked: WashWindowCandidate[] = [];
  for (const c of candidates) {
    if (picked.length >= maxResults) break;
    const cMs = Date.parse(c.startIso);
    const tooClose = picked.some((p) => Math.abs(Date.parse(p.startIso) - cMs) < 90 * 60 * 1000);
    if (!tooClose) {
      const { score: _s, ...clean } = c;
      picked.push(clean);
    }
  }

  if (picked.length === 0 && candidates.length > 0) {
    const { score: _s, ...clean } = candidates[0]!;
    return [clean];
  }

  return picked;
}
