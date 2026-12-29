import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react';
import {
  countActiveWip,
  isWasherOccupied,
  type ReconcilableBatchMetadata,
} from 'washy-core/src/rules/reconciliation';
import { IconButton, InlineNotice, PhysicalButton, RitualScreenShell } from '../../src/components/ui';
import { ApiError, createBatch, fetchBootstrap } from '../../src/shared/lib/api';
import { useTheme } from '../../src/shared/theme/ThemeProvider';
import { iconTokens, spacing } from '../../src/shared/theme/tokens';

export default function NewBatchScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const initBatch = useCallback(async () => {
    setErrorMessage(null);
    try {
      const { batches: allBatches } = await fetchBootstrap();

      const activeCount = countActiveWip(allBatches);
      const washerBusy = isWasherOccupied(
        allBatches.map((b) => ({
          status: b.status,
          metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
        }))
      );
      if (activeCount >= 2 || washerBusy) {
        router.replace('/');
        return;
      }

      const existingBacklog = allBatches
        .filter((b) => b.status === 'BACKLOG')
        .sort((a, b) => {
          const pDiff = (b.priorityScore ?? 0) - (a.priorityScore ?? 0);
          if (pDiff !== 0) return pDiff;
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        });

      let targetBatchId: string;

      if (existingBacklog.length > 0) {
        targetBatchId = existingBacklog[0].id;
      } else {
        const created = await createBatch({
          status: 'BACKLOG',
          priorityScore: 0,
          enforceWipGuard: true,
          metadata: { intentionType: 'IMMEDIATE', lastStep: 'TIME_CHECK' },
        });
        targetBatchId = created.id;
      }

      router.replace(`/batch/${targetBatchId}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        router.replace('/');
        return;
      }
      console.error('Error inicializando tanda:', e);
      setErrorMessage('No pudimos preparar la tanda. Revisa tu conexión e intenta de nuevo.');
    }
  }, [router]);

  useEffect(() => {
    initBatch();
  }, [initBatch]);

  return (
    <RitualScreenShell
      title="Preparando ritual"
      leftAction={
        <IconButton
          variant="ghost"
          accessibilityLabel="Volver al inicio"
          onPress={() => router.replace('/')}
          icon={<ChevronLeft size={iconTokens.lg} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
        />
      }
    >
      {errorMessage ? (
        <View style={styles.errorBlock}>
          <InlineNotice tone="error" message={errorMessage} onRetry={initBatch} />
          <PhysicalButton label="Volver al inicio" variant="secondary" onPress={() => router.replace('/')} />
        </View>
      ) : (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      )}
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
  errorBlock: {
    gap: spacing.lg,
  },
});
