import { getNaggingDecision, NaggingDecision, NaggingProfile } from './nagging';

export type DbBatchStatus =
  | 'BACKLOG'
  | 'SOAKING'
  | 'WASHING'
  | 'DRYING'
  | 'READY_TO_FOLD'
  | 'DONE';

export type BatchLocation =
  | 'ROOM_DIRTY'
  | 'WASHER'
  | 'BUCKET'
  | 'TRANSPORT_BOX_WET'
  | 'CLOTHESLINE'
  | 'TRANSPORT_BOX_DRY'
  | 'ROOM_BUFFER'
  | 'CLOSET';

export const ACTIVE_WIP_STATUSES: readonly DbBatchStatus[] = [
  'SOAKING',
  'WASHING',
  'DRYING',
  'READY_TO_FOLD',
];

export interface ReconcilableBatchMetadata {
  location?: BatchLocation;
  washStartedAt?: number;
  expectedMachineFinishAt?: number;
  machineFinishedAt?: number;
  removedFromWasherAt?: number;
  expectedSoakFinishAt?: number;
  soakingLocation?: 'WASHER' | 'BUCKET';
  dryingStartedAt?: number;
  dryingFinishedAt?: number;
  unloadedFromLineAt?: number;
  estimatedDryingMins?: number;
  dryingAlertSentAt?: number;
  dryBoxAlertSentAt?: number;
  calendarScheduledAt?: string | null;
  scheduledReminderSentAt?: number;
  naggingNotificationsSent?: number;
  lastReconciliationAlertAt?: number;
  label?: string;
  batchNumber?: string;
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
      inWetBox: boolean;
      nagging: NaggingDecision;
    }
  | {
      action: 'NOTIFY_SOAK_READY';
      nextStatus: null;
      elapsedMins: number;
      nagging: NaggingDecision;
    }
  | {
      action: 'NOTIFY_DRYING_READY';
      nextStatus: null;
      title: string;
      body: string;
    }
  | {
      action: 'NOTIFY_DRY_BOX_READY';
      nextStatus: null;
      title: string;
      body: string;
    }
  | {
      action: 'NOTIFY_SCHEDULED_REMINDER';
      nextStatus: null;
      title: string;
      body: string;
      scheduledAtMs: number;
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
 * Resuelve la ubicación física real de una tanda con compatibilidad hacia atrás
 * para registros que aún no tengan metadata.location.
 */
export function getBatchPhysicalLocation(
  batch: Pick<ReconcilableBatch, 'status' | 'metadata'>
): BatchLocation {
  const explicit = batch.metadata?.location;
  if (explicit) return explicit;

  switch (batch.status) {
    case 'BACKLOG':
      return 'ROOM_DIRTY';
    case 'SOAKING':
      return batch.metadata?.soakingLocation === 'BUCKET' ? 'BUCKET' : 'WASHER';
    case 'WASHING':
      return 'WASHER';
    case 'DRYING':
      return 'CLOTHESLINE';
    case 'READY_TO_FOLD':
      return 'ROOM_BUFFER';
    case 'DONE':
      return 'CLOSET';
    default:
      return 'ROOM_DIRTY';
  }
}

/**
 * Determina si la lavadora física está ocupada.
 * - WASHING ocupa lavadora SOLO si sigue en el tambor (no si ya salió a 'TRANSPORT_BOX_WET').
 * - SOAKING ocupa lavadora SOLO si no está en cubeta ('BUCKET').
 */
export function isWasherOccupied(
  batches: ReadonlyArray<Pick<ReconcilableBatch, 'status' | 'metadata'>>
): boolean {
  return batches.some((b) => {
    if (b.status === 'WASHING') {
      return getBatchPhysicalLocation(b) !== 'TRANSPORT_BOX_WET';
    }
    if (b.status === 'SOAKING') {
      return b.metadata?.soakingLocation !== 'BUCKET' && b.metadata?.location !== 'BUCKET';
    }
    return false;
  });
}

/**
 * Determina si el tendedero físico está ocupado.
 * - Solo DRYING que sigue en 'CLOTHESLINE' ocupa el tendedero.
 * - 'TRANSPORT_BOX_DRY', 'READY_TO_FOLD' y 'SOAKING' en cubeta lo dejan libre.
 */
export function isClotheslineOccupied(
  batches: ReadonlyArray<Pick<ReconcilableBatch, 'status' | 'metadata'>>
): boolean {
  return batches.some(
    (b) => b.status === 'DRYING' && getBatchPhysicalLocation(b) === 'CLOTHESLINE'
  );
}

function toTimestampMs(value: Date | string | number | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function applyCooldown(
  nagging: NaggingDecision,
  nowMs: number,
  notificationsSent: number,
  lastAlertAt: unknown
): NaggingDecision {
  if (!nagging.shouldNotify || notificationsSent <= 0) return nagging;
  if (typeof lastAlertAt !== 'number' || !Number.isFinite(lastAlertAt)) return nagging;
  const cooldownMs = Math.max(1, nagging.repeatIntervalMins || 15) * MS_PER_MINUTE;
  if (nowMs - lastAlertAt < cooldownMs) {
    return { ...nagging, shouldNotify: false };
  }
  return nagging;
}

function formatBatchDisplayName(meta: ReconcilableBatchMetadata): string {
  const code = typeof meta.batchNumber === 'string' && meta.batchNumber.trim() ? meta.batchNumber.trim() : null;
  const label = typeof meta.label === 'string' && meta.label.trim() ? meta.label.trim() : null;
  if (code && label) return `${code} · ${label}`;
  if (label) return label;
  if (code) return code;
  return 'Tu tanda';
}

/**
 * Motor puro de reconciliación de Washy:
 * - WASHING vencida NUNCA salta a READY_TO_FOLD (regla anti-avoidance: la ropa sigue húmeda en el tambor).
 * - Cooldown determinista: impide reenviar avisos antes de repeatIntervalMins (cero spam tras reinicios o ticks).
 * - SOAKING vencido solo notifica si existe expectedSoakFinishAt.
 * - DRYING NUNCA auto-cierra; envía 1 solo aviso amable cuando pasa la hora estimada de secado.
 * - BACKLOG agendado envía 1 solo recordatorio dentro de las primeras 24h desde calendarScheduledAt.
 * - READY_TO_FOLD aplica Auto-Done sin culpa tras autoDoneDaysThreshold días desde dryingFinishedAt.
 */
export function evaluateBatchReconciliation(
  input: EvaluateReconciliationInput
): ReconciliationAction {
  const { batch, nowMs, durationMins, naggingProfile, autoDoneDaysThreshold } = input;
  const meta = batch.metadata ?? {};

  if (batch.status === 'WASHING') {
    const location = getBatchPhysicalLocation(batch);
    const recordedFinish =
      location === 'TRANSPORT_BOX_WET'
        ? (meta.removedFromWasherAt ?? meta.machineFinishedAt ?? meta.expectedMachineFinishAt)
        : (meta.machineFinishedAt ?? meta.expectedMachineFinishAt);
    let expectedFinishMs =
      typeof recordedFinish === 'number' && Number.isFinite(recordedFinish)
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
    const inWetBox = location === 'TRANSPORT_BOX_WET';
    const notificationsSent =
      typeof meta.naggingNotificationsSent === 'number' ? meta.naggingNotificationsSent : 0;
    const rawNagging = getNaggingDecision(naggingProfile, elapsedMins, notificationsSent);
    const localizedNagging: NaggingDecision = inWetBox
      ? {
          ...rawNagging,
          title:
            rawNagging.severity === 'CRITICAL'
              ? 'Ropa húmeda en la caja'
              : 'Ropa esperando en la caja',
          body: `${formatBatchDisplayName(meta)} ya liberó la lavadora, pero sigue húmeda en la caja. Cuélgala pronto para evitar olor a humedad.`,
        }
      : rawNagging;
    const nagging = applyCooldown(localizedNagging, nowMs, notificationsSent, meta.lastReconciliationAlertAt);

    return {
      action: 'NOTIFY_NEEDS_HANGING',
      nextStatus: null,
      machineFinishedAt: expectedFinishMs,
      elapsedMins,
      inWetBox,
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
    const rawNagging = getNaggingDecision(naggingProfile, elapsedMins, notificationsSent);
    const nagging = applyCooldown(rawNagging, nowMs, notificationsSent, meta.lastReconciliationAlertAt);

    return {
      action: 'NOTIFY_SOAK_READY',
      nextStatus: null,
      elapsedMins,
      nagging,
    };
  }

  if (batch.status === 'DRYING') {
    const location = getBatchPhysicalLocation(batch);
    if (location === 'TRANSPORT_BOX_DRY') {
      if (typeof meta.dryBoxAlertSentAt === 'number' && Number.isFinite(meta.dryBoxAlertSentAt)) {
        return { action: 'NONE', nextStatus: null };
      }
      const unloadedMs =
        typeof meta.unloadedFromLineAt === 'number' && Number.isFinite(meta.unloadedFromLineAt)
          ? meta.unloadedFromLineAt
          : null;
      if (unloadedMs === null || nowMs - unloadedMs < 30 * MS_PER_MINUTE) {
        return { action: 'NONE', nextStatus: null };
      }
      const name = formatBatchDisplayName(meta);
      return {
        action: 'NOTIFY_DRY_BOX_READY',
        nextStatus: null,
        title: 'Caja seca lista para subir',
        body: `${name} sigue en la caja de transporte (el tendedero ya está libre). Cuando puedas, súbela al cuarto.`,
      };
    }

    if (typeof meta.dryingAlertSentAt === 'number' && Number.isFinite(meta.dryingAlertSentAt)) {
      return { action: 'NONE', nextStatus: null };
    }
    if (typeof meta.dryingStartedAt !== 'number' || !Number.isFinite(meta.dryingStartedAt)) {
      return { action: 'NONE', nextStatus: null };
    }
    const estMins =
      typeof meta.estimatedDryingMins === 'number' && Number.isFinite(meta.estimatedDryingMins)
        ? meta.estimatedDryingMins
        : 240;
    const expectedDryMs = meta.dryingStartedAt + estMins * MS_PER_MINUTE;
    if (nowMs < expectedDryMs) {
      return { action: 'NONE', nextStatus: null };
    }

    const name = formatBatchDisplayName(meta);
    return {
      action: 'NOTIFY_DRYING_READY',
      nextStatus: null,
      title: 'Ropa lista en el tendedero',
      body: `${name} ya cumplió su tiempo estimado de secado. Cuando puedas, descuélgala para liberar el espacio.`,
    };
  }

  if (batch.status === 'BACKLOG') {
    if (
      typeof meta.scheduledReminderSentAt === 'number' &&
      Number.isFinite(meta.scheduledReminderSentAt)
    ) {
      return { action: 'NONE', nextStatus: null };
    }
    const scheduledMs = toTimestampMs(meta.calendarScheduledAt);
    if (scheduledMs === null || nowMs < scheduledMs || nowMs - scheduledMs > MS_PER_DAY) {
      return { action: 'NONE', nextStatus: null };
    }

    const name = formatBatchDisplayName(meta);
    return {
      action: 'NOTIFY_SCHEDULED_REMINDER',
      nextStatus: null,
      title: 'Tanda agendada para ahora',
      body: `${name} estaba programada para este momento. Ábrela solo si hoy tienes energía.`,
      scheduledAtMs: scheduledMs,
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
