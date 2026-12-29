import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Droplets, Wind } from 'lucide-react';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { iconTokens, spacing, typography } from '../../../shared/theme/tokens';
import { ActiveWipCard } from '../molecules/ActiveWipCard';
import { StatusPill, type StatusPillTone } from '../atoms/StatusPill';

export interface ApplianceSlotState {
  statusLabel: string;
  tone: StatusPillTone;
  occupied: boolean;
  categoryLabel?: string;
  clockLabel?: string;
  onPress?: () => void;
}

export interface ApplianceSlotRailProps {
  washer: ApplianceSlotState;
  line: ApplianceSlotState;
  activeCount?: number;
  maxSlots?: number;
  style?: ViewStyle;
}

/**
 * ApplianceSlotRail (Signature Move #2 — 2 Espacios Reales)
 * @layer Organism
 * @status stable
 *
 * Refleja los 2 espacios físicos del hogar (Lavadora y Tendedero)
 * y la capacidad activa en lenguaje claro (cero jerga "WIP").
 */
export function ApplianceSlotRail({
  washer,
  line,
  activeCount,
  maxSlots = 2,
  style,
}: ApplianceSlotRailProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const isSideBySide = width >= 360;

  return (
    <View style={[styles.wrapper, style]}>
      {typeof activeCount === 'number' ? (
        <View style={styles.headerRow}>
          <Text style={[typography.label, { color: colors.muted }]}>
            Espacios activos
          </Text>
          <StatusPill
            label={`${activeCount} de ${maxSlots} en uso`}
            tone={activeCount >= maxSlots ? 'caution' : 'neutral'}
          />
        </View>
      ) : null}

      <View style={isSideBySide ? styles.row : styles.column}>
        <ActiveWipCard
          bayLabel="Lavadora"
          statusLabel={washer.statusLabel}
          tone={washer.tone}
          occupied={washer.occupied}
          categoryLabel={washer.categoryLabel}
          clockLabel={washer.clockLabel}
          onPress={washer.onPress}
          icon={
            <Droplets
              size={iconTokens.md}
              color={washer.occupied ? colors.accent : colors.muted}
              strokeWidth={iconTokens.strokeWidth}
            />
          }
        />
        <ActiveWipCard
          bayLabel="Tendedero"
          statusLabel={line.statusLabel}
          tone={line.tone}
          occupied={line.occupied}
          categoryLabel={line.categoryLabel}
          clockLabel={line.clockLabel}
          onPress={line.onPress}
          icon={
            <Wind
              size={iconTokens.md}
              color={line.occupied ? colors.accent : colors.muted}
              strokeWidth={iconTokens.strokeWidth}
            />
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  column: {
    flexDirection: 'column',
    gap: spacing.md,
  },
});
