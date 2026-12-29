import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { radius, spacing, typography } from '../../../shared/theme/tokens';

export type StatusPillTone = 'neutral' | 'viable' | 'caution' | 'alert';

export interface StatusPillProps {
  label: string;
  tone?: StatusPillTone;
  icon?: React.ReactNode;
  style?: ViewStyle;
}

/**
 * StatusPill
 * @layer Atom
 * @status stable
 *
 * Indicador breve Quiet-by-Default: tono neutro en reposo;
 * saturación reservada estrictamente para estado solar, alertas y esperas.
 */
export function StatusPill({
  label,
  tone = 'neutral',
  icon,
  style,
}: StatusPillProps) {
  const { colors } = useTheme();

  const palette =
    tone === 'viable'
      ? {
          bg: colors.statusViableBg,
          border: colors.statusViableBorder,
          ink: colors.statusViableInk,
        }
      : tone === 'caution'
        ? {
            bg: colors.statusCautionBg,
            border: colors.statusCautionBorder,
            ink: colors.statusCautionInk,
          }
        : tone === 'alert'
          ? {
              bg: colors.statusAlertBg,
              border: colors.statusAlertBorder,
              ink: colors.statusAlertInk,
            }
          : {
              bg: colors.surfaceElevated,
              border: colors.borderSubtle,
              ink: colors.ink,
            };

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {icon}
      <Text style={[typography.meta, styles.text, { color: palette.ink }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  text: {
    fontVariant: ['tabular-nums'],
  },
});
