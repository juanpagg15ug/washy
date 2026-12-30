import { describe, expect, it } from 'vitest';
import { suggestWashWindows } from './washWindows';

describe('suggestWashWindows', () => {
  it('prioriza ventanas libres con sol suficiente y salta horas ocupadas por juntas', () => {
    const now = new Date();
    now.setHours(8, 0, 0, 0);

    // Bloquear 08:00 - 11:00 hoy
    const busyStart = new Date(now);
    busyStart.setHours(8, 0, 0, 0);
    const busyEnd = new Date(now);
    busyEnd.setHours(11, 0, 0, 0);

    const windows = suggestWashWindows({
      nowMs: now.getTime(),
      daysAhead: 2,
      washerMins: 30,
      dryingHours: 4,
      sunsetHour: 18,
      busyIntervals: [{ start: busyStart.toISOString(), end: busyEnd.toISOString() }],
      maxResults: 3,
    });

    expect(windows.length).toBeGreaterThanOrEqual(1);
    const first = windows[0]!;
    expect(first.solarQuality).toBe('OPTIMAL');
    expect(first.calendarFree).toBe(true);
    expect(Date.parse(first.startIso)).toBeGreaterThanOrEqual(busyEnd.getTime());
  });

  it('cuando ya es tarde hoy, recomienda mañana con sol óptimo', () => {
    const now = new Date();
    now.setHours(19, 0, 0, 0);

    const windows = suggestWashWindows({
      nowMs: now.getTime(),
      daysAhead: 2,
      washerMins: 30,
      dryingHours: 4,
      sunsetHour: 18,
      busyIntervals: [],
      maxResults: 3,
    });

    expect(windows.length).toBeGreaterThanOrEqual(1);
    expect(windows[0]?.dayOffset).toBe(1);
    expect(windows[0]?.solarQuality).toBe('OPTIMAL');
  });
});
