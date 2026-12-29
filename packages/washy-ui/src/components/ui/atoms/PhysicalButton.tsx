import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../shared/theme/tokens';

export type PhysicalButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type PhysicalButtonSize = 'default' | 'compact';

export interface PhysicalButtonProps {
  label: string;
  onPress: () => void;
  variant?: PhysicalButtonVariant;
  size?: PhysicalButtonSize;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: ViewStyle;
}

/**
 * PhysicalButton
 * @layer Atom
 * @status stable
 *
 * Botón táctil accesible (Ley de Fitts: >= 64dp default, >= 48dp compact).
 * Máximo 1 variante 'primary' por pantalla (Von Restorff).
 * Variante 'ghost' reservada para salidas sin culpa ni castigo visual.
 */
export function PhysicalButton({
  label,
  onPress,
  variant = 'primary',
  size = 'default',
  disabled = false,
  loading = false,
  icon,
  accessibilityLabel,
  accessibilityHint,
  style,
}: PhysicalButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const getPalette = (pressed: boolean) => {
    if (disabled) {
      return {
        bg: colors.disabledBg,
        border: colors.disabledBorder,
        ink: colors.disabledInk,
      };
    }
    switch (variant) {
      case 'primary':
        return {
          bg: pressed ? colors.primaryHover : colors.primary,
          border: pressed ? colors.primaryHover : colors.primary,
          ink: colors.onPrimary,
        };
      case 'secondary':
        return {
          bg: pressed ? colors.surfaceElevated : colors.surface,
          border: colors.borderInteractive,
          ink: colors.ink,
        };
      case 'ghost':
        return {
          bg: pressed ? colors.surfaceElevated : 'transparent',
          border: 'transparent',
          ink: colors.muted,
        };
      case 'danger':
        return {
          bg: colors.danger,
          border: colors.danger,
          ink: colors.onDanger,
        };
      default:
        return {
          bg: colors.primary,
          border: colors.primary,
          ink: colors.onPrimary,
        };
    }
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => {
        const palette = getPalette(pressed);
        return [
          styles.base,
          size === 'compact' ? styles.compact : styles.defaultSize,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
          },
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const palette = getPalette(pressed);
        return loading ? (
          <ActivityIndicator color={palette.ink} />
        ) : (
          <>
            {icon}
            <Text
              style={[
                size === 'compact' ? typography.label : typography.section,
                styles.label,
                { color: palette.ink },
              ]}
            >
              {label}
            </Text>
          </>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  defaultSize: {
    minHeight: layout.primaryCtaMinHeight,
    paddingVertical: spacing.lg,
  },
  compact: {
    minHeight: layout.compactCtaMinHeight,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  label: {
    textAlign: 'center',
    flexShrink: 1,
  },
});
