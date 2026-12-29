import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft, Droplets, Search, ShieldCheck, Wind, X } from 'lucide-react';
import {
  IconButton,
  InlineNotice,
  PhysicalButton,
  RitualScreenShell,
  StatusPill,
} from '../src/components/ui';
import { ApiError, createBatch } from '../src/shared/lib/api';
import {
  formatCategoryPlainName,
  formatCycleTypeLabel,
  formatWaterTempLabel,
} from '../src/shared/lib/plainLanguage';
import { useTheme } from '../src/shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography } from '../src/shared/theme/tokens';

interface GarmentEntry {
  id: string;
  name: string;
  category: string;
  temp: string;
  cycle: string;
  synonyms: string[];
}

const COMMON_GARMENTS: GarmentEntry[] = [
  { id: '1', name: 'Jeans y mezclilla', category: 'Armor', temp: 'WARM', cycle: 'NORMAL', synonyms: ['pantalon de lona', 'lona', 'vaqueros', 'pantalon', 'denim'] },
  { id: '2', name: 'Playeras de algodón', category: 'Soft', temp: 'COLD', cycle: 'EXPRESS', synonyms: ['camiseta', 'remera', 't-shirt', 'polo', 'franela'] },
  { id: '3', name: 'Ropa de gimnasio', category: 'Tech', temp: 'COLD', cycle: 'DELICATE', synonyms: ['licras', 'leggings', 'pantaloneta', 'pants', 'deportiva', 'entreno', 'yoga', 'short', 'shorts'] },
  { id: '4', name: 'Suéter de lana', category: 'Delicado', temp: 'COLD', cycle: 'DELICATE', synonyms: ['sueter', 'jersey', 'tejido'] },
  { id: '5', name: 'Toallas', category: 'Armor', temp: 'HOT', cycle: 'HEAVY', synonyms: ['toalla', 'pano', 'toallon'] },
  { id: '6', name: 'Sábanas y edredones', category: 'Armor', temp: 'WARM', cycle: 'NORMAL', synonyms: ['sabanas', 'funda', 'almohada', 'edredon', 'colcha', 'cobija', 'frazada'] },
  { id: '7', name: 'Ropa interior', category: 'Soft', temp: 'WARM', cycle: 'NORMAL', synonyms: ['calzon', 'calzoncillo', 'boxer', 'sosten', 'brasier', 'tanga', 'calcetines', 'tines', 'chones', 'panty'] },
  { id: '8', name: 'Chamarra puffer', category: 'Armor', temp: 'COLD', cycle: 'DELICATE', synonyms: ['chumpa', 'chaqueta', 'casaca', 'abrigo'] },
  { id: '9', name: 'Trajes de baño', category: 'Delicado', temp: 'COLD', cycle: 'DELICATE', synonyms: ['calzoneta', 'traje de bano', 'banador', 'bikini', 'bermuda'] },
  { id: '10', name: 'Shorts casuales', category: 'Soft', temp: 'COLD', cycle: 'NORMAL', synonyms: ['short', 'shorts', 'pantaloneta de vestir', 'bermuda casual', 'caqui', 'lino', 'algodon'] },
];

const QUICK_CHIPS = ['Jeans', 'Playeras', 'Gimnasio', 'Toallas', 'Sábanas', 'Ropa interior', 'Lana'];

function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function DictionaryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'warning' | 'error'; message: string } | null>(null);

  const results = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return [];
    const query = normalizeText(trimmed);
    return COMMON_GARMENTS.filter((g) => {
      return (
        normalizeText(g.name).includes(query) ||
        normalizeText(g.category).includes(query) ||
        g.synonyms.some((syn) => normalizeText(syn).includes(query))
      );
    });
  }, [searchQuery]);

  const handleStartBatch = async (categoryName: string, safeDefault = false) => {
    setSaving(true);
    setNotice(null);
    try {
      const created = await createBatch({
        status: 'BACKLOG',
        priorityScore: 50,
        enforceWipGuard: true,
        metadata: {
          source: 'DICTIONARY',
          garmentCategory: categoryName,
          categoryName,
          safeDefault,
          lastStep: 'TIME_CHECK',
        },
      });
      router.push(`/batch/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const payload = (err.payload ?? {}) as { washerBusy?: boolean };
        setNotice({
          tone: 'warning',
          message: payload.washerBusy
            ? 'La lavadora ya está ocupada. Termina la tanda actual antes de iniciar otra.'
            : 'Ya tienes los 2 espacios ocupados. Cierra una tanda antes de iniciar una nueva.',
        });
        return;
      }
      console.error('Error iniciando tanda desde diccionario:', err);
      setNotice({
        tone: 'error',
        message: 'No pudimos crear la tanda. Revisa tu conexión e intenta de nuevo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const showSafeOption = searchQuery.trim().length > 0 && results.length === 0;

  return (
    <RitualScreenShell
      title="Telas y cuidados"
      leftAction={
        <IconButton
          variant="ghost"
          accessibilityLabel="Volver"
          onPress={() => router.back()}
          icon={<ChevronLeft size={iconTokens.lg} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
        />
      }
    >
      <View
        style={[
          styles.searchBox,
          {
            backgroundColor: colors.surface,
            borderColor: searchFocused ? colors.focusRing : colors.borderInteractive,
            borderWidth: searchFocused ? 2 : 1,
          },
        ]}
      >
        <Search size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
        <TextInput
          style={[
            typography.body,
            styles.searchInput,
            { color: colors.ink },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null,
          ]}
          placeholder="Buscar jeans, lana, gimnasio..."
          placeholderTextColor={colors.muted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          accessibilityLabel="Buscar prenda o tela"
        />
        {searchQuery.length > 0 ? (
          <IconButton
            variant="ghost"
            accessibilityLabel="Limpiar búsqueda"
            onPress={() => setSearchQuery('')}
            icon={<X size={iconTokens.sm} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />}
          />
        ) : null}
      </View>

      {notice ? (
        <InlineNotice
          tone={notice.tone}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      ) : null}

      {searchQuery.trim().length === 0 ? (
        <View style={styles.emptyBlock}>
          <Text style={[typography.section, { color: colors.ink }]}>
            ¿Dudas con una prenda?
          </Text>
          <Text style={[typography.body, { color: colors.muted }]}>
            Elige una búsqueda rápida o escribe la tela. Si no aparece, te daremos la opción segura.
          </Text>
          <View style={styles.chipsWrap}>
            {QUICK_CHIPS.map((chip) => (
              <Pressable
                key={chip}
                accessibilityRole="button"
                accessibilityLabel={`Buscar ${chip}`}
                onPress={() => setSearchQuery(chip)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: pressed ? colors.surfaceElevated : colors.surface,
                    borderColor: colors.borderInteractive,
                  },
                ]}
              >
                <Text style={[typography.label, { color: colors.ink }]}>{chip}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {results.map((item) => (
        <View
          key={item.id}
          style={[
            styles.resultCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <Text style={[typography.section, { color: colors.ink }]}>{item.name}</Text>

          <View style={styles.pillsRow}>
            <StatusPill label={formatCategoryPlainName(item.category)} tone="neutral" />
            <StatusPill
              label={formatWaterTempLabel(item.temp)}
              tone="neutral"
              icon={<Droplets size={iconTokens.sm} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />}
            />
            <StatusPill
              label={formatCycleTypeLabel(item.cycle)}
              tone="neutral"
              icon={<Wind size={iconTokens.sm} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />}
            />
          </View>

          <PhysicalButton
            label={`Usar en una tanda (${formatCategoryPlainName(item.category)})`}
            variant="secondary"
            size="compact"
            loading={saving}
            onPress={() => handleStartBatch(formatCategoryPlainName(item.category))}
          />
        </View>
      ))}

      {showSafeOption ? (
        <View
          style={[
            styles.safeCard,
            {
              backgroundColor: colors.statusViableBg,
              borderColor: colors.statusViableBorder,
            },
          ]}
        >
          <View style={styles.safeHeader}>
            <ShieldCheck
              size={iconTokens.lg}
              color={colors.statusViableInk}
              strokeWidth={iconTokens.strokeWidth}
            />
            <Text style={[typography.section, styles.flexOne, { color: colors.statusViableInk }]}>
              No encontramos esa prenda. Usa la opción segura.
            </Text>
          </View>

          <Text style={[typography.body, { color: colors.ink }]}>
            Evita la duda y protege tus fibras usando la combinación más cuidadosa:
          </Text>

          <View style={styles.pillsRow}>
            <StatusPill label="Agua fría" tone="viable" />
            <StatusPill label="Ciclo delicado" tone="viable" />
          </View>

          <PhysicalButton
            label="Iniciar tanda con opción segura"
            variant="primary"
            loading={saving}
            onPress={() => handleStartBatch('Opción segura (Delicado)', true)}
          />
        </View>
      ) : null}
    </RitualScreenShell>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    minHeight: layout.primaryCtaMinHeight - 8,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: layout.hitboxMin,
  },
  emptyBlock: {
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  chip: {
    minHeight: layout.hitboxMin,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  safeCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  safeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  flexOne: {
    flex: 1,
  },
});
