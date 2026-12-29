import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Check } from 'lucide-react';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography } from '../../../shared/theme/tokens';

export interface CategoryCardProps {
  title: string;
  subtitle?: string;
  meta?: string;
  icon?: React.ReactNode;
  selected?: boolean;
  onPress: () => void;
  accessibilityRole?: 'radio' | 'button';
  style?: ViewStyle;
}

/**
 * CategoryCard
 * @layer Molecule
 * @status stable
 *
 * Tarjeta seleccionable de igual peso visual para categorías, energía y metas
 * (sin sesgar opciones ni usar colores punitivos).
 */
export function CategoryCard({
  title,
  subtitle,
  meta,
  icon,
  selected = false,
  onPress,
  accessibilityRole = 'radio',
  style,
}: CategoryCardProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityRole === 'radio' ? { checked: selected } : undefined}
      aria-checked={accessibilityRole === 'radio' ? selected : undefined}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: selected
            ? colors.surfaceElevated
            : pressed
              ? colors.surfaceElevated
              : colors.surface,
          borderColor: selected ? colors.accent : colors.borderInteractive,
          borderWidth: selected ? 2 : 1,
        },
        style,
      ]}
    >
      {icon ? (
        <View
          style={[
            styles.iconWrap,
            {
              backgroundColor: selected ? colors.accent : colors.canvas,
              borderColor: selected ? colors.accent : colors.borderSubtle,
            },
          ]}
        >
          {icon}
        </View>
      ) : null}

      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={[typography.section, styles.title, { color: colors.ink }]}>
            {title}
          </Text>
          {meta ? (
            <Text style={[typography.meta, styles.meta, { color: colors.muted }]}>
              {meta}
            </Text>
          ) : null}
        </View>
        {subtitle ? (
          <Text style={[typography.body, { color: colors.muted }]}>{subtitle}</Text>
        ) : null}
      </View>

      {selected ? (
        <View style={[styles.checkCircle, { backgroundColor: colors.accent }]}>
          <Check
            size={iconTokens.sm}
            color={colors.onAccent}
            strokeWidth={2.25}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: layout.primaryCtaMinHeight,
    borderRadius: radius.lg,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  title: {
    flexShrink: 1,
  },
  meta: {
    fontVariant: ['tabular-nums'],
  },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
