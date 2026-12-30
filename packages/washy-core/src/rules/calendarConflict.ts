export interface BusyInterval {
  start: string;
  end: string;
}

export interface CalendarConflictResult {
  hasConflict: boolean;
  conflictStartMs?: number;
  conflictEndMs?: number;
  washerFinishMs?: number;
}

/**
 * Evalúa si el momento en que terminaría la lavadora (para ir a colgar)
 * se cruza con algún bloque ocupado de Google Calendar.
 */
export function findCalendarConflict(input: {
  nowMs?: number;
  washerMins?: number;
  busyIntervals: BusyInterval[];
  bufferMins?: number;
}): CalendarConflictResult {
  const nowMs = input.nowMs ?? Date.now();
  const washerMins =
    typeof input.washerMins === 'number' && Number.isFinite(input.washerMins) && input.washerMins > 0
      ? input.washerMins
      : 30;
  const bufferMs = (input.bufferMins ?? 10) * 60 * 1000;
  const washerFinishMs = nowMs + washerMins * 60 * 1000;
  const windowStart = washerFinishMs - bufferMs;
  const windowEnd = washerFinishMs + bufferMs;

  let earliest: { startMs: number; endMs: number } | null = null;

  for (const interval of input.busyIntervals) {
    const startMs = Date.parse(interval.start);
    const endMs = Date.parse(interval.end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      continue;
    }
    const overlaps = startMs <= windowEnd && endMs >= windowStart;
    if (overlaps && (!earliest || startMs < earliest.startMs)) {
      earliest = { startMs, endMs };
    }
  }

  if (!earliest) {
    return { hasConflict: false, washerFinishMs };
  }

  return {
    hasConflict: true,
    conflictStartMs: earliest.startMs,
    conflictEndMs: earliest.endMs,
    washerFinishMs,
  };
}
