import React from 'react';
import { Pressable, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { layout, radius } from '../../../shared/theme/tokens';

export interface IconButtonProps {
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  variant?: 'surface' | 'ghost';
  disabled?: boolean;
  style?: ViewStyle;
}

/**
 * IconButton
 * @layer Atom
 * @status stable
 *
 * Botón de icono con hitbox mínimo garantizado de 48×48dp (Ley de Fitts)
 * y etiqueta accesible obligatoria.
 */
export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  variant = 'surface',
  disabled = false,
  style,
}: IconButtonProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: disabled
            ? variant === 'ghost'
              ? 'transparent'
              : colors.disabledBg
            : variant === 'ghost'
              ? pressed
                ? colors.surfaceElevated
                : 'transparent'
              : pressed
                ? colors.surfaceElevated
                : colors.surface,
          borderColor:
            variant === 'ghost'
              ? 'transparent'
              : disabled
                ? colors.disabledBorder
                : colors.borderInteractive,
          borderWidth: variant === 'ghost' ? 0 : 1,
        },
        style,
      ]}
    >
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minWidth: layout.hitboxMin,
    minHeight: layout.hitboxMin,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
