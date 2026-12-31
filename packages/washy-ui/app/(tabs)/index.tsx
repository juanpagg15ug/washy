import React, { useCallback, useEffect, useState, createElement } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  BookOpen,
  Box,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronUp,
  Clock,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  countActiveWip,
  getBatchPhysicalLocation,
  isClotheslineOccupied,
  isWasherOccupied,
  type ReconcilableBatchMetadata,
} from 'washy-core/src/rules/reconciliation';
import { resolveBatchNumber } from 'washy-core/src/rules/batchNumber';
import {
  findCalendarConflict,
  type CalendarConflictResult,
} from 'washy-core/src/rules/calendarConflict';
import { checkSemaphore } from 'washy-core/src/rules/semaphore';
import {
  ActiveWipCard,
  ApplianceSlotRail,
  IconButton,
  InlineNotice,
  PhysicalButton,
  RitualScreenShell,
  SolarWindowBar,
  StatusPill,
  type ApplianceSlotState,
} from '../../src/components/ui';
import type { WashyBatchMetadata } from '../../src/features/ritual/types';
import { useReducedMotion } from '../../src/shared/hooks/useReducedMotion';
import {
  createBatch,
  fetchBootstrap,
  fetchCalendarBusy,
  updateBatchRemote,
  type WashyBatch,
} from '../../src/shared/lib/api';
import {
  formatBatchStatusLabel,
  formatCategoryPlainName,
  formatClockTime,
  formatHourDecimal,
  formatRitualStepLabel,
} from '../../src/shared/lib/plainLanguage';
import { fetchDryingEstimate } from '../../src/shared/lib/weather';
import { useTheme } from '../../src/shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography } from '../../src/shared/theme/tokens';

const MS_PER_MIN = 60 * 1000;

export default function DashboardScreen() {
  const router = useRouter();
  const { colors, resolvedTheme } = useTheme();
  const reducedMotion = useReducedMotion();

  const [sunsetHour, setSunsetHour] = useState(18);
  const [dryingHours, setDryingHours] = useState(4);
  const [rainLikely, setRainLikely] = useState(false);
  const [semaphore, setSemaphore] = useState(checkSemaphore(new Date(), 18, 4, false));

  const [allBatchesList, setAllBatchesList] = useState<WashyBatch[]>([]);
  const [backlogBatches, setBacklogBatches] = useState<WashyBatch[]>([]);
  const [showWaitingList, setShowWaitingList] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [wipCount, setWipCount] = useState(0);
  const [activeBatches, setActiveBatches] = useState<WashyBatch[]>([]);
  const [categoryByBatchId, setCategoryByBatchId] = useState<Record<string, string>>({});
  const [machineInUse, setMachineInUse] = useState(false);
  const [calendarConflict, setCalendarConflict] = useState<CalendarConflictResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning' | 'error'; message: string } | null>(null);

  const [scheduleModalVisible, setScheduleModalVisible] = useState(false);
  const [scheduleCategory, setScheduleCategory] = useState<'' | 'Soft' | 'Tech' | 'Armor'>('');
  const [scheduleLabel, setScheduleLabel] = useState('');
  const [customDate, setCustomDate] = useState<Date | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const addDays = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };

  const getNextSaturday = () => {
    const d = new Date();
    const daysUntilSaturday = (6 - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + daysUntilSaturday);
    d.setHours(10, 0, 0, 0);
    return d;
  };

  useEffect(() => {
    async function loadWeather() {
      const est = await fetchDryingEstimate();
      setSunsetHour(est.sunsetHour);
      setDryingHours(est.dryingHours);
      setRainLikely(est.rainLikely);
      setSemaphore(checkSemaphore(new Date(), est.sunsetHour, est.dryingHours, est.rainLikely));
    }
    loadWeather();
  }, []);

  useEffect(() => {
    const timer = setInterval(
      () => setSemaphore(checkSemaphore(new Date(), sunsetHour, dryingHours, rainLikely)),
      60000
    );
    return () => clearInterval(timer);
  }, [sunsetHour, dryingHours, rainLikely]);

  const fetchState = useCallback(async () => {
    setErrorMessage(null);
    try {
      const [{ batches: allRows, batchCategories: links, categories: allCats, settings }, busyRes] =
        await Promise.all([
          fetchBootstrap(),
          fetchCalendarBusy(8).catch(() => ({ ok: false, busy: [] })),
        ]);

      if (busyRes.ok && busyRes.busy.length > 0) {
        const conflict = findCalendarConflict({
          nowMs: Date.now(),
          washerMins: settings?.defaultWasherMins ?? 30,
          busyIntervals: busyRes.busy,
        });
        setCalendarConflict(conflict.hasConflict ? conflict : null);
      } else {
        setCalendarConflict(null);
      }

      setAllBatchesList(allRows);

      const backlogFiltered = allRows
        .filter((b) => b.status === 'BACKLOG')
        .sort((a, b) => {
          const pDiff = (b.priorityScore ?? 0) - (a.priorityScore ?? 0);
          if (pDiff !== 0) return pDiff;
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        });
      setBacklogBatches(backlogFiltered);

      const active = allRows.filter((b) =>
        ['SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD'].includes(b.status)
      );
      setWipCount(countActiveWip(active));
      setActiveBatches(active);

      const catNameById = new Map<string, string>();
      for (const c of allCats) {
        catNameById.set(c.id, formatCategoryPlainName(c.name));
      }
      const resolvedByBatch: Record<string, string> = {};
      for (const link of links) {
        const label = catNameById.get(link.categoryId);
        if (label) resolvedByBatch[link.batchId] = label;
      }
      setCategoryByBatchId(resolvedByBatch);

      setMachineInUse(
        isWasherOccupied(
          active.map((b) => ({
            status: b.status,
            metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
          }))
        )
      );
    } catch (e) {
      console.error('Error cargando inicio:', e);
      setErrorMessage('No pudimos cargar el estado de tu lavadora. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchState();
    }, [fetchState])
  );

  const closeScheduleModal = () => {
    setScheduleModalVisible(false);
    setScheduleCategory('');
    setScheduleLabel('');
    setCustomDate(null);
    setModalError(null);
  };

  const handleBlindCapture = async (scheduledDate?: Date) => {
    setSavingSchedule(true);
    setModalError(null);
    try {
      const trimmedLabel = scheduleLabel.trim();
      const created = await createBatch({
        status: 'BACKLOG',
        priorityScore: 0,
        metadata: {
          intentionType: 'DEFERRED',
          calendarScheduledAt: scheduledDate ? scheduledDate.toISOString() : null,
          lastStep: 'TIME_CHECK',
          ...(trimmedLabel ? { label: trimmedLabel } : {}),
          ...(scheduleCategory ? { categoryName: scheduleCategory } : {}),
        },
      });
      const createdMeta = (created.metadata ?? {}) as WashyBatchMetadata;
      const batchNumber =
        typeof createdMeta.batchNumber === 'string' ? createdMeta.batchNumber : 'Tanda';

      closeScheduleModal();
      setFeedback({
        tone: 'success',
        message: scheduledDate
          ? `${batchNumber} · ${trimmedLabel || (scheduleCategory ? formatCategoryPlainName(scheduleCategory) : 'Tanda')} guardada para el ${scheduledDate.toLocaleDateString()} a las ${formatClockTime(scheduledDate)}.`
          : `${batchNumber} · ${trimmedLabel || (scheduleCategory ? formatCategoryPlainName(scheduleCategory) : 'Intención')} guardada para cuando tengas un buen momento.`,
      });
      await fetchState();
    } catch (e) {
      console.error('Error agendando lavado:', e);
      setModalError('No pudimos guardar el recordatorio. Intenta de nuevo.');
    } finally {
      setSavingSchedule(false);
    }
  };

  // Resolver los 2 espacios físicos reales (Lavadora y Tendedero) sin mentir sobre cajas, cubetas ni cuarto
  const washerBatch = activeBatches.find((b: any) =>
    isWasherOccupied([
      {
        status: b.status,
        metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
      },
    ])
  );

  const lineBatch = activeBatches.find((b: any) =>
    isClotheslineOccupied([
      {
        status: b.status,
        metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
      },
    ])
  );

  const transitOrBufferBatches = activeBatches.filter(
    (b: any) => b.id !== washerBatch?.id && b.id !== lineBatch?.id
  );

  const washerMeta = (washerBatch?.metadata ?? {}) as WashyBatchMetadata;
  const washerNeedsHanging =
    Boolean(washerBatch) &&
    washerBatch?.status === 'WASHING' &&
    Boolean(
      washerMeta.needsHangingAlert ||
        typeof washerMeta.machineFinishedAt === 'number' ||
        (typeof washerMeta.expectedMachineFinishAt === 'number' &&
          Date.now() >= washerMeta.expectedMachineFinishAt)
    );

  const resolveBatchCategory = (b: any): string | undefined => {
    const meta = (b?.metadata ?? {}) as WashyBatchMetadata;
    if (meta.categoryName) return formatCategoryPlainName(meta.categoryName);
    return categoryByBatchId[b?.id];
  };

  const getBatchCode = (b: any): string =>
    resolveBatchNumber(
      { id: b.id, createdAt: b.createdAt, metadata: (b.metadata ?? null) as any },
      allBatchesList.map((row: any) => ({
        id: row.id,
        createdAt: row.createdAt,
        metadata: (row.metadata ?? null) as any,
      }))
    );

  const resolveBatchTitle = (b: any): string => {
    const meta = (b?.metadata ?? {}) as WashyBatchMetadata;
    if (meta.label && meta.label.trim().length > 0) return meta.label.trim();
    const cat = resolveBatchCategory(b);
    if (cat) return cat;
    return 'Sin etiquetar';
  };

  const washerSlot: ApplianceSlotState = washerBatch
    ? {
        occupied: true,
        statusLabel: formatBatchStatusLabel(washerBatch.status, washerNeedsHanging),
        tone: washerNeedsHanging
          ? 'alert'
          : washerBatch.status === 'SOAKING'
            ? 'caution'
            : 'viable',
        categoryLabel: `${getBatchCode(washerBatch)} · ${resolveBatchTitle(washerBatch)}`,
        clockLabel: washerNeedsHanging
          ? typeof (washerMeta.machineFinishedAt ?? washerMeta.expectedMachineFinishAt) === 'number'
            ? `Terminó ${formatClockTime((washerMeta.machineFinishedAt ?? washerMeta.expectedMachineFinishAt)!)}`
            : 'Por colgar ahora'
          : typeof washerMeta.expectedMachineFinishAt === 'number'
            ? `Termina ~${formatClockTime(washerMeta.expectedMachineFinishAt)}`
            : undefined,
        onPress: () => router.push(`/batch/${washerBatch.id}`),
      }
    : {
        occupied: false,
        statusLabel: 'Libre',
        tone: 'neutral',
      };

  const lineMeta = (lineBatch?.metadata ?? {}) as WashyBatchMetadata;
  const lineDryFinish =
    typeof lineMeta.dryingStartedAt === 'number'
      ? lineMeta.dryingStartedAt + (lineMeta.estimatedDryingMins ?? 240) * MS_PER_MIN
      : undefined;
  const linePastEstimate =
    lineBatch?.status === 'DRYING' &&
    typeof lineDryFinish === 'number' &&
    Date.now() >= lineDryFinish;

  const lineSlot: ApplianceSlotState = lineBatch
    ? {
        occupied: true,
        statusLabel: linePastEstimate
          ? 'Por revisar'
          : formatBatchStatusLabel(lineBatch.status),
        tone: lineBatch.status === 'READY_TO_FOLD' || linePastEstimate ? 'caution' : 'viable',
        categoryLabel: `${getBatchCode(lineBatch)} · ${resolveBatchTitle(lineBatch)}`,
        clockLabel:
          lineBatch.status === 'READY_TO_FOLD'
            ? 'Lista para doblar'
            : lineBatch.status === 'SOAKING'
              ? 'En cubeta'
              : lineDryFinish
                ? linePastEstimate
                  ? `Estimada ~${formatClockTime(lineDryFinish)}`
                  : `Seca ~${formatClockTime(lineDryFinish)}`
                : undefined,
        onPress: () => router.push(`/batch/${lineBatch.id}`),
      }
    : {
        occupied: false,
        statusLabel: 'Libre',
        tone: 'neutral',
      };

  const handleDismissWaiting = async (batchId: string) => {
    setRemovingId(batchId);
    setErrorMessage(null);
    try {
      await updateBatchRemote(batchId, {
        status: 'DONE',
        eventType: 'ABORT',
        recordEvent: true,
      });
      setFeedback({
        tone: 'success',
        message: 'Intención retirada de espera.',
      });
      await fetchState();
    } catch (e) {
      console.error('Error retirando intención en espera:', e);
      setErrorMessage('No pudimos retirar esta tanda. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setRemovingId(null);
    }
  };

  const isStartBlocked = wipCount >= 2 || machineInUse;
  const backlogCount = backlogBatches.length;

  const startLabel =
    semaphore.color === 'RED'
      ? backlogCount > 0
        ? `Iniciar remojo · ${backlogCount} en espera`
        : 'Iniciar remojo nocturno'
      : backlogCount > 0
        ? `Iniciar lavado · ${backlogCount} en espera`
        : 'Iniciar lavado';

  return (
    <RitualScreenShell
      title="Washy"
      rightAction={
        <>
          <IconButton
            accessibilityLabel="Telas y cuidados"
            onPress={() => router.push('/dictionary')}
            icon={
              <BookOpen
                size={iconTokens.md}
                color={colors.ink}
                strokeWidth={iconTokens.strokeWidth}
              />
            }
          />
          <IconButton
            accessibilityLabel="Ajustes"
            onPress={() => router.push('/settings')}
            icon={
              <Settings
                size={iconTokens.md}
                color={colors.ink}
                strokeWidth={iconTokens.strokeWidth}
              />
            }
          />
        </>
      }
    >
      {errorMessage ? (
        <InlineNotice tone="error" message={errorMessage} onRetry={fetchState} />
      ) : null}

      {feedback ? (
        <InlineNotice
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      <SolarWindowBar
        color={semaphore.color}
        message={semaphore.message}
        finishTimeString={semaphore.finishTimeString}
        sunsetTimeString={formatHourDecimal(sunsetHour)}
        sunsetHour={sunsetHour}
        dryingHours={dryingHours}
        sunlightHoursRemaining={semaphore.sunlightHoursRemaining}
        rainLikely={rainLikely}
      />

      {!loading && calendarConflict?.hasConflict && !machineInUse ? (
        <InlineNotice
          tone="warning"
          message={`Tu calendario marca un compromiso de ${calendarConflict.conflictStartMs ? formatClockTime(calendarConflict.conflictStartMs) : 'pronto'} a ${calendarConflict.conflictEndMs ? formatClockTime(calendarConflict.conflictEndMs) : 'después'}, justo cuando terminaría la lavadora. Puedes agendarla o usar remojo.`}
        />
      ) : null}

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <View style={styles.section}>
          <ApplianceSlotRail
            washer={washerSlot}
            line={lineSlot}
            activeCount={wipCount}
            maxSlots={2}
          />

          {transitOrBufferBatches.map((b: any) => {
            const meta = (b.metadata ?? {}) as WashyBatchMetadata;
            const loc = getBatchPhysicalLocation({
              status: b.status,
              metadata: meta,
            });
            const bDryFinish =
              typeof meta.dryingStartedAt === 'number'
                ? meta.dryingStartedAt + (meta.estimatedDryingMins ?? 240) * MS_PER_MIN
                : undefined;
            const bPastDry =
              b.status === 'DRYING' &&
              loc === 'CLOTHESLINE' &&
              typeof bDryFinish === 'number' &&
              Date.now() >= bDryFinish;

            let bayLabel = 'En curso';
            let statusLabel = formatBatchStatusLabel(b.status, false, meta.location);
            let tone: 'alert' | 'caution' | 'viable' | 'neutral' = 'caution';
            let clockLabel: string | undefined;

            if (b.status === 'WASHING' && loc === 'TRANSPORT_BOX_WET') {
              bayLabel = 'Caja húmeda';
              statusLabel = formatBatchStatusLabel(b.status, true, meta.location);
              tone = 'alert';
              clockLabel = 'Pendiente de colgar';
            } else if (b.status === 'WASHING') {
              bayLabel = 'Lavadora';
              const needsHang = Boolean(
                meta.needsHangingAlert ||
                  typeof meta.machineFinishedAt === 'number' ||
                  (typeof meta.expectedMachineFinishAt === 'number' &&
                    Date.now() >= meta.expectedMachineFinishAt)
              );
              statusLabel = formatBatchStatusLabel(b.status, needsHang, meta.location);
              tone = needsHang ? 'alert' : 'viable';
              clockLabel = needsHang
                ? 'Pendiente de colgar'
                : typeof meta.expectedMachineFinishAt === 'number'
                  ? `Termina ~${formatClockTime(meta.expectedMachineFinishAt)}`
                  : 'Lavando';
            } else if (b.status === 'DRYING' && loc === 'TRANSPORT_BOX_DRY') {
              bayLabel = 'Caja seca';
              tone = 'caution';
              clockLabel = 'Lista para subir';
            } else if (b.status === 'DRYING') {
              bayLabel = 'Tendedero';
              statusLabel = bPastDry ? 'Por revisar' : formatBatchStatusLabel(b.status, false, meta.location);
              tone = bPastDry ? 'caution' : 'viable';
              clockLabel = bDryFinish
                ? bPastDry
                  ? `Estimada ~${formatClockTime(bDryFinish)}`
                  : `Seca ~${formatClockTime(bDryFinish)}`
                : 'Secándose';
            } else if (b.status === 'SOAKING' && loc === 'BUCKET') {
              bayLabel = 'Cubeta';
              tone = 'caution';
              clockLabel = 'En remojo';
            } else if (b.status === 'SOAKING') {
              bayLabel = 'Lavadora';
              tone = 'caution';
              clockLabel = 'En remojo';
            } else if (b.status === 'READY_TO_FOLD') {
              bayLabel = 'En el cuarto';
              tone = 'caution';
              clockLabel = 'Lista para doblar';
            }

            const iconColor =
              tone === 'alert'
                ? colors.statusAlertInk
                : tone === 'viable'
                  ? colors.statusViableInk
                  : colors.statusCautionInk;

            return (
              <ActiveWipCard
                key={b.id}
                occupied
                bayLabel={bayLabel}
                statusLabel={statusLabel}
                tone={tone}
                categoryLabel={`${getBatchCode(b)} · ${resolveBatchTitle(b)}`}
                clockLabel={clockLabel}
                icon={
                  <Box
                    size={iconTokens.md}
                    color={iconColor}
                    strokeWidth={iconTokens.strokeWidth}
                  />
                }
                onPress={() => router.push(`/batch/${b.id}`)}
                style={styles.stackedCard}
              />
            );
          })}

          <View style={styles.actions}>
            {/* Von Restorff: máximo 1 CTA primary relleno */}
            {washerNeedsHanging && washerBatch ? (
              <PhysicalButton
                label="Ir a colgar la ropa lista"
                variant="primary"
                onPress={() => router.push(`/batch/${washerBatch.id}`)}
              />
            ) : !isStartBlocked ? (
              <PhysicalButton
                label={startLabel}
                variant="primary"
                onPress={() => router.push('/batch/new')}
              />
            ) : (
              <InlineNotice
                tone="info"
                message="Ya tienes 2 tandas en curso. Toca una tarjeta arriba para avanzar antes de iniciar otra."
              />
            )}

            <PhysicalButton
              label="Agendar para más tarde"
              variant="secondary"
              icon={
                <CalendarIcon
                  size={iconTokens.md}
                  color={colors.ink}
                  strokeWidth={iconTokens.strokeWidth}
                />
              }
              onPress={() => {
                setModalError(null);
                setScheduleModalVisible(true);
              }}
            />
          </View>

          {backlogBatches.length > 0 ? (
            <View style={styles.waitingContainer}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showWaitingList }}
                aria-expanded={showWaitingList}
                onPress={() => setShowWaitingList((prev) => !prev)}
                style={({ pressed }) => [
                  styles.waitingToggle,
                  {
                    backgroundColor: pressed ? colors.surfaceElevated : colors.surface,
                    borderColor: colors.borderInteractive,
                  },
                ]}
              >
                <View style={styles.waitingToggleLeft}>
                  <Clock
                    size={iconTokens.md}
                    color={colors.muted}
                    strokeWidth={iconTokens.strokeWidth}
                  />
                  <View style={styles.flexOne}>
                    <Text style={[typography.label, styles.tabular, { color: colors.ink }]}>
                      En espera ({backlogBatches.length})
                    </Text>
                    <Text style={[typography.meta, { color: colors.muted }]}>
                      Toca para ver o retomar
                    </Text>
                  </View>
                </View>
                {showWaitingList ? (
                  <ChevronUp
                    size={iconTokens.md}
                    color={colors.muted}
                    strokeWidth={iconTokens.strokeWidth}
                  />
                ) : (
                  <ChevronDown
                    size={iconTokens.md}
                    color={colors.muted}
                    strokeWidth={iconTokens.strokeWidth}
                  />
                )}
              </Pressable>

              {showWaitingList ? (
                <View style={styles.waitingList}>
                  {isStartBlocked ? (
                    <InlineNotice
                      tone="info"
                      message="Libera la lavadora o uno de los dos espacios para retomar una tanda en espera."
                    />
                  ) : null}

                  {backlogBatches.map((item: any) => {
                    const meta = (item.metadata ?? {}) as WashyBatchMetadata;
                    const scheduledDate = meta.calendarScheduledAt
                      ? new Date(meta.calendarScheduledAt)
                      : null;
                    const hasValidSchedule =
                      scheduledDate !== null && !Number.isNaN(scheduledDate.getTime());
                    const isPastSchedule =
                      hasValidSchedule && scheduledDate!.getTime() < Date.now();
                    const categoryLabel = resolveBatchCategory(item);
                    const batchCode = getBatchCode(item);
                    const itemTitle = resolveBatchTitle(item);
                    const stepLabel = formatRitualStepLabel(meta.lastStep);
                    const scheduleText = hasValidSchedule
                      ? `${isPastSchedule ? 'Fecha pasada · ' : ''}${scheduledDate!.toLocaleDateString()} · ${formatClockTime(scheduledDate!)}`
                      : 'Sin fecha';

                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.waitingRow,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.borderSubtle,
                          },
                        ]}
                      >
                        <View style={styles.waitingInfo}>
                          <View style={styles.waitingTitleRow}>
                            <StatusPill label={batchCode} tone="neutral" />
                            <Text style={[typography.label, { color: colors.ink }]}>
                              {itemTitle}
                            </Text>
                          </View>
                          <View style={styles.waitingMetaRow}>
                            {categoryLabel && categoryLabel !== itemTitle ? (
                              <StatusPill label={categoryLabel} tone="neutral" />
                            ) : null}
                            <StatusPill label={stepLabel} tone="neutral" />
                            <StatusPill
                              label={scheduleText}
                              tone={isPastSchedule ? 'caution' : 'neutral'}
                            />
                          </View>
                        </View>
                        <View style={styles.waitingActions}>
                          <PhysicalButton
                            label="Retomar"
                            variant="secondary"
                            size="compact"
                            disabled={isStartBlocked}
                            onPress={() => router.push(`/batch/${item.id}`)}
                          />
                          <IconButton
                            variant="ghost"
                            accessibilityLabel={`Quitar ${batchCode} ${itemTitle} de espera`}
                            disabled={removingId === item.id}
                            onPress={() => handleDismissWaiting(item.id)}
                            icon={
                              <Trash2
                                size={iconTokens.sm}
                                color={colors.muted}
                                strokeWidth={iconTokens.strokeWidth}
                              />
                            }
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      )}

      <Modal
        visible={scheduleModalVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={closeScheduleModal}
      >
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlayScrim }]}>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={[
                styles.modalSheet,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text style={[typography.title, { color: colors.ink }]} accessibilityRole="header">
                  Agendar tanda
                </Text>
                <IconButton
                  variant="ghost"
                  accessibilityLabel="Cerrar agenda"
                  onPress={closeScheduleModal}
                  icon={
                    <X
                      size={iconTokens.lg}
                      color={colors.muted}
                      strokeWidth={iconTokens.strokeWidth}
                    />
                  }
                />
              </View>

              <Text style={[typography.body, { color: colors.muted }]}>
                Dale un nombre corto para reconocerla fácil después y elige cuándo lavarla.
              </Text>

              {modalError ? (
                <InlineNotice tone="error" message={modalError} onDismiss={() => setModalError(null)} />
              ) : null}

              {/* Better-Forms Paso 1: Tipo de carga (1 clic) */}
              <View style={styles.fieldGroup}>
                <Text style={[typography.label, { color: colors.ink }]}>
                  Tipo de carga (opcional)
                </Text>
                <View style={styles.chipsWrap} accessibilityRole="radiogroup">
                  {(['Soft', 'Tech', 'Armor', ''] as const).map((catOpt) => {
                    const label = catOpt === '' ? 'Sin definir' : formatCategoryPlainName(catOpt);
                    const active = scheduleCategory === catOpt;
                    return (
                      <Pressable
                        key={label}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        aria-checked={active}
                        onPress={() => setScheduleCategory(catOpt)}
                        style={[
                          styles.formChip,
                          {
                            backgroundColor: active ? colors.accent : colors.surfaceElevated,
                            borderColor: active ? colors.accent : colors.borderInteractive,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            typography.label,
                            { color: active ? colors.onAccent : colors.ink },
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Better-Forms Paso 2: Nombre corto + sugerencias */}
              <View style={styles.fieldGroup}>
                <Text style={[typography.label, { color: colors.ink }]}>
                  Nombre corto (opcional)
                </Text>
                <TextInput
                  value={scheduleLabel}
                  onChangeText={setScheduleLabel}
                  placeholder="Ej. Ropa del gym, sábanas..."
                  placeholderTextColor={colors.muted}
                  accessibilityLabel="Nombre corto de la tanda"
                  style={[
                    typography.body,
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.borderInteractive,
                      color: colors.ink,
                    },
                  ]}
                />
                <View style={styles.chipsWrap}>
                  {['Ropa del gym', 'Sábanas y toallas', 'Ropa de trabajo'].map((suggestion) => (
                    <Pressable
                      key={suggestion}
                      accessibilityRole="button"
                      onPress={() => {
                        setScheduleLabel(suggestion);
                        if (suggestion === 'Ropa del gym' && !scheduleCategory) setScheduleCategory('Tech');
                        if (suggestion === 'Sábanas y toallas' && !scheduleCategory) setScheduleCategory('Armor');
                        if (suggestion === 'Ropa de trabajo' && !scheduleCategory) setScheduleCategory('Soft');
                      }}
                      style={[
                        styles.suggestionChip,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.borderInteractive,
                        },
                      ]}
                    >
                      <Text style={[typography.meta, { color: colors.muted }]}>{suggestion}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.actions}>
                <PhysicalButton
                  label="Mañana temprano (7:00 AM)"
                  variant="primary"
                  loading={savingSchedule}
                  onPress={() => handleBlindCapture(addDays(1, 7))}
                />
                <PhysicalButton
                  label="Mañana por la noche (8:00 PM)"
                  variant="secondary"
                  size="compact"
                  disabled={savingSchedule}
                  onPress={() => handleBlindCapture(addDays(1, 20))}
                />
                <PhysicalButton
                  label="Próximo sábado (10:00 AM)"
                  variant="secondary"
                  size="compact"
                  disabled={savingSchedule}
                  onPress={() => handleBlindCapture(getNextSaturday())}
                />
                <PhysicalButton
                  label="Guardar sin fecha"
                  variant="ghost"
                  size="compact"
                  disabled={savingSchedule}
                  onPress={() => handleBlindCapture(undefined)}
                />
              </View>

              {Platform.OS === 'web' ? (
                <View
                  style={[
                    styles.customDateCard,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={[typography.label, { color: colors.ink }]}>
                    O elige fecha y hora exacta
                  </Text>
                  <View style={styles.customDateRow}>
                    <View style={styles.flexOne}>
                      {createElement('input', {
                        type: 'datetime-local',
                        'aria-label': 'Elegir fecha y hora exacta',
                        style: {
                          padding: '12px',
                          borderRadius: '12px',
                          backgroundColor: colors.surface,
                          color: colors.ink,
                          border: `1px solid ${colors.borderInteractive}`,
                          fontSize: '16px',
                          width: '100%',
                          colorScheme: resolvedTheme,
                          minHeight: '48px',
                          boxSizing: 'border-box',
                        },
                        onChange: (e: any) =>
                          setCustomDate(e.target.value ? new Date(e.target.value) : null),
                      })}
                    </View>
                    <PhysicalButton
                      label="Guardar"
                      variant="secondary"
                      size="compact"
                      loading={savingSchedule}
                      onPress={() => {
                        if (customDate && !Number.isNaN(customDate.getTime())) {
                          handleBlindCapture(customDate);
                        } else {
                          setModalError('Elige una fecha y hora válida antes de guardar.');
                        }
                      }}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </RitualScreenShell>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.xl,
  },
  loadingWrap: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center',
  },
  stackedCard: {
    flex: 0,
  },
  actions: {
    gap: spacing.md,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: spacing.lg,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  customDateCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  customDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  waitingContainer: {
    gap: spacing.sm,
  },
  waitingToggle: {
    minHeight: layout.hitboxMin,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  waitingToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  waitingList: {
    gap: spacing.sm,
  },
  waitingRow: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  waitingInfo: {
    flex: 1,
    minWidth: 150,
    gap: spacing.xs,
  },
  waitingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  waitingMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  waitingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  modalScroll: {
    flex: 1,
    width: '100%',
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  fieldGroup: {
    gap: spacing.sm,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  formChip: {
    minHeight: layout.hitboxMin,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionChip: {
    minHeight: layout.hitboxMin,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    minHeight: layout.hitboxMin,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
});
