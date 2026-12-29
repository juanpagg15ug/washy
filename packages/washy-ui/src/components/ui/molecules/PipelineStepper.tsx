import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { radius, spacing, typography } from '../../../shared/theme/tokens';

export interface PipelineStepperProps {
  currentStep: number;
  totalSteps: number;
  stepLabel: string;
  style?: ViewStyle;
}

/**
 * PipelineStepper
 * @layer Molecule
 * @status stable
 *
 * Progreso legible del ritual (ej. "Paso 2 de 5 · Preparar").
 * Sustituye identificadores técnicos como "TANDA #UUID".
 */
export function PipelineStepper({
  currentStep,
  totalSteps,
  stepLabel,
  style,
}: PipelineStepperProps) {
  const { colors } = useTheme();
  const safeTotal = Math.max(1, totalSteps);
  const clampedStep = Math.min(Math.max(1, currentStep), safeTotal);

  return (
    <View
      style={[styles.container, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: safeTotal, now: clampedStep }}
      accessibilityLabel={`Paso ${clampedStep} de ${safeTotal}: ${stepLabel}`}
    >
      <View style={styles.headerRow}>
        <Text style={[typography.meta, styles.counter, { color: colors.muted }]}>
          Paso {clampedStep} de {safeTotal}
        </Text>
        <Text style={[typography.label, { color: colors.ink }]}>{stepLabel}</Text>
      </View>
      <View style={styles.trackRow}>
        {Array.from({ length: safeTotal }).map((_, index) => {
          const isActive = index < clampedStep;
          return (
            <View
              key={index}
              style={[
                styles.segment,
                {
                  backgroundColor: isActive ? colors.accent : colors.borderSubtle,
                },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  counter: {
    fontVariant: ['tabular-nums'],
  },
  trackRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: radius.full,
  },
});
