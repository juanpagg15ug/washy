import { describe, it, expect } from 'vitest';
import {
  formatBatchNumber,
  getNextBatchNumber,
  parseBatchSequence,
  resolveBatchNumber,
} from './batchNumber';

describe('Batch Numbering (Washy Core)', () => {
  it('formatea y parsea folios secuenciales T-NNN correctamente', () => {
    expect(formatBatchNumber(1)).toBe('T-001');
    expect(formatBatchNumber(42)).toBe('T-042');
    expect(formatBatchNumber(1234)).toBe('T-1234');
    expect(parseBatchSequence('T-007')).toBe(7);
    expect(parseBatchSequence('invalid')).toBeNull();
  });

  it('calcula el siguiente folio usando el mayor entre batchSeq, batchNumber y total', () => {
    expect(getNextBatchNumber([])).toEqual({ batchSeq: 1, batchNumber: 'T-001' });

    const next = getNextBatchNumber([
      { metadata: { batchSeq: 2, batchNumber: 'T-002' } },
      { metadata: { batchNumber: 'T-009' } },
      { metadata: null },
    ]);
    expect(next).toEqual({ batchSeq: 10, batchNumber: 'T-010' });
  });

  it('respeta folios persistidos cuando existen', () => {
    const result = resolveBatchNumber(
      { id: 'abc', createdAt: new Date('2026-01-01'), metadata: { batchSeq: 5, batchNumber: 'T-005' } },
      [{ id: 'abc', createdAt: new Date('2026-01-01'), metadata: { batchSeq: 5, batchNumber: 'T-005' } }]
    );
    expect(result).toBe('T-005');
  });

  it('asigna folios cronológicos estables a tandas previas sin folio', () => {
    const b1 = { id: 'b1', createdAt: new Date('2026-09-01T10:00:00Z'), metadata: null };
    const b2 = { id: 'b2', createdAt: new Date('2026-09-02T10:00:00Z'), metadata: null };
    const b3 = { id: 'b3', createdAt: new Date('2026-09-03T10:00:00Z'), metadata: null };

    expect(resolveBatchNumber(b1, [b3, b1, b2])).toBe('T-001');
    expect(resolveBatchNumber(b2, [b3, b1, b2])).toBe('T-002');
    expect(resolveBatchNumber(b3, [b3, b1, b2])).toBe('T-003');
  });
});
