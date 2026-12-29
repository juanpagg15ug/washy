import { describe, it, expect } from 'vitest';
import {
  countActiveWip,
  evaluateBatchReconciliation,
  isWasherOccupied,
} from './reconciliation';

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

describe('Reconciliation Engine (Washy Core)', () => {
  it('usa la hora confirmada del fin de lavado aunque la estimación siga en el futuro', () => {
    const nowMs = Date.now();
    const machineFinishedAt = nowMs - 16 * MIN;
    const result = evaluateBatchReconciliation({
      batch: {
        id: 'confirmed',
        status: 'WASHING',
        createdAt: new Date(nowMs - 30 * MIN),
        metadata: { machineFinishedAt, expectedMachineFinishAt: nowMs + 3 * MIN },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'HARD',
      autoDoneDaysThreshold: 3,
    });

    expect(result).toMatchObject({
      action: 'NOTIFY_NEEDS_HANGING', machineFinishedAt, elapsedMins: 16, nextStatus: null,
    });
  });

  it('no expira una tanda recién iniciada aunque createdAt sea antiguo (vino de Backlog)', () => {
    const nowMs = Date.now();
    const result = evaluateBatchReconciliation({
      batch: {
        id: 'b-1',
        status: 'WASHING',
        createdAt: new Date(nowMs - 5 * DAY),
        metadata: {
          washStartedAt: nowMs - 10 * MIN,
          expectedMachineFinishAt: nowMs + 20 * MIN,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });

    expect(result.action).toBe('NONE');
    expect(result.nextStatus).toBeNull();
  });

  it('NUNCA salta WASHING a READY_TO_FOLD cuando expira: notifica alerta de tambor húmedo', () => {
    const nowMs = Date.now();
    const result = evaluateBatchReconciliation({
      batch: {
        id: 'b-2',
        status: 'WASHING',
        createdAt: new Date(nowMs - 2 * 60 * MIN),
        metadata: {
          expectedMachineFinishAt: nowMs - 50 * MIN,
          naggingNotificationsSent: 1,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'HARD',
      autoDoneDaysThreshold: 3,
    });

    expect(result.action).toBe('NOTIFY_NEEDS_HANGING');
    expect(result.nextStatus).toBeNull();
    if (result.action === 'NOTIFY_NEEDS_HANGING') {
      expect(result.elapsedMins).toBe(50);
      expect(result.nagging.shouldNotify).toBe(true);
      expect(result.nagging.severity).toBe('CRITICAL');
    }
  });

  it('respeta el silencio de perfil SOFT tras 1 notificación enviada', () => {
    const nowMs = Date.now();
    const result = evaluateBatchReconciliation({
      batch: {
        id: 'b-3',
        status: 'WASHING',
        createdAt: new Date(nowMs - 120 * MIN),
        metadata: {
          expectedMachineFinishAt: nowMs - 60 * MIN,
          naggingNotificationsSent: 1,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'SOFT',
      autoDoneDaysThreshold: 3,
    });

    expect(result.action).toBe('NOTIFY_NEEDS_HANGING');
    if (result.action === 'NOTIFY_NEEDS_HANGING') {
      expect(result.nagging.shouldNotify).toBe(false);
    }
  });

  it('notifica SOAKING cuando expira expectedSoakFinishAt sin cambiar estado', () => {
    const nowMs = Date.now();
    const result = evaluateBatchReconciliation({
      batch: {
        id: 'b-soak',
        status: 'SOAKING',
        createdAt: new Date(nowMs - 10 * 60 * MIN),
        metadata: {
          expectedSoakFinishAt: nowMs - 5 * MIN,
          soakingLocation: 'BUCKET',
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });

    expect(result.action).toBe('NOTIFY_SOAK_READY');
    expect(result.nextStatus).toBeNull();
  });

  it('aplica Auto-Done sin culpa tras superar autoDoneDaysThreshold en READY_TO_FOLD', () => {
    const nowMs = Date.now();
    const result = evaluateBatchReconciliation({
      batch: {
        id: 'b-chair',
        status: 'READY_TO_FOLD',
        createdAt: new Date(nowMs - 4 * DAY),
        metadata: {
          dryingFinishedAt: nowMs - 3 * DAY - 10 * MIN,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });

    expect(result.action).toBe('AUTO_DONE_CHAIR_BUFFER');
    expect(result.nextStatus).toBe('DONE');
  });

  it('diferencia remojo en lavadora vs cubeta para el mutex de máquina y cuenta WIP correctamente', () => {
    expect(isWasherOccupied([{ status: 'SOAKING', metadata: { soakingLocation: 'BUCKET' } }])).toBe(false);
    expect(isWasherOccupied([{ status: 'SOAKING', metadata: { soakingLocation: 'WASHER' } }])).toBe(true);
    expect(isWasherOccupied([{ status: 'SOAKING', metadata: null }])).toBe(true);
    expect(isWasherOccupied([{ status: 'WASHING', metadata: null }])).toBe(true);
    expect(isWasherOccupied([{ status: 'DRYING', metadata: null }])).toBe(false);

    expect(
      countActiveWip([
        { status: 'BACKLOG' },
        { status: 'WASHING' },
        { status: 'DRYING' },
        { status: 'DONE' },
      ])
    ).toBe(2);
  });

  it('DRYING NUNCA auto-cierra: emite 1 solo aviso amable y luego retorna NONE', () => {
    const nowMs = Date.now();
    const first = evaluateBatchReconciliation({
      batch: {
        id: 'b-dry',
        status: 'DRYING',
        createdAt: new Date(nowMs - 10 * DAY),
        metadata: {
          batchNumber: 'T-004',
          label: 'Toallas',
          dryingStartedAt: nowMs - 5 * 60 * MIN,
          estimatedDryingMins: 180,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'HARD',
      autoDoneDaysThreshold: 3,
    });
    expect(first.action).toBe('NOTIFY_DRYING_READY');
    expect(first.nextStatus).toBeNull();
    if (first.action === 'NOTIFY_DRYING_READY') {
      expect(first.body).toContain('T-004 · Toallas');
    }

    const second = evaluateBatchReconciliation({
      batch: {
        id: 'b-dry',
        status: 'DRYING',
        createdAt: new Date(nowMs - 10 * DAY),
        metadata: {
          dryingStartedAt: nowMs - 5 * 60 * MIN,
          estimatedDryingMins: 180,
          dryingAlertSentAt: nowMs - 10 * MIN,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'HARD',
      autoDoneDaysThreshold: 3,
    });
    expect(second).toEqual({ action: 'NONE', nextStatus: null });

    expect(
      evaluateBatchReconciliation({
        batch: {
          id: 'b-chair-early',
          status: 'READY_TO_FOLD',
          createdAt: new Date(nowMs - 10 * DAY),
          metadata: { dryingFinishedAt: nowMs - 2 * DAY - 23 * 60 * MIN },
        },
        nowMs,
        durationMins: 30,
        naggingProfile: 'MEDIUM',
        autoDoneDaysThreshold: 3,
      })
    ).toEqual({ action: 'NONE', nextStatus: null });
  });

  it('aplica cooldown determinista antes de repeatIntervalMins para evitar spam', () => {
    const nowMs = Date.now();
    const blockedByCooldown = evaluateBatchReconciliation({
      batch: {
        id: 'b-cool',
        status: 'WASHING',
        createdAt: new Date(nowMs - 2 * 60 * MIN),
        metadata: {
          expectedMachineFinishAt: nowMs - 50 * MIN,
          naggingNotificationsSent: 1,
          lastReconciliationAlertAt: nowMs - 5 * MIN,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'HARD',
      autoDoneDaysThreshold: 3,
    });
    expect(blockedByCooldown.action).toBe('NOTIFY_NEEDS_HANGING');
    if (blockedByCooldown.action === 'NOTIFY_NEEDS_HANGING') {
      expect(blockedByCooldown.nagging.shouldNotify).toBe(false);
    }

    const allowedAfterCooldown = evaluateBatchReconciliation({
      batch: {
        id: 'b-cool',
        status: 'WASHING',
        createdAt: new Date(nowMs - 2 * 60 * MIN),
        metadata: {
          expectedMachineFinishAt: nowMs - 50 * MIN,
          naggingNotificationsSent: 1,
          lastReconciliationAlertAt: nowMs - 16 * MIN,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'HARD',
      autoDoneDaysThreshold: 3,
    });
    expect(allowedAfterCooldown.action).toBe('NOTIFY_NEEDS_HANGING');
    if (allowedAfterCooldown.action === 'NOTIFY_NEEDS_HANGING') {
      expect(allowedAfterCooldown.nagging.shouldNotify).toBe(true);
    }
  });

  it('dispara 1 solo recordatorio para BACKLOG agendado dentro de las primeras 24h', () => {
    const nowMs = Date.now();
    const scheduled = new Date(nowMs - 10 * MIN).toISOString();
    const due = evaluateBatchReconciliation({
      batch: {
        id: 'b-sched',
        status: 'BACKLOG',
        createdAt: new Date(nowMs - DAY),
        metadata: { batchNumber: 'T-007', label: 'Gym', calendarScheduledAt: scheduled },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });
    expect(due.action).toBe('NOTIFY_SCHEDULED_REMINDER');
    expect(due.nextStatus).toBeNull();

    const alreadySent = evaluateBatchReconciliation({
      batch: {
        id: 'b-sched',
        status: 'BACKLOG',
        createdAt: new Date(nowMs - DAY),
        metadata: {
          calendarScheduledAt: scheduled,
          scheduledReminderSentAt: nowMs - 2 * MIN,
        },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });
    expect(alreadySent).toEqual({ action: 'NONE', nextStatus: null });

    const stale = evaluateBatchReconciliation({
      batch: {
        id: 'b-sched-old',
        status: 'BACKLOG',
        createdAt: new Date(nowMs - 5 * DAY),
        metadata: { calendarScheduledAt: new Date(nowMs - 2 * DAY).toISOString() },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });
    expect(stale).toEqual({ action: 'NONE', nextStatus: null });
  });

  it('no notifica SOAKING sin expectedSoakFinishAt y usa washStartedAt + durationMins en WASHING sin estimación', () => {
    const nowMs = Date.now();
    expect(
      evaluateBatchReconciliation({
        batch: {
          id: 'b-soak-no-ts',
          status: 'SOAKING',
          createdAt: new Date(nowMs - 12 * 60 * MIN),
          metadata: { soakingLocation: 'BUCKET' },
        },
        nowMs,
        durationMins: 30,
        naggingProfile: 'HARD',
        autoDoneDaysThreshold: 3,
      })
    ).toEqual({ action: 'NONE', nextStatus: null });

    const washingFallback = evaluateBatchReconciliation({
      batch: {
        id: 'b-wash-fallback',
        status: 'WASHING',
        createdAt: new Date(nowMs - 2 * DAY),
        metadata: { washStartedAt: nowMs - 40 * MIN },
      },
      nowMs,
      durationMins: 30,
      naggingProfile: 'MEDIUM',
      autoDoneDaysThreshold: 3,
    });
    expect(washingFallback.action).toBe('NOTIFY_NEEDS_HANGING');
    expect(washingFallback.nextStatus).toBeNull();
    if (washingFallback.action === 'NOTIFY_NEEDS_HANGING') {
      expect(washingFallback.elapsedMins).toBe(10);
    }
  });
});
