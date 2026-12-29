export interface BatchNumberMeta {
  batchSeq?: number;
  batchNumber?: string;
}

export interface NumberableBatch {
  id: string;
  createdAt?: Date | string | number;
  metadata?: BatchNumberMeta | null;
}

/**
 * Formatea un folio secuencial legible para humanos (T-001, T-002, ...).
 * Reemplaza hashes técnicos UUID en toda la interfaz.
 */
export function formatBatchNumber(seq: number): string {
  const safeSeq = Math.max(1, Math.floor(Number.isFinite(seq) ? seq : 1));
  return `T-${String(safeSeq).padStart(3, '0')}`;
}

/**
 * Extrae el entero secuencial de un folio "T-001".
 */
export function parseBatchSequence(batchNumber?: string): number | null {
  if (!batchNumber) return null;
  const match = batchNumber.trim().match(/^T-(\d+)$/i);
  if (!match || !match[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Calcula el siguiente folio secuencial disponible sin migración de esquema.
 */
export function getNextBatchNumber(
  existingBatches: ReadonlyArray<Pick<NumberableBatch, 'metadata'>>
): { batchSeq: number; batchNumber: string } {
  let maxSeq = existingBatches.length;

  for (const batch of existingBatches) {
    const meta = batch.metadata;
    if (!meta) continue;
    if (typeof meta.batchSeq === 'number' && Number.isFinite(meta.batchSeq)) {
      maxSeq = Math.max(maxSeq, Math.floor(meta.batchSeq));
    }
    const parsed = parseBatchSequence(meta.batchNumber);
    if (parsed !== null) {
      maxSeq = Math.max(maxSeq, parsed);
    }
  }

  const nextSeq = maxSeq + 1;
  return {
    batchSeq: nextSeq,
    batchNumber: formatBatchNumber(nextSeq),
  };
}

function getTimeMs(value?: Date | string | number): number {
  if (value === undefined || value === null) return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Resuelve el folio legible de una tanda existente:
 * - Usa metadata.batchNumber / metadata.batchSeq si ya existe.
 * - Si es un registro previo sin folio, deriva un número estable según orden cronológico.
 */
export function resolveBatchNumber(
  target: NumberableBatch,
  allBatches: ReadonlyArray<NumberableBatch>
): string {
  const meta = target.metadata;
  if (meta?.batchNumber && parseBatchSequence(meta.batchNumber) !== null) {
    return meta.batchNumber.toUpperCase();
  }
  if (typeof meta?.batchSeq === 'number' && Number.isFinite(meta.batchSeq) && meta.batchSeq > 0) {
    return formatBatchNumber(meta.batchSeq);
  }

  const sorted = [...allBatches].sort((a, b) => {
    const tDiff = getTimeMs(a.createdAt) - getTimeMs(b.createdAt);
    if (tDiff !== 0) return tDiff;
    return a.id.localeCompare(b.id);
  });

  const idx = sorted.findIndex((b) => b.id === target.id);
  return formatBatchNumber(idx >= 0 ? idx + 1 : 1);
}
