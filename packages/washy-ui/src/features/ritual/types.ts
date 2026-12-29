import type { ReconcilableBatchMetadata } from 'washy-core/src/rules/reconciliation';

export type RitualStep =
  | 'TIME_CHECK'
  | 'ANCHOR'
  | 'CLASSIFICATION'
  | 'SOAKING'
  | 'WASHING'
  | 'HANGING'
  | 'DRYING'
  | 'CLOSURE'
  | 'DONE';

export type EnergyLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type ClosureGoal = 'MINI' | 'PLUS' | 'ELITE';
export type SoakingLocation = 'WASHER' | 'BUCKET';

export interface WashyBatchMetadata extends ReconcilableBatchMetadata {
  batchSeq?: number;
  batchNumber?: string;
  label?: string;
  lastStep?: RitualStep;
  energyLevel?: EnergyLevel;
  categoryName?: string;
  categoryId?: string;
  closureGoal?: ClosureGoal;
  machineFinishedAt?: number;
  needsHangingAlert?: boolean;
  soakingLocation?: SoakingLocation;
  foldingStartedAt?: number;
  intentionType?: string;
  calendarScheduledAt?: string | null;
  pendingNotificationId?: string | null;
  safeDefault?: boolean;
  humanFrictionHangingMins?: number;
  humanFrictionFoldingMins?: number;
  realDryingMinutes?: number;
  isAnomalyFiltered?: boolean;
  initiationDelayMins?: number;
  source?: string;
  garmentCategory?: string;
}

export interface CategoryOption {
  id: string;
  name: string;
  defaultWashRuleId: string | null;
  durationMins: number;
}

export function getSuggestedClosureGoal(energy?: EnergyLevel): ClosureGoal {
  if (energy === 'LOW') return 'MINI';
  if (energy === 'HIGH') return 'ELITE';
  return 'PLUS';
}
