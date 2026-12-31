import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { ChevronRight } from 'lucide-react';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography } from '../../../shared/theme/tokens';
import { StatusPill, type StatusPillTone } from '../atoms/StatusPill';

export interface ActiveWipCardProps {
  bayLabel: string;
  statusLabel: string;
  tone?: StatusPillTone;
  categoryLabel?: string;
  clockLabel?: string;
  occupied: boolean;
  stacked?: boolean;
  icon: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
}

/**
 * ActiveWipCard
 * @layer Molecule
 * @status stable
 *
 * Representa un espacio físico real de la casa (Lavadora o Tendedero).
 * No compite como botón primario blanco (Von Restorff).
 */
export function ActiveWipCard({
  bayLabel,
  statusLabel,
  tone = 'neutral',
  categoryLabel,
  clockLabel,
  occupied,
  stacked = false,
  icon,
  onPress,
  style,
}: ActiveWipCardProps) {
  const { colors } = useTheme();

  const cardContent = (
    <>
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: occupied ? colors.surfaceElevated : colors.canvas,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          {icon}
        </View>
        {occupied && onPress ? (
          <ChevronRight
            size={iconTokens.md}
            color={colors.muted}
            strokeWidth={iconTokens.strokeWidth}
          />
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={[typography.label, { color: colors.ink }]}>{bayLabel}</Text>
        <StatusPill label={statusLabel} tone={tone} />
        {categoryLabel ? (
          <Text style={[typography.meta, { color: colors.muted }]} numberOfLines={1}>
            {categoryLabel}
          </Text>
        ) : null}
        {clockLabel ? (
          <Text style={[typography.label, styles.tabular, { color: colors.ink }]}>
            {clockLabel}
          </Text>
        ) : null}
      </View>
    </>
  );

  if (occupied && onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${bayLabel}: ${statusLabel}${categoryLabel ? `, ${categoryLabel}` : ''}${clockLabel ? `, ${clockLabel}` : ''}`}
        accessibilityHint="Abre esta tanda para ver el siguiente paso"
        style={({ pressed }) => [
          styles.card,
          !stacked && styles.cardInRail,
          {
            minHeight: layout.hitboxMin * 2.5,
            backgroundColor: pressed ? colors.surfaceElevated : colors.surface,
            borderColor: colors.borderInteractive,
          },
          style,
        ]}
      >
        {cardContent}
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.card,
        !stacked && styles.cardInRail,
        {
          minHeight: occupied ? layout.hitboxMin * 2.5 : layout.hitboxMin * 2,
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
        },
        style,
      ]}
    >
      {cardContent}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardInRail: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: spacing.xs,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
    marginTop: spacing.xs,
  },
});
