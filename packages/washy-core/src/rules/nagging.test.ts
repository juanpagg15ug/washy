import { describe, it, expect } from 'vitest';
import { getNaggingDecision } from './nagging';

describe('Nagging Engine (Washy Core)', () => {
  it('respeta el perfil SOFT enviando solo 1 notificación empática y silenciando después', () => {
    const decision1 = getNaggingDecision('SOFT', 0, 0);
    expect(decision1.shouldNotify).toBe(true);
    expect(decision1.title).toContain('🌸');

    const decision2 = getNaggingDecision('SOFT', 60, 1);
    expect(decision2.shouldNotify).toBe(false);
  });

  it('el perfil MEDIUM envía recordatorios equilibrados a los 0 y 45 minutos', () => {
    const initial = getNaggingDecision('MEDIUM', 0, 0);
    expect(initial.shouldNotify).toBe(true);
    expect(initial.severity).toBe('INFO');

    const warning = getNaggingDecision('MEDIUM', 45, 1);
    expect(warning.shouldNotify).toBe(true);
    expect(warning.severity).toBe('WARNING');
    expect(warning.repeatIntervalMins).toBe(45);
  });

  it('el perfil HARD escala la urgencia a CRÍTICA a los 45 minutos si la ropa sigue mojada', () => {
    const critical = getNaggingDecision('HARD', 45, 2);
    expect(critical.shouldNotify).toBe(true);
    expect(critical.severity).toBe('CRITICAL');
    expect(critical.title).toContain('⚠️ PELIGRO');
    expect(critical.repeatIntervalMins).toBe(15);
  });

  it('el perfil MEDIUM se silencia al llegar a 90 minutos o 3 notificaciones enviadas', () => {
    expect(getNaggingDecision('MEDIUM', 90, 1).shouldNotify).toBe(false);
    expect(getNaggingDecision('MEDIUM', 50, 3).shouldNotify).toBe(false);
  });

  it('el perfil HARD cubre INFO (0m), WARNING (15-44m) y CRITICAL (>=45m) cada 15 min', () => {
    const info = getNaggingDecision('HARD', 0, 0);
    expect(info.shouldNotify).toBe(true);
    expect(info.severity).toBe('INFO');
    expect(info.repeatIntervalMins).toBe(15);

    const warn = getNaggingDecision('HARD', 20, 1);
    expect(warn.shouldNotify).toBe(true);
    expect(warn.severity).toBe('WARNING');
    expect(warn.repeatIntervalMins).toBe(15);
  });
});
