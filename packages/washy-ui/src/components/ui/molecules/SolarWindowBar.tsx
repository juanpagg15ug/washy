import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { AlertTriangle, CloudRain, Moon, Sun } from 'lucide-react';
import type { SemaphoreColor } from 'washy-core/src/rules/semaphore';
import { useTheme } from '../../../shared/theme/ThemeProvider';
import { formatClockTime } from '../../../shared/lib/plainLanguage';
import { iconTokens, radius, spacing, typography } from '../../../shared/theme/tokens';
import { StatusPill } from '../atoms/StatusPill';

export interface SolarWindowBarProps {
  color: SemaphoreColor;
  message: string;
  finishTimeString: string;
  sunsetTimeString: string;
  sunsetHour: number;
  dryingHours: number;
  sunlightHoursRemaining: number;
  rainLikely?: boolean;
  style?: ViewStyle;
}

/**
 * SolarWindowBar (Signature Move #1 — Horizonte de Secado)
 * @layer Molecule
 * @status stable
 *
 * Visualiza de un vistazo la ventana de secado solar frente al atardecer
 * para decidir en < 1.5s sin cálculos mentales (System 1).
 */
export function SolarWindowBar({
  color,
  message,
  finishTimeString,
  sunsetTimeString,
  sunsetHour,
  dryingHours,
  sunlightHoursRemaining,
  rainLikely = false,
  style,
}: SolarWindowBarProps) {
  const { colors } = useTheme();

  const meta =
    color === 'GREEN'
      ? {
          title: 'Buen momento para lavar',
          pill: 'Secado al sol',
          tone: 'viable' as const,
          bg: colors.statusViableBg,
          border: colors.statusViableBorder,
          ink: colors.statusViableInk,
          Icon: Sun,
        }
      : color === 'YELLOW'
        ? {
            title: 'Queda poca luz solar',
            pill: 'Ventana justa',
            tone: 'caution' as const,
            bg: colors.statusCautionBg,
            border: colors.statusCautionBorder,
            ink: colors.statusCautionInk,
            Icon: AlertTriangle,
          }
        : rainLikely
          ? {
              title: 'Lluvia probable hoy',
              pill: 'Secado interior',
              tone: 'alert' as const,
              bg: colors.statusAlertBg,
              border: colors.statusAlertBorder,
              ink: colors.statusAlertInk,
              Icon: CloudRain,
            }
          : {
              title: 'Mejor remojar hoy',
              pill: 'Sin sol útil',
              tone: 'alert' as const,
              bg: colors.statusAlertBg,
              border: colors.statusAlertBorder,
              ink: colors.statusAlertInk,
              Icon: Moon,
            };

  const StatusIcon = meta.Icon;

  // Proporción de la barra respecto al total entre secado y luz restante (acotada 10%–100%)
  const horizonTotal = Math.max(dryingHours, sunlightHoursRemaining, 1);
  const dryRatio = Math.min(1, Math.max(0.18, dryingHours / horizonTotal));
  const sunRatio = Math.min(1, Math.max(0, sunlightHoursRemaining / horizonTotal));

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
        },
        style,
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: meta.bg, borderColor: meta.border }]}>
          <StatusIcon size={iconTokens.lg} color={meta.ink} strokeWidth={iconTokens.strokeWidth} />
        </View>
        <View style={styles.titleBlock}>
          <Text style={[typography.title, { color: colors.ink }]}>{meta.title}</Text>
          <StatusPill label={meta.pill} tone={meta.tone} />
        </View>
      </View>

      <Text style={[typography.body, { color: colors.muted }]}>{message}</Text>

      <View
        style={styles.trackContainer}
        accessibilityLabel={`Duración estimada ${dryingHours} horas. Seca alrededor de las ${finishTimeString}. Atardecer aproximado ${sunsetTimeString}.`}
      >
        <View style={[styles.trackBase, { backgroundColor: colors.surfaceElevated }]}>
          {sunRatio > 0 && !rainLikely ? (
            <View
              style={[
                styles.sunSpan,
                {
                  width: `${Math.round(sunRatio * 100)}%`,
                  backgroundColor: colors.statusCautionBg,
                },
              ]}
            />
          ) : null}
          <View
            style={[
              styles.drySpan,
              {
                width: `${Math.round(dryRatio * 100)}%`,
                backgroundColor: meta.border,
              },
            ]}
          />
        </View>

        <View style={styles.labelsRow}>
          <View>
            <Text style={[typography.meta, { color: colors.muted }]}>Ahora</Text>
            <Text style={[typography.label, styles.tabular, { color: colors.ink }]}>
              {formatClockTime(new Date())}
            </Text>
          </View>
          <View style={styles.alignCenter}>
            <Text style={[typography.meta, { color: colors.muted }]}>Seca aprox. (~{dryingHours} h)</Text>
            <Text style={[typography.label, styles.tabular, { color: meta.ink }]}>
              {finishTimeString}
            </Text>
          </View>
          <View style={styles.alignEnd}>
            <Text style={[typography.meta, { color: colors.muted }]}>Atardecer</Text>
            <Text style={[typography.label, styles.tabular, { color: meta.ink }]}>
              {sunsetTimeString}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    gap: spacing.xs,
  },
  trackContainer: {
    gap: spacing.sm,
  },
  trackBase: {
    height: 12,
    borderRadius: radius.full,
    overflow: 'hidden',
    position: 'relative',
  },
  sunSpan: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  drySpan: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  labelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  alignCenter: {
    alignItems: 'center',
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
});
