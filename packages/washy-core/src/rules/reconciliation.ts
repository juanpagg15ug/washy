import { getNaggingDecision, NaggingDecision, NaggingProfile } from './nagging';

export type DbBatchStatus =
  | 'BACKLOG'
  | 'SOAKING'
  | 'WASHING'
  | 'DRYING'
  | 'READY_TO_FOLD'
  | 'DONE';

export const ACTIVE_WIP_STATUSES: readonly DbBatchStatus[] = [
  'SOAKING',
  'WASHING',
  'DRYING',
  'READY_TO_FOLD',
];

export interface ReconcilableBatchMetadata {
  washStartedAt?: number;
  expectedMachineFinishAt?: number;
  machineFinishedAt?: number;
  expectedSoakFinishAt?: number;
  soakingLocation?: 'WASHER' | 'BUCKET';
  dryingStartedAt?: number;
  dryingFinishedAt?: number;
  estimatedDryingMins?: number;
  naggingNotificationsSent?: number;
  [key: string]: unknown;
}

export interface ReconcilableBatch {
  id: string;
  status: DbBatchStatus | string;
  createdAt: Date | string | number;
  metadata?: ReconcilableBatchMetadata | null;
}

export interface EvaluateReconciliationInput {
  batch: ReconcilableBatch;
  nowMs: number;
  durationMins: number;
  naggingProfile: NaggingProfile;
  autoDoneDaysThreshold: number;
}

export type ReconciliationAction =
  | {
      action: 'NONE';
      nextStatus: null;
    }
  | {
      action: 'NOTIFY_NEEDS_HANGING';
      nextStatus: null;
      machineFinishedAt: number;
      elapsedMins: number;
      nagging: NaggingDecision;
    }
  | {
      action: 'NOTIFY_SOAK_READY';
      nextStatus: null;
      elapsedMins: number;
      nagging: NaggingDecision;
    }
  | {
      action: 'AUTO_DONE_CHAIR_BUFFER';
      nextStatus: 'DONE';
      idleDays: number;
    };

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

/**
 * Cuenta cuántas tandas ocupan atención activa (máx. 2 en Washy).
 */
export function countActiveWip(batches: ReadonlyArray<Pick<ReconcilableBatch, 'status'>>): number {
  return batches.filter((b) => ACTIVE_WIP_STATUSES.includes(b.status as DbBatchStatus)).length;
}

/**
 * Determina si la lavadora física está ocupada.
 * - WASHING siempre ocupa lavadora.
 * - SOAKING ocupa lavadora SOLO si no está en cubeta ('BUCKET').
 */
export function isWasherOccupied(
  batches: ReadonlyArray<Pick<ReconcilableBatch, 'status' | 'metadata'>>
): boolean {
  return batches.some((b) => {
    if (b.status === 'WASHING') return true;
    if (b.status === 'SOAKING') return b.metadata?.soakingLocation !== 'BUCKET';
    return false;
  });
}

function toTimestampMs(value: Date | string | number | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Motor puro de reconciliación de Washy:
 * - WASHING vencida NUNCA salta a READY_TO_FOLD (regla anti-avoidance: la ropa sigue húmeda en el tambor).
 * - Prioriza metadata.expectedMachineFinishAt y metadata.washStartedAt sobre createdAt (que puede venir de Backlog).
 * - SOAKING vencido solo notifica si existe expectedSoakFinishAt.
 * - READY_TO_FOLD aplica Auto-Done sin culpa tras autoDoneDaysThreshold días desde dryingFinishedAt.
 */
export function evaluateBatchReconciliation(
  input: EvaluateReconciliationInput
): ReconciliationAction {
  const { batch, nowMs, durationMins, naggingProfile, autoDoneDaysThreshold } = input;
  const meta = batch.metadata ?? {};

  if (batch.status === 'WASHING') {
    const recordedFinish = meta.machineFinishedAt ?? meta.expectedMachineFinishAt;
    let expectedFinishMs = typeof recordedFinish === 'number' && Number.isFinite(recordedFinish)
      ? recordedFinish
      : null;

    if (expectedFinishMs === null) {
      if (typeof meta.washStartedAt === 'number' && Number.isFinite(meta.washStartedAt)) {
        expectedFinishMs = meta.washStartedAt + durationMins * MS_PER_MINUTE;
      } else {
        const createdMs = toTimestampMs(batch.createdAt);
        expectedFinishMs = createdMs !== null ? createdMs + durationMins * MS_PER_MINUTE : null;
      }
    }

    if (expectedFinishMs === null || nowMs < expectedFinishMs) {
      return { action: 'NONE', nextStatus: null };
    }

    const elapsedMins = Math.max(0, Math.round((nowMs - expectedFinishMs) / MS_PER_MINUTE));
    const notificationsSent =
      typeof meta.naggingNotificationsSent === 'number' ? meta.naggingNotificationsSent : 0;
    const nagging = getNaggingDecision(naggingProfile, elapsedMins, notificationsSent);

    return {
      action: 'NOTIFY_NEEDS_HANGING',
      nextStatus: null,
      machineFinishedAt: expectedFinishMs,
      elapsedMins,
      nagging,
    };
  }

  if (batch.status === 'SOAKING') {
    const expectedSoakMs =
      typeof meta.expectedSoakFinishAt === 'number' && Number.isFinite(meta.expectedSoakFinishAt)
        ? meta.expectedSoakFinishAt
        : null;

    if (expectedSoakMs === null || nowMs < expectedSoakMs) {
      return { action: 'NONE', nextStatus: null };
    }

    const elapsedMins = Math.max(0, Math.round((nowMs - expectedSoakMs) / MS_PER_MINUTE));
    const notificationsSent =
      typeof meta.naggingNotificationsSent === 'number' ? meta.naggingNotificationsSent : 0;
    const nagging = getNaggingDecision(naggingProfile, elapsedMins, notificationsSent);

    return {
      action: 'NOTIFY_SOAK_READY',
      nextStatus: null,
      elapsedMins,
      nagging,
    };
  }

  if (batch.status === 'READY_TO_FOLD') {
    const readySinceMs =
      typeof meta.dryingFinishedAt === 'number' && Number.isFinite(meta.dryingFinishedAt)
        ? meta.dryingFinishedAt
        : toTimestampMs(batch.createdAt);

    if (readySinceMs === null) {
      return { action: 'NONE', nextStatus: null };
    }

    const safeThresholdDays = Math.max(1, autoDoneDaysThreshold);
    const elapsedMs = nowMs - readySinceMs;
    if (elapsedMs >= safeThresholdDays * MS_PER_DAY) {
      return {
        action: 'AUTO_DONE_CHAIR_BUFFER',
        nextStatus: 'DONE',
        idleDays: Math.floor(elapsedMs / MS_PER_DAY),
      };
    }
  }

  return { action: 'NONE', nextStatus: null };
}
