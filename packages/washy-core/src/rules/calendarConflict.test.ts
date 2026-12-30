import { describe, expect, it } from 'vitest';
import { findCalendarConflict } from './calendarConflict';

describe('findCalendarConflict', () => {
  const baseMs = Date.parse('2026-12-30T16:00:00.000Z'); // 16:00 UTC

  it('retorna sin conflicto cuando no hay intervalos ocupados', () => {
    const res = findCalendarConflict({ nowMs: baseMs, washerMins: 30, busyIntervals: [] });
    expect(res.hasConflict).toBe(false);
  });

  it('detecta conflicto cuando una junta coincide con el fin de la lavadora', () => {
    const res = findCalendarConflict({
      nowMs: baseMs,
      washerMins: 30, // termina 16:30
      busyIntervals: [
        { start: '2026-12-30T16:25:00.000Z', end: '2026-12-30T17:00:00.000Z' },
      ],
    });
    expect(res.hasConflict).toBe(true);
    expect(res.conflictStartMs).toBe(Date.parse('2026-12-30T16:25:00.000Z'));
    expect(res.conflictEndMs).toBe(Date.parse('2026-12-30T17:00:00.000Z'));
  });

  it('aplica margen de 10 minutos alrededor del fin de la lavadora', () => {
    const res = findCalendarConflict({
      nowMs: baseMs,
      washerMins: 30, // termina 16:30; ventana 16:20-16:40
      busyIntervals: [
        { start: '2026-12-30T16:40:00.000Z', end: '2026-12-30T17:15:00.000Z' },
      ],
    });
    expect(res.hasConflict).toBe(true);
  });

  it('ignora juntas lejanas o intervalos inválidos', () => {
    const res = findCalendarConflict({
      nowMs: baseMs,
      washerMins: 30,
      busyIntervals: [
        { start: 'invalid-date', end: '2026-12-30T16:30:00.000Z' },
        { start: '2026-12-30T17:00:00.000Z', end: '2026-12-30T16:00:00.000Z' },
        { start: '2026-12-30T18:00:00.000Z', end: '2026-12-30T19:00:00.000Z' },
      ],
    });
    expect(res.hasConflict).toBe(false);
  });
});
