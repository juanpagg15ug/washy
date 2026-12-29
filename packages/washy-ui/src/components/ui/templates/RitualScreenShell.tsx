import React from 'react';
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { layout, spacing, typography } from '../../../shared/theme/tokens';

export interface RitualScreenShellProps {
  title: string;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  contentStyle?: ViewStyle;
}

/**
 * RitualScreenShell
 * @layer Template
 * @status stable
 *
 * Lienzo estructural reutilizable (sin datos de dominio hardcodeados):
 * centra contenido en maxWidth 520dp, evita position:absolute en headers
 * y garantiza scroll limpio en móvil pequeño y zoom 200%.
 */
export function RitualScreenShell({
  title,
  leftAction,
  rightAction,
  footer,
  children,
  contentStyle,
}: RitualScreenShellProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: colors.canvas }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.inner}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              {leftAction}
              <Text style={[typography.title, { color: colors.ink }]} accessibilityRole="header">
                {title}
              </Text>
            </View>
            {rightAction ? <View style={styles.headerRight}>{rightAction}</View> : null}
          </View>

          <View style={[styles.body, contentStyle]}>{children}</View>

          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  inner: {
    flex: 1,
    width: '100%',
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center',
    gap: spacing.xl,
  },
  header: {
    minHeight: layout.topbarHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  body: {
    flex: 1,
    gap: spacing.lg,
  },
  footer: {
    gap: spacing.md,
    paddingTop: spacing.md,
  },
});
