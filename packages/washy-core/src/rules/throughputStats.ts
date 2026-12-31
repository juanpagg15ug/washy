export interface ThroughputBatchMetadata {
  categoryId?: string;
  categoryName?: string;
  machineId?: string;
  washStartedAt?: number;
  machineFinishedAt?: number;
  actualWashMins?: number;
  washExtendedMins?: number;
  washExtensionCount?: number;
  humanFrictionHangingMins?: number;
  realDryingMinutes?: number;
  isAnomalyFiltered?: boolean;
  humanFrictionFoldingMins?: number;
  dryingFinishedAt?: number;
  foldingCompletedAt?: number;
  [key: string]: unknown;
}

export interface ThroughputBatchLike {
  id: string;
  status: string;
  metadata?: ThroughputBatchMetadata | null;
}

export interface RobustStats {
  count: number;
  median: number | null;
  p75: number | null;
  min: number | null;
  max: number | null;
}

export interface BatchCycleMetrics {
  washMins: number | null;
  hangingFrictionMins: number | null;
  dryingMins: number | null;
  foldingMins: number | null;
  totalLeadTimeMins: number | null;
}

export interface WashDurationEstimate {
  estimatedMins: number;
  sampleCount: number;
  medianMins: number | null;
  p75Mins: number | null;
  source: 'historical' | 'default';
}

const MS_PER_MIN = 60 * 1000;
const MIN_VALID_WASH_MINS = 5;
const MAX_VALID_WASH_MINS = 240;
const MAX_VALID_FRICTION_MINS = 24 * 60;
const MAX_VALID_DRYING_MINS = 24 * 60;
const DEFAULT_MIN_SAMPLES = 3;

function percentile(sorted: readonly number[], p: number): number {
  const index = (sorted.length - 1) * p;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (index - lo);
}

/**
 * Calcula estadísticas robustas (mediana y percentil 75) para que una tanda
 * olvidada no distorsione el promedio de duración real.
 */
export function computeRobustStats(values: ReadonlyArray<number>): RobustStats {
  const clean = values
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);

  if (clean.length === 0) {
    return { count: 0, median: null, p75: null, min: null, max: null };
  }

  return {
    count: clean.length,
    median: Math.round(percentile(clean, 0.5)),
    p75: Math.round(percentile(clean, 0.75)),
    min: Math.round(clean[0]!),
    max: Math.round(clean[clean.length - 1]!),
  };
}

/**
 * Extrae tiempos de ciclo reales de una tanda filtrando anomalías obvias.
 */
export function computeBatchCycleMetrics(batch: ThroughputBatchLike): BatchCycleMetrics {
  const meta = batch.metadata ?? {};

  let washMins: number | null = null;
  if (
    typeof meta.actualWashMins === 'number' &&
    Number.isFinite(meta.actualWashMins) &&
    meta.actualWashMins >= MIN_VALID_WASH_MINS &&
    meta.actualWashMins <= MAX_VALID_WASH_MINS
  ) {
    washMins = Math.round(meta.actualWashMins);
  } else if (
    typeof meta.washStartedAt === 'number' &&
    Number.isFinite(meta.washStartedAt) &&
    typeof meta.machineFinishedAt === 'number' &&
    Number.isFinite(meta.machineFinishedAt) &&
    meta.machineFinishedAt > meta.washStartedAt
  ) {
    const raw = (meta.machineFinishedAt - meta.washStartedAt) / MS_PER_MIN;
    if (raw >= MIN_VALID_WASH_MINS && raw <= MAX_VALID_WASH_MINS) {
      washMins = Math.round(raw);
    }
  }

  const hangingFrictionMins =
    typeof meta.humanFrictionHangingMins === 'number' &&
    Number.isFinite(meta.humanFrictionHangingMins) &&
    meta.humanFrictionHangingMins >= 0 &&
    meta.humanFrictionHangingMins <= MAX_VALID_FRICTION_MINS
      ? Math.round(meta.humanFrictionHangingMins)
      : null;

  const dryingMins =
    meta.isAnomalyFiltered !== true &&
    typeof meta.realDryingMinutes === 'number' &&
    Number.isFinite(meta.realDryingMinutes) &&
    meta.realDryingMinutes >= 30 &&
    meta.realDryingMinutes <= MAX_VALID_DRYING_MINS
      ? Math.round(meta.realDryingMinutes)
      : null;

  const foldingMins =
    typeof meta.humanFrictionFoldingMins === 'number' &&
    Number.isFinite(meta.humanFrictionFoldingMins) &&
    meta.humanFrictionFoldingMins >= 0 &&
    meta.humanFrictionFoldingMins <= MAX_VALID_FRICTION_MINS
      ? Math.round(meta.humanFrictionFoldingMins)
      : null;

  let totalLeadTimeMins: number | null = null;
  if (
    typeof meta.washStartedAt === 'number' &&
    Number.isFinite(meta.washStartedAt) &&
    typeof meta.foldingCompletedAt === 'number' &&
    Number.isFinite(meta.foldingCompletedAt) &&
    meta.foldingCompletedAt > meta.washStartedAt
  ) {
    const raw = (meta.foldingCompletedAt - meta.washStartedAt) / MS_PER_MIN;
    if (raw <= 7 * 24 * 60) {
      totalLeadTimeMins = Math.round(raw);
    }
  }

  return {
    washMins,
    hangingFrictionMins,
    dryingMins,
    foldingMins,
    totalLeadTimeMins,
  };
}

/**
 * Estima la duración real de lavado para una categoría usando el P75 histórico
 * (redondeado a múltiplos de 5 min) cuando existen al menos minSamples tandas válidas.
 */
export function estimateWashDurationMins(input: {
  batches: ReadonlyArray<ThroughputBatchLike>;
  categoryId?: string;
  categoryName?: string;
  machineId?: string;
  fallbackMins: number;
  minSamples?: number;
}): WashDurationEstimate {
  const {
    batches,
    categoryId,
    categoryName,
    machineId,
    fallbackMins,
    minSamples = DEFAULT_MIN_SAMPLES,
  } = input;

  const normalizedName = categoryName?.trim().toLowerCase();
  const targetMachineId = machineId?.trim() || 'default';
  const samples: number[] = [];

  for (const batch of batches) {
    const meta = batch.metadata ?? {};
    const batchMachineId = meta.machineId?.trim() || 'default';
    if (batchMachineId !== targetMachineId) continue;
    if (categoryId && meta.categoryId !== categoryId) continue;
    if (!categoryId && normalizedName && meta.categoryName?.trim().toLowerCase() !== normalizedName) {
      continue;
    }
    const metrics = computeBatchCycleMetrics(batch);
    if (metrics.washMins !== null) {
      samples.push(metrics.washMins);
    }
  }

  const stats = computeRobustStats(samples);
  if (stats.count < minSamples || stats.p75 === null) {
    return {
      estimatedMins: Math.max(10, Math.round(fallbackMins)),
      sampleCount: stats.count,
      medianMins: stats.median,
      p75Mins: stats.p75,
      source: 'default',
    };
  }

  const roundedP75 = Math.max(10, Math.min(180, Math.round(stats.p75 / 5) * 5));
  return {
    estimatedMins: roundedP75,
    sampleCount: stats.count,
    medianMins: stats.median,
    p75Mins: stats.p75,
    source: 'historical',
  };
}
