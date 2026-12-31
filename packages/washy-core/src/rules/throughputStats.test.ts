import { describe, expect, it } from 'vitest';
import {
  computeBatchCycleMetrics,
  computeRobustStats,
  estimateWashDurationMins,
  type ThroughputBatchLike,
} from './throughputStats';

const MIN = 60 * 1000;

describe('Throughput & Adaptive Duration Stats (Washy Core)', () => {
  it('calcula mediana y P75 robustos ante valores extremos', () => {
    const stats = computeRobustStats([42, 45, 48, 46, 50]);
    expect(stats.count).toBe(5);
    expect(stats.median).toBe(46);
    expect(stats.p75).toBe(48);
    expect(stats.min).toBe(42);
    expect(stats.max).toBe(50);

    expect(computeRobustStats([])).toEqual({
      count: 0,
      median: null,
      p75: null,
      min: null,
      max: null,
    });
  });

  it('extrae métricas reales de ciclo por etapa filtrando anomalías', () => {
    const base = Date.now() - 10 * 60 * MIN;
    const valid = computeBatchCycleMetrics({
      id: 'b-1',
      status: 'DONE',
      metadata: {
        washStartedAt: base,
        machineFinishedAt: base + 52 * MIN,
        humanFrictionHangingMins: 14,
        realDryingMinutes: 210,
        isAnomalyFiltered: false,
        humanFrictionFoldingMins: 18,
      },
    });
    expect(valid).toEqual({
      washMins: 52,
      hangingFrictionMins: 14,
      dryingMins: 210,
      foldingMins: 18,
      totalLeadTimeMins: null,
    });

    const outlier = computeBatchCycleMetrics({
      id: 'b-2',
      status: 'DONE',
      metadata: {
        washStartedAt: base,
        machineFinishedAt: base + 2 * MIN, // demasiado corto -> anomalía
        realDryingMinutes: 900,
        isAnomalyFiltered: true,
        humanFrictionHangingMins: 1500, // > 24h -> anomalía
      },
    });
    expect(outlier.washMins).toBeNull();
    expect(outlier.dryingMins).toBeNull();
    expect(outlier.hangingFrictionMins).toBeNull();
  });

  it('usa el fallback determinista si hay menos de 3 muestras históricas por categoría', () => {
    const base = Date.now() - 200 * MIN;
    const history: ThroughputBatchLike[] = [
      {
        id: '1',
        status: 'DONE',
        metadata: { categoryId: 'soft', washStartedAt: base, machineFinishedAt: base + 50 * MIN },
      },
      {
        id: '2',
        status: 'DONE',
        metadata: { categoryId: 'soft', washStartedAt: base, machineFinishedAt: base + 55 * MIN },
      },
    ];
    const est = estimateWashDurationMins({
      batches: history,
      categoryId: 'soft',
      fallbackMins: 30,
    });
    expect(est.source).toBe('default');
    expect(est.estimatedMins).toBe(30);
    expect(est.sampleCount).toBe(2);
  });

  it('usa el P75 redondeado a múltiplos de 5 min cuando hay >= 3 tandas válidas', () => {
    const base = Date.now() - 300 * MIN;
    const history: ThroughputBatchLike[] = [
      {
        id: '1',
        status: 'DONE',
        metadata: { categoryId: 'armor', washStartedAt: base, actualWashMins: 52 },
      },
      {
        id: '2',
        status: 'DONE',
        metadata: { categoryId: 'armor', washStartedAt: base, actualWashMins: 56 },
      },
      {
        id: '3',
        status: 'DONE',
        metadata: { categoryId: 'armor', washStartedAt: base, actualWashMins: 61 },
      },
      {
        id: '4',
        status: 'DONE',
        metadata: { categoryId: 'armor', washStartedAt: base, actualWashMins: 58 },
      },
      // Otra categoría que NO debe contaminar
      {
        id: '5',
        status: 'DONE',
        metadata: { categoryId: 'tech', washStartedAt: base, actualWashMins: 25 },
      },
      // Anomalía que NO debe contaminar
      {
        id: '6',
        status: 'DONE',
        metadata: { categoryId: 'armor', washStartedAt: base, actualWashMins: 400 },
      },
    ];
    const est = estimateWashDurationMins({
      batches: history,
      categoryId: 'armor',
      fallbackMins: 45,
    });
    expect(est.source).toBe('historical');
    expect(est.sampleCount).toBe(4);
    expect(est.medianMins).toBe(57);
    expect(est.estimatedMins).toBe(60); // P75 ≈ 58.75 -> redondeado al múltiplo de 5 más cercano
  });

  it('separa historiales por machineId para no mezclar lavadora vieja con lavadora nueva', () => {
    const base = Date.now() - 300 * MIN;
    const history: ThroughputBatchLike[] = [
      // Tu lavadora habitual (sin machineId => 'default')
      { id: 'old-1', status: 'DONE', metadata: { categoryId: 'soft', washStartedAt: base, actualWashMins: 55 } },
      { id: 'old-2', status: 'DONE', metadata: { categoryId: 'soft', washStartedAt: base, actualWashMins: 58 } },
      { id: 'old-3', status: 'DONE', metadata: { categoryId: 'soft', washStartedAt: base, actualWashMins: 60 } },
      // Lavadora nueva de tu hermano ('brother') — aún solo 1 muestra
      { id: 'new-1', status: 'DONE', metadata: { categoryId: 'soft', machineId: 'brother', washStartedAt: base, actualWashMins: 28 } },
    ];

    const oldEst = estimateWashDurationMins({
      batches: history,
      categoryId: 'soft',
      fallbackMins: 30,
    });
    expect(oldEst.source).toBe('historical');
    expect(oldEst.estimatedMins).toBe(60);

    const newEst = estimateWashDurationMins({
      batches: history,
      categoryId: 'soft',
      machineId: 'brother',
      fallbackMins: 30,
    });
    expect(newEst.source).toBe('default');
    expect(newEst.sampleCount).toBe(1);
    expect(newEst.estimatedMins).toBe(30);
  });
});
