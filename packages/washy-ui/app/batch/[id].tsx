import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { ChevronLeft, Pencil } from 'lucide-react';
import {
  countActiveWip,
  isWasherOccupied,
  type ReconcilableBatchMetadata,
} from 'washy-core/src/rules/reconciliation';
import { resolveBatchNumber } from 'washy-core/src/rules/batchNumber';
import {
  estimateWashDurationMins,
  type ThroughputBatchMetadata,
} from 'washy-core/src/rules/throughputStats';
import { checkSemaphore, type SemaphoreColor } from 'washy-core/src/rules/semaphore';
import { IconButton, InlineNotice, PhysicalButton, RitualScreenShell, StatusPill } from '../../src/components/ui';
import {
  AnchorStep,
  ClassificationStep,
  ClosureStep,
  DoneStep,
  DryingStep,
  HangingStep,
  LoadWasherStep,
  SoakingStep,
  TimeCheckStep,
  TransportToWasherStep,
  WashingStep,
} from '../../src/features/ritual/RitualStepViews';
import type {
  CategoryOption,
  ClosureGoal,
  EnergyLevel,
  RitualStep,
  SoakingLocation,
  WashyBatchMetadata,
} from '../../src/features/ritual/types';
import {
  ApiError,
  fetchBatchDetail,
  updateBatchRemote,
  type WashyBatch,
  type WashyBatchStatus,
} from '../../src/shared/lib/api';
import { formatBatchRailLabel, formatCategoryPlainName } from '../../src/shared/lib/plainLanguage';
import { fetchDryingEstimate } from '../../src/shared/lib/weather';
import { useTheme } from '../../src/shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography } from '../../src/shared/theme/tokens';

const MS_PER_MIN = 60 * 1000;
const MS_PER_DAY = 24 * 60 * MS_PER_MIN;

export default function BatchFlowScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [batch, setBatch] = useState<WashyBatch | null>(null);
  const [allBatchesList, setAllBatchesList] = useState<WashyBatch[]>([]);
  const [batchCode, setBatchCode] = useState<string>('T-001');
  const [flowStep, setFlowStep] = useState<RitualStep>('TIME_CHECK');
  const [closureGoal, setClosureGoal] = useState<ClosureGoal | null>(null);
  const [categoriesList, setCategoriesList] = useState<CategoryOption[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [semaphoreColor, setSemaphoreColor] = useState<SemaphoreColor>('GREEN');
  const [showChairPrompt, setShowChairPrompt] = useState(false);
  const [canStartAnother, setCanStartAnother] = useState(false);
  const [editingLabel, setEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setErrorMessage(null);

    try {
      const [detail, weather] = await Promise.all([
        fetchBatchDetail(id),
        fetchDryingEstimate(),
      ]);

      const {
        batch: b,
        allBatches,
        categories: catsRows,
        washRules: rulesRows,
        settings,
      } = detail;

      const sem = checkSemaphore(new Date(), weather.sunsetHour, weather.dryingHours, weather.rainLikely);
      setSemaphoreColor(sem.color);

      const ruleMap = new Map<string, number>();
      for (const r of rulesRows) {
        ruleMap.set(r.id, r.baseDurationMins);
      }

      const mappedCats: CategoryOption[] = catsRows.map((c) => ({
        id: c.id,
        name: c.name,
        defaultWashRuleId: c.defaultWashRuleId ?? null,
        durationMins: (c.defaultWashRuleId ? ruleMap.get(c.defaultWashRuleId) : undefined) ?? 30,
      }));
      setCategoriesList(mappedCats);
      setCategoriesLoading(false);

      const thresholdDays = settings?.autoDoneDaysThreshold ?? 3;
      const nowMs = Date.now();
      const recentDone = allBatches.some((item) => {
        if (item.id === id || item.status !== 'DONE') return false;
        const itemMeta = (item.metadata ?? {}) as WashyBatchMetadata;
        const ts = itemMeta.dryingFinishedAt ?? new Date(item.createdAt).getTime();
        return Number.isFinite(ts) && nowMs - ts <= thresholdDays * MS_PER_DAY;
      });
      setShowChairPrompt(recentDone);

      const activeCount = countActiveWip(allBatches);
      const washerBusy = isWasherOccupied(
        allBatches.map((item) => ({
          status: item.status,
          metadata: (item.metadata ?? null) as ReconcilableBatchMetadata | null,
        }))
      );
      setCanStartAnother(activeCount < 2 && !washerBusy);

      const meta = (b.metadata ?? {}) as WashyBatchMetadata;
      setBatch(b);
      setAllBatchesList(allBatches);
      setBatchCode(
        resolveBatchNumber(
          { id: b.id, createdAt: b.createdAt, metadata: meta },
          allBatches.map((row) => ({
            id: row.id,
            createdAt: row.createdAt,
            metadata: (row.metadata ?? null) as any,
          }))
        )
      );

      if (b.status === 'SOAKING') {
        setFlowStep('SOAKING');
      } else if (b.status === 'WASHING') {
        const pastExpected =
          typeof meta.expectedMachineFinishAt === 'number' &&
          Date.now() >= meta.expectedMachineFinishAt;
        if (
          meta.location === 'TRANSPORT_BOX_WET' ||
          meta.needsHangingAlert ||
          typeof meta.machineFinishedAt === 'number' ||
          pastExpected
        ) {
          setFlowStep('HANGING');
        } else {
          setFlowStep('WASHING');
        }
      } else if (b.status === 'DRYING') {
        setFlowStep('DRYING');
      } else if (b.status === 'READY_TO_FOLD') {
        setFlowStep('CLOSURE');
        if (meta.closureGoal) setClosureGoal(meta.closureGoal);
      } else if (b.status === 'DONE') {
        setFlowStep('DONE');
      } else {
        const resumableStep = meta.lastStep;
        if (
          resumableStep === 'TIME_CHECK' ||
          resumableStep === 'ANCHOR' ||
          resumableStep === 'CLASSIFICATION' ||
          resumableStep === 'TRANSPORT_TO_WASHER' ||
          resumableStep === 'LOAD_WASHER'
        ) {
          setFlowStep(resumableStep);
        } else {
          setFlowStep('TIME_CHECK');
        }
      }
      setDraftLabel(meta.label ?? '');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setBatch(null);
      } else {
        console.error('Error cargando tanda:', e);
        setErrorMessage('No pudimos cargar tu tanda. Revisa tu conexión e intenta de nuevo.');
      }
    } finally {
      setLoading(false);
      setCategoriesLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const scheduleNativeAlert = async (title: string, body: string, seconds: number): Promise<string | null> => {
    if (Platform.OS === 'web') return null;
    try {
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') return null;
      return await Notifications.scheduleNotificationAsync({
        content: { title, body, sound: true, data: { batchId: id } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: Math.max(1, seconds),
        },
      });
    } catch {
      return null;
    }
  };

  const updateBatch = async (
    newStatus: WashyBatchStatus,
    metadataUpdates?: Partial<WashyBatchMetadata>,
    eventType: 'STATE_CHANGE' | 'WEATHER_DELAY' = 'STATE_CHANGE',
    extra?: { categoryId?: string; unsetMetadataKeys?: string[] }
  ): Promise<boolean> => {
    if (!batch || !id) return false;
    setSaving(true);
    setErrorMessage(null);

    try {
      const currentMeta = (batch.metadata ?? {}) as WashyBatchMetadata;
      if (Platform.OS !== 'web' && currentMeta.pendingNotificationId) {
        try {
          await Notifications.cancelScheduledNotificationAsync(currentMeta.pendingNotificationId);
        } catch {
          // Non-fatal
        }
      }

      const unsetKeys = new Set<string>(extra?.unsetMetadataKeys ?? []);
      if (!metadataUpdates || !('pendingNotificationId' in metadataUpdates)) {
        unsetKeys.add('pendingNotificationId');
      }

      const sanitizedUpdates: Record<string, unknown> = {};
      if (metadataUpdates) {
        for (const [k, v] of Object.entries(metadataUpdates)) {
          if (v === undefined) {
            unsetKeys.add(k);
          } else {
            sanitizedUpdates[k] = v;
          }
        }
      }

      const updated = await updateBatchRemote(id, {
        status: newStatus,
        metadata: sanitizedUpdates,
        unsetMetadataKeys: Array.from(unsetKeys),
        categoryId: extra?.categoryId,
        eventType,
      });

      setBatch(updated);
      return true;
    } catch (e) {
      console.error('Error actualizando tanda:', e);
      setErrorMessage('No pudimos guardar el cambio. Revisa tu conexión e intenta de nuevo.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const patchMetadata = async (metadataUpdates: Partial<WashyBatchMetadata>): Promise<boolean> => {
    if (!batch || !id) return false;
    setSaving(true);
    setErrorMessage(null);
    try {
      const unsetMetadataKeys: string[] = [];
      const sanitizedUpdates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(metadataUpdates)) {
        if (v === undefined) {
          unsetMetadataKeys.push(k);
        } else {
          sanitizedUpdates[k] = v;
        }
      }
      const updated = await updateBatchRemote(id, {
        metadata: sanitizedUpdates,
        unsetMetadataKeys,
      });
      setBatch(updated);
      return true;
    } catch (e) {
      console.error('Error guardando detalle de tanda:', e);
      setErrorMessage('No pudimos guardar tu elección. Intenta de nuevo.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSelectEnergy = async (energyLevel: EnergyLevel) => {
    const ok = await patchMetadata({ energyLevel, lastStep: 'ANCHOR' });
    if (ok) setFlowStep('ANCHOR');
  };

  const handleStepChange = async (next: RitualStep) => {
    setFlowStep(next);
    await patchMetadata({ lastStep: next });
  };

  const handleSaveLabel = async () => {
    const trimmed = draftLabel.trim();
    const ok = await patchMetadata({ label: trimmed || undefined });
    if (ok) setEditingLabel(false);
  };

  const handleDefer = async () => {
    const ok = await updateBatch('BACKLOG', { lastStep: flowStep });
    if (ok) router.replace('/');
  };

  const handleSelectCategory = async (opts: {
    categoryId?: string;
    categoryName: string;
    durationMins: number;
    safeDefault?: boolean;
  }) => {
    const ok = await patchMetadata({
      categoryId: opts.categoryId,
      categoryName: formatCategoryPlainName(opts.categoryName),
      plannedDurationMins: opts.durationMins,
      safeDefault: opts.safeDefault ?? false,
      location: 'ROOM_DIRTY',
      lastStep: 'TRANSPORT_TO_WASHER',
    });
    if (ok) setFlowStep('TRANSPORT_TO_WASHER');
  };

  const handleExtendWash = async (extraMins: number) => {
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    const baseMs =
      typeof currentMeta.expectedMachineFinishAt === 'number' &&
      currentMeta.expectedMachineFinishAt > Date.now()
        ? currentMeta.expectedMachineFinishAt
        : Date.now();
    const nextFinishAt = baseMs + extraMins * MS_PER_MIN;
    const pushId = await scheduleNativeAlert(
      'Lavadora terminada',
      'Tu ropa está lista para colgar. Sácala del tambor para evitar olor a humedad.',
      Math.max(60, Math.round((nextFinishAt - Date.now()) / 1000))
    );
    const ok = await patchMetadata({
      pendingNotificationId: pushId,
      expectedMachineFinishAt: nextFinishAt,
      machineFinishedAt: undefined,
      needsHangingAlert: false,
      naggingNotificationsSent: 0,
      washExtendedMins: (currentMeta.washExtendedMins ?? 0) + extraMins,
      washExtensionCount: (currentMeta.washExtensionCount ?? 0) + 1,
      location: 'WASHER',
      lastStep: 'WASHING',
    });
    if (ok) setFlowStep('WASHING');
  };

  const handleMoveToWetBox = async () => {
    const nowMs = Date.now();
    const ok = await patchMetadata({
      location: 'TRANSPORT_BOX_WET',
      removedFromWasherAt: nowMs,
      needsHangingAlert: true,
      cameFromTransportBox: true,
      lastStep: 'HANGING',
    });
    if (ok) setFlowStep('HANGING');
  };

  const handleUnloadToDryBox = async () => {
    const ok = await patchMetadata({
      location: 'TRANSPORT_BOX_DRY',
      unloadedFromLineAt: Date.now(),
      cameFromTransportBox: true,
      lastStep: 'DRYING',
    });
    if (ok) setFlowStep('DRYING');
  };

  const startWashCycle = async (opts: {
    categoryId?: string;
    categoryName: string;
    durationMins: number;
    safeDefault?: boolean;
  }) => {
    setSaving(true);
    setErrorMessage(null);
    try {
      const pushId = await scheduleNativeAlert(
        'Lavadora terminada',
        'Tu ropa está lista para colgar. Sácala del tambor para evitar olor a humedad.',
        opts.durationMins * 60
      );

      const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
      const intentionType = currentMeta.intentionType ?? 'DEFERRED';
      let initiationDelayMins: number | undefined;
      if (intentionType !== 'IMMEDIATE' && batch?.createdAt) {
        const intentionTime = new Date(currentMeta.calendarScheduledAt || batch.createdAt).getTime();
        if (Number.isFinite(intentionTime)) {
          initiationDelayMins = Math.max(0, Math.round((Date.now() - intentionTime) / MS_PER_MIN));
        }
      }

      const nowMs = Date.now();
      const ok = await updateBatch(
        'WASHING',
        {
          pendingNotificationId: pushId,
          categoryId: opts.categoryId,
          categoryName: formatCategoryPlainName(opts.categoryName),
          plannedDurationMins: opts.durationMins,
          safeDefault: opts.safeDefault ?? false,
          location: 'WASHER',
          washStartedAt: nowMs,
          expectedMachineFinishAt: nowMs + opts.durationMins * MS_PER_MIN,
          machineFinishedAt: undefined,
          removedFromWasherAt: undefined,
          needsHangingAlert: false,
          naggingNotificationsSent: 0,
          lastStep: 'WASHING',
          ...(initiationDelayMins !== undefined ? { initiationDelayMins } : {}),
        },
        'STATE_CHANGE',
        { categoryId: opts.categoryId, unsetMetadataKeys: ['machineFinishedAt', 'removedFromWasherAt'] }
      );
      if (ok) setFlowStep('WASHING');
    } catch (e) {
      console.error('Error iniciando lavado:', e);
      setErrorMessage('No pudimos iniciar el ciclo. Revisa tu conexión e intenta de nuevo.');
      setSaving(false);
    }
  };

  const handleMarkWashFinished = async () => {
    const finishedAt = Date.now();
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    const rawActualMins =
      typeof currentMeta.washStartedAt === 'number' && finishedAt > currentMeta.washStartedAt
        ? Math.round((finishedAt - currentMeta.washStartedAt) / MS_PER_MIN)
        : null;
    const actualWashMins =
      rawActualMins !== null && rawActualMins >= 5 && rawActualMins <= 240
        ? rawActualMins
        : undefined;
    const ok = await patchMetadata({
      machineFinishedAt: finishedAt,
      ...(actualWashMins !== undefined ? { actualWashMins } : {}),
      needsHangingAlert: true,
      lastStep: 'HANGING',
    });
    if (ok) setFlowStep('HANGING');
  };

  const handleDeferHanging = async () => {
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    const finishedAt =
      currentMeta.machineFinishedAt ?? currentMeta.expectedMachineFinishAt ?? Date.now();
    await patchMetadata({
      machineFinishedAt: finishedAt,
      needsHangingAlert: true,
      lastStep: 'HANGING',
    });
    router.replace('/');
  };

  const handleSosRinse = async () => {
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    await startWashCycle({
      categoryId: currentMeta.categoryId,
      categoryName: currentMeta.categoryName ?? 'Enjuague rápido',
      durationMins: 15,
      safeDefault: currentMeta.safeDefault,
    });
  };

  const handleConfirmHung = async () => {
    setSaving(true);
    try {
      const { dryingHours } = await fetchDryingEstimate();
      const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
      const finishedRef = currentMeta.machineFinishedAt ?? currentMeta.expectedMachineFinishAt;
      const hangingReactionMins =
        typeof finishedRef === 'number'
          ? Math.max(0, Math.round((Date.now() - finishedRef) / MS_PER_MIN))
          : 0;

      const pushId = await scheduleNativeAlert(
        'Secado completo',
        'Tu ropa ya debería estar seca según el clima de hoy.',
        dryingHours * 60 * 60
      );

      const ok = await updateBatch(
        'DRYING',
        {
          pendingNotificationId: pushId,
          location: 'CLOTHESLINE',
          dryingStartedAt: Date.now(),
          estimatedDryingMins: dryingHours * 60,
          humanFrictionHangingMins: hangingReactionMins,
          needsHangingAlert: false,
          machineFinishedAt: undefined,
          removedFromWasherAt: undefined,
          lastStep: 'DRYING',
        },
        'STATE_CHANGE',
        { unsetMetadataKeys: ['machineFinishedAt', 'removedFromWasherAt'] }
      );
      if (ok) setFlowStep('DRYING');
    } catch (e) {
      console.error('Error confirmando tendido:', e);
      setErrorMessage('No pudimos pasar la tanda a secado. Intenta de nuevo.');
      setSaving(false);
    }
  };

  const handleDelayRain = async () => {
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    const prevMins = currentMeta.estimatedDryingMins ?? 240;
    const nextMins = prevMins + 120;
    await updateBatch('DRYING', { estimatedDryingMins: nextMins }, 'WEATHER_DELAY');
  };

  const handleConfirmUnloaded = async () => {
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    const dryingStartedAt = currentMeta.dryingStartedAt;
    const estimatedDryingMins = currentMeta.estimatedDryingMins ?? 240;
    let realDryingMinutes = estimatedDryingMins;
    let isAnomalyFiltered = false;

    if (typeof dryingStartedAt === 'number') {
      const rawMins = Math.round((Date.now() - dryingStartedAt) / MS_PER_MIN);
      if (rawMins < 30 || rawMins > estimatedDryingMins * 3) {
        realDryingMinutes = estimatedDryingMins;
        isAnomalyFiltered = true;
      } else {
        realDryingMinutes = rawMins;
      }
    }

    const ok = await updateBatch('READY_TO_FOLD', {
      location: 'ROOM_BUFFER',
      realDryingMinutes,
      isAnomalyFiltered,
      dryingFinishedAt: Date.now(),
      lastStep: 'CLOSURE',
    });
    if (ok) setFlowStep('CLOSURE');
  };

  const handleSelectClosureGoal = async (goal: ClosureGoal) => {
    setClosureGoal(goal);
    await patchMetadata({ foldingStartedAt: Date.now(), closureGoal: goal });
  };

  const handleCompleteClosure = async () => {
    const currentMeta = (batch?.metadata ?? {}) as WashyBatchMetadata;
    const foldingStartedAt = currentMeta.foldingStartedAt;
    const humanFrictionFoldingMins =
      typeof foldingStartedAt === 'number'
        ? Math.max(0, Math.round((Date.now() - foldingStartedAt) / MS_PER_MIN))
        : 0;
    const ok = await updateBatch('DONE', {
      location: currentMeta.closureGoal === 'ELITE' ? 'CLOSET' : 'ROOM_BUFFER',
      humanFrictionFoldingMins,
      foldingCompletedAt: Date.now(),
      lastStep: 'DONE',
    });
    if (ok) {
      setCanStartAnother(true);
      setFlowStep('DONE');
    }
  };

  const handleSaveSoak = async (soakingLocation: SoakingLocation) => {
    const expectedSoakFinishAt = Date.now() + 8 * 60 * MS_PER_MIN;
    const ok = await updateBatch('SOAKING', {
      soakingLocation,
      location: soakingLocation,
      expectedSoakFinishAt,
      lastStep: 'SOAKING',
    });
    if (ok) router.replace('/');
  };

  const backButton = (
    <IconButton
      variant="ghost"
      accessibilityLabel="Volver al inicio"
      onPress={() => router.replace('/')}
      icon={<ChevronLeft size={iconTokens.lg} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
    />
  );

  if (loading) {
    return (
      <RitualScreenShell title="Ritual de lavado" leftAction={backButton}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </RitualScreenShell>
    );
  }

  if (!batch) {
    return (
      <RitualScreenShell title="Ritual de lavado" leftAction={backButton}>
        <InlineNotice
          tone="error"
          title="No encontramos esta tanda"
          message={errorMessage ?? 'Es posible que haya sido cerrada o eliminada.'}
          onRetry={errorMessage ? loadData : undefined}
        />
        <PhysicalButton label="Volver al inicio" variant="primary" onPress={() => router.replace('/')} />
      </RitualScreenShell>
    );
  }

  const meta = (batch.metadata ?? {}) as WashyBatchMetadata;
  const estimatedDryingFinishAt =
    typeof meta.dryingStartedAt === 'number'
      ? meta.dryingStartedAt + (meta.estimatedDryingMins ?? 240) * MS_PER_MIN
      : undefined;

  const adaptiveWashEstimate = estimateWashDurationMins({
    batches: allBatchesList.map((row) => ({
      id: row.id,
      status: row.status,
      metadata: (row.metadata ?? null) as ThroughputBatchMetadata | null,
    })),
    categoryId: meta.categoryId,
    categoryName: meta.categoryName,
    fallbackMins: meta.plannedDurationMins ?? 30,
  });

  const contextTitle =
    (meta.label && meta.label.trim().length > 0 ? meta.label.trim() : null) ??
    (meta.categoryName ? formatCategoryPlainName(meta.categoryName) : null) ??
    'Nueva tanda';

  return (
    <RitualScreenShell title="Ritual de lavado" leftAction={backButton}>
      <View
        style={[
          styles.contextBar,
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        {editingLabel ? (
          <View style={styles.editLabelRow}>
            <TextInput
              value={draftLabel}
              onChangeText={setDraftLabel}
              placeholder="Ej. Ropa del gym, sábanas..."
              placeholderTextColor={colors.muted}
              accessibilityLabel="Nombre de la tanda"
              autoFocus
              style={[
                typography.body,
                styles.labelInput,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderInteractive,
                  color: colors.ink,
                },
              ]}
            />
            <PhysicalButton
              label="Guardar"
              variant="secondary"
              size="compact"
              loading={saving}
              onPress={handleSaveLabel}
            />
          </View>
        ) : (
          <View style={styles.contextHeader}>
            <View style={styles.contextInfo}>
              <View style={styles.contextTitleRow}>
                <StatusPill label={batchCode} tone="neutral" />
                <Text style={[typography.label, { color: colors.ink }]}>{contextTitle}</Text>
              </View>
              <StatusPill
                label={formatBatchRailLabel(batch.status, meta.soakingLocation, meta.location)}
                tone={meta.needsHangingAlert ? 'alert' : 'neutral'}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nombrar o editar nombre de la tanda"
              onPress={() => {
                setDraftLabel(meta.label ?? '');
                setEditingLabel(true);
              }}
              style={[
                styles.editBtn,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderInteractive,
                },
              ]}
            >
              <Pencil size={iconTokens.sm} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />
              <Text style={[typography.meta, { color: colors.ink }]}>
                {meta.label ? 'Editar' : 'Nombrar'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {errorMessage ? (
        <InlineNotice
          tone="error"
          message={errorMessage}
          onRetry={loadData}
          onDismiss={() => setErrorMessage(null)}
        />
      ) : null}

      {flowStep === 'TIME_CHECK' ? (
        <TimeCheckStep saving={saving} onSelectEnergy={handleSelectEnergy} onDefer={handleDefer} />
      ) : null}

      {flowStep === 'ANCHOR' ? (
        <AnchorStep
          onNext={() => handleStepChange('CLASSIFICATION')}
          onBack={() => handleStepChange('TIME_CHECK')}
        />
      ) : null}

      {flowStep === 'CLASSIFICATION' ? (
        <ClassificationStep
          categories={categoriesList}
          loading={categoriesLoading}
          saving={saving}
          semaphoreColor={semaphoreColor}
          onSelectCategory={(cat) =>
            handleSelectCategory({
              categoryId: cat.id,
              categoryName: cat.name,
              durationMins: cat.durationMins,
            })
          }
          onUseSafeDefault={() =>
            handleSelectCategory({
              categoryName: 'Opción segura (Delicado)',
              durationMins: 20,
              safeDefault: true,
            })
          }
          onGoToSoaking={() => handleStepChange('SOAKING')}
          onBack={() => handleStepChange('ANCHOR')}
        />
      ) : null}

      {flowStep === 'TRANSPORT_TO_WASHER' ? (
        <TransportToWasherStep
          categoryLabel={
            meta.categoryName ? formatCategoryPlainName(meta.categoryName) : undefined
          }
          saving={saving}
          onArrived={() => handleStepChange('LOAD_WASHER')}
          onGoToSoaking={() => handleStepChange('SOAKING')}
          onDefer={handleDefer}
          onBack={() => handleStepChange('CLASSIFICATION')}
        />
      ) : null}

      {flowStep === 'LOAD_WASHER' ? (
        <LoadWasherStep
          categoryLabel={
            meta.categoryName ? formatCategoryPlainName(meta.categoryName) : undefined
          }
          plannedDurationMins={adaptiveWashEstimate.estimatedMins}
          historicalSampleCount={
            adaptiveWashEstimate.source === 'historical'
              ? adaptiveWashEstimate.sampleCount
              : undefined
          }
          safeDefault={meta.safeDefault}
          saving={saving}
          onStartWashing={(durationMins) =>
            startWashCycle({
              categoryId: meta.categoryId,
              categoryName: meta.categoryName ?? 'Ropa suave',
              durationMins,
              safeDefault: meta.safeDefault,
            })
          }
          onBack={() => handleStepChange('TRANSPORT_TO_WASHER')}
        />
      ) : null}

      {flowStep === 'SOAKING' ? (
        <SoakingStep
          initialLocation={meta.soakingLocation ?? 'WASHER'}
          saving={saving}
          onSaveSoak={handleSaveSoak}
          onStartWashing={() => setFlowStep('LOAD_WASHER')}
          onBackDashboard={() => router.replace('/')}
        />
      ) : null}

      {flowStep === 'WASHING' ? (
        <WashingStep
          categoryLabel={
            meta.categoryName && formatCategoryPlainName(meta.categoryName) !== contextTitle
              ? formatCategoryPlainName(meta.categoryName)
              : undefined
          }
          expectedFinishAt={meta.expectedMachineFinishAt}
          saving={saving}
          onMarkFinished={handleMarkWashFinished}
          onExtendWash={handleExtendWash}
          onBackDashboard={() => router.replace('/')}
        />
      ) : null}

      {flowStep === 'HANGING' ? (
        <HangingStep
          finishedAtMs={
            meta.location === 'TRANSPORT_BOX_WET'
              ? (meta.removedFromWasherAt ?? meta.machineFinishedAt ?? meta.expectedMachineFinishAt)
              : (meta.machineFinishedAt ?? meta.expectedMachineFinishAt)
          }
          inWetBox={meta.location === 'TRANSPORT_BOX_WET'}
          saving={saving}
          onConfirmHung={handleConfirmHung}
          onMoveToWetBox={handleMoveToWetBox}
          onExtendWash={handleExtendWash}
          onSosRinse={handleSosRinse}
          onDeferHanging={handleDeferHanging}
        />
      ) : null}

      {flowStep === 'DRYING' ? (
        <DryingStep
          categoryLabel={
            meta.categoryName && formatCategoryPlainName(meta.categoryName) !== contextTitle
              ? formatCategoryPlainName(meta.categoryName)
              : undefined
          }
          estimatedFinishAt={estimatedDryingFinishAt}
          inDryBox={meta.location === 'TRANSPORT_BOX_DRY'}
          saving={saving}
          onConfirmUnloaded={handleConfirmUnloaded}
          onUnloadToDryBox={handleUnloadToDryBox}
          onDelayRain={handleDelayRain}
          onBackDashboard={() => router.replace('/')}
        />
      ) : null}

      {flowStep === 'CLOSURE' ? (
        <ClosureStep
          energyLevel={meta.energyLevel}
          selectedGoal={closureGoal}
          showChairPrompt={showChairPrompt}
          cameFromTransportBox={meta.cameFromTransportBox}
          saving={saving}
          onSelectGoal={handleSelectClosureGoal}
          onChangeGoal={() => setClosureGoal(null)}
          onComplete={handleCompleteClosure}
          onDefer={() => router.replace('/')}
        />
      ) : null}

      {flowStep === 'DONE' ? (
        <DoneStep
          canStartAnother={canStartAnother}
          onBackDashboard={() => router.replace('/')}
          onStartNew={() => router.replace('/batch/new')}
        />
      ) : null}
    </RitualScreenShell>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
  },
  contextBar: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
  },
  contextHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  contextInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  contextTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  editBtn: {
    minHeight: layout.hitboxMin,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  editLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  labelInput: {
    flex: 1,
    minHeight: layout.hitboxMin,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
});
