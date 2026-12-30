import { describe, expect, it } from 'vitest';
import {
  formatBatchRailLabel,
  formatBatchStatusLabel,
  formatCategoryPlainName,
  formatClockTime,
  formatCycleTypeLabel,
  formatHourDecimal,
  formatNaggingProfileLabel,
  formatRitualStepLabel,
  formatWaterTempLabel,
} from '../../../washy-ui/src/shared/lib/plainLanguage';
import { getSuggestedClosureGoal } from '../../../washy-ui/src/features/ritual/types';

describe('Contratos puros de UI y lenguaje claro (ISO 24495-1)', () => {
  it('mapea nombres de categoría a español y limpia emojis heredados', () => {
    expect(formatCategoryPlainName('Soft (Algodón)')).toBe('Ropa suave');
    expect(formatCategoryPlainName('⚡ Tech (Gym)')).toBe('Ropa deportiva');
    expect(formatCategoryPlainName('Armor')).toBe('Ropa resistente');
    expect(formatCategoryPlainName('Delicate')).toBe('Ropa delicada');
    expect(formatCategoryPlainName('Opción segura (Delicado)')).toBe('Opción segura (Delicado)');
  });

  it('formatea estados y espacios físicos sin jerga ni prefijo "Carril:"', () => {
    expect(formatBatchStatusLabel('WASHING', true)).toBe('Por colgar');
    expect(formatBatchStatusLabel('WASHING', true, 'TRANSPORT_BOX_WET')).toBe('En caja húmeda');
    expect(formatBatchStatusLabel('WASHING', false)).toBe('Lavando');
    expect(formatBatchStatusLabel('BACKLOG')).toBe('En espera');
    expect(formatBatchStatusLabel('SOAKING')).toBe('En remojo');
    expect(formatBatchStatusLabel('DRYING')).toBe('Secándose');
    expect(formatBatchStatusLabel('DRYING', false, 'TRANSPORT_BOX_DRY')).toBe('Por subir');
    expect(formatBatchStatusLabel('READY_TO_FOLD')).toBe('En el cuarto');
    expect(formatBatchStatusLabel('DONE')).toBe('Cerrada');

    expect(formatBatchRailLabel('WASHING')).toBe('En lavadora');
    expect(formatBatchRailLabel('WASHING', undefined, 'TRANSPORT_BOX_WET')).toBe('En caja húmeda');
    expect(formatBatchRailLabel('SOAKING', 'BUCKET')).toBe('En cubeta');
    expect(formatBatchRailLabel('SOAKING', 'WASHER')).toBe('En lavadora');
    expect(formatBatchRailLabel('DRYING')).toBe('En tendedero');
    expect(formatBatchRailLabel('DRYING', undefined, 'TRANSPORT_BOX_DRY')).toBe('En caja seca');
    expect(formatBatchRailLabel('READY_TO_FOLD')).toBe('En el cuarto');
    expect(formatBatchRailLabel('BACKLOG')).toBe('En espera');
    expect(formatBatchRailLabel('DONE')).toBe('Cerrada');
  });

  it('formatea pasos del ritual, temperaturas, ciclos, perfiles y horas inválidas', () => {
    expect(formatRitualStepLabel('TIME_CHECK')).toBe('Paso 1 · Energía');
    expect(formatRitualStepLabel('TRANSPORT_TO_WASHER')).toBe('Paso 4 · Llevar a lavadora');
    expect(formatRitualStepLabel('LOAD_WASHER')).toBe('Paso 5 · Cargar y encender');
    expect(formatRitualStepLabel('HANGING')).toBe('Por colgar');
    expect(formatRitualStepLabel(undefined)).toBe('Por iniciar');

    expect(formatWaterTempLabel('COLD')).toBe('Agua fría');
    expect(formatWaterTempLabel('WARM')).toBe('Agua tibia');
    expect(formatWaterTempLabel('HOT')).toBe('Agua caliente');

    expect(formatCycleTypeLabel('EXPRESS')).toBe('Ciclo rápido');
    expect(formatCycleTypeLabel('DELICATE')).toBe('Ciclo delicado');
    expect(formatCycleTypeLabel('NORMAL')).toBe('Ciclo normal');
    expect(formatCycleTypeLabel('HEAVY')).toBe('Ciclo pesado');

    expect(formatNaggingProfileLabel('SOFT').title).toBe('Suave');
    expect(formatNaggingProfileLabel('MEDIUM').title).toBe('Equilibrado');
    expect(formatNaggingProfileLabel('HARD').title).toBe('Firme');

    expect(formatClockTime(new Date('invalid'))).toBe('--:--');
    expect(formatHourDecimal(18.5)).toMatch(/18:30|06:30|6:30/);
  });

  it('sugiere meta de cierre elástico según energía sin culpa', () => {
    expect(getSuggestedClosureGoal('LOW')).toBe('MINI');
    expect(getSuggestedClosureGoal('MEDIUM')).toBe('PLUS');
    expect(getSuggestedClosureGoal('HIGH')).toBe('ELITE');
    expect(getSuggestedClosureGoal(undefined)).toBe('PLUS');
  });
});
