import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { iconTokens, radius, spacing, typography } from '../../../shared/theme/tokens';
import { IconButton } from './IconButton';
import { PhysicalButton } from './PhysicalButton';

export type InlineNoticeTone = 'info' | 'success' | 'warning' | 'error';

export interface InlineNoticeProps {
  message: string;
  title?: string;
  tone?: InlineNoticeTone;
  retryLabel?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  style?: ViewStyle;
}

/**
 * InlineNotice
 * @layer Atom
 * @status stable
 *
 * Aviso accesible no bloqueante (sustituye window.alert).
 * Incluye acción opcional de reintento para fallos de red/Turso.
 */
export function InlineNotice({
  message,
  title,
  tone = 'info',
  retryLabel = 'Reintentar',
  onRetry,
  onDismiss,
  style,
}: InlineNoticeProps) {
  const { colors } = useTheme();

  const palette =
    tone === 'success'
      ? {
          bg: colors.statusViableBg,
          border: colors.statusViableBorder,
          ink: colors.statusViableInk,
          Icon: CheckCircle2,
        }
      : tone === 'warning'
        ? {
            bg: colors.statusCautionBg,
            border: colors.statusCautionBorder,
            ink: colors.statusCautionInk,
            Icon: AlertCircle,
          }
        : tone === 'error'
          ? {
              bg: colors.statusAlertBg,
              border: colors.statusAlertBorder,
              ink: colors.statusAlertInk,
              Icon: AlertCircle,
            }
          : {
              bg: colors.surface,
              border: colors.borderInteractive,
              ink: colors.ink,
              Icon: Info,
            };

  const NoticeIcon = palette.Icon;

  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[
        styles.container,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      <View style={styles.row}>
        <NoticeIcon
          size={iconTokens.md}
          color={palette.ink}
          strokeWidth={iconTokens.strokeWidth}
          style={styles.icon}
        />
        <View style={styles.textWrap}>
          {title ? (
            <Text style={[typography.label, { color: palette.ink }]}>{title}</Text>
          ) : null}
          <Text style={[typography.body, styles.message, { color: palette.ink }]}>
            {message}
          </Text>
        </View>
        {onDismiss ? (
          <IconButton
            variant="ghost"
            accessibilityLabel="Cerrar aviso"
            onPress={onDismiss}
            icon={
              <X
                size={iconTokens.sm}
                color={palette.ink}
                strokeWidth={iconTokens.strokeWidth}
              />
            }
          />
        ) : null}
      </View>
      {onRetry ? (
        <View style={styles.retryRow}>
          <PhysicalButton
            label={retryLabel}
            variant="secondary"
            size="compact"
            onPress={onRetry}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  icon: {
    marginTop: 2,
  },
  textWrap: {
    flex: 1,
    gap: spacing.xs,
  },
  message: {
    flexShrink: 1,
  },
  retryRow: {
    alignSelf: 'flex-start',
  },
});
