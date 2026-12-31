import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  Archive,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Box,
  CheckCircle2,
  Clock,
  Cloud,
  CloudRain,
  Coffee,
  Droplets,
  Headphones,
  HelpCircle,
  Inbox,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Shirt,
  Truck,
  Wind,
  Zap,
} from 'lucide-react';
import type { SemaphoreColor } from 'washy-core/src/rules/semaphore';
import {
  CategoryCard,
  InlineNotice,
  PhysicalButton,
  PipelineStepper,
  StatusPill,
} from '../../components/ui';
import {
  formatCategoryPlainName,
  formatClockTime,
} from '../../shared/lib/plainLanguage';
import { useTheme } from '../../shared/theme/ThemeProvider';
import { iconTokens, radius, spacing, typography } from '../../shared/theme/tokens';
import {
  getSuggestedClosureGoal,
  type CategoryOption,
  type ClosureGoal,
  type EnergyLevel,
  type SoakingLocation,
} from './types';

function renderCategoryIcon(idOrName: string, color: string) {
  const key = idOrName.toLowerCase();
  if (key.includes('tech')) {
    return <Zap size={iconTokens.md} color={color} strokeWidth={iconTokens.strokeWidth} />;
  }
  if (key.includes('armor')) {
    return <Shield size={iconTokens.md} color={color} strokeWidth={iconTokens.strokeWidth} />;
  }
  return <Cloud size={iconTokens.md} color={color} strokeWidth={iconTokens.strokeWidth} />;
}

function getCategoryHint(idOrName: string): string {
  const key = idOrName.toLowerCase();
  if (key.includes('tech')) return 'Ropa deportiva y sintética. Sin suavizante.';
  if (key.includes('armor')) return 'Jeans, toallas, sábanas y carga pesada.';
  return 'Algodón, playeras, ropa interior y uso diario.';
}

/* ===========================
 * Paso 1 · Energía (TIME_CHECK)
 * =========================== */
export function TimeCheckStep({
  saving,
  onSelectEnergy,
  onDefer,
}: {
  saving: boolean;
  onSelectEnergy: (level: EnergyLevel) => void;
  onDefer: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={1} totalSteps={9} stepLabel="Energía de hoy" />

      <View style={styles.headingBlock}>
        <Text style={[typography.display, { color: colors.ink }]}>
          ¿Cuánta energía tienes hoy?
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Sin respuestas incorrectas. Usamos esto para sugerir un cierre realista.
        </Text>
      </View>

      <View style={styles.group}>
        <CategoryCard
          accessibilityRole="button"
          title="Baja"
          subtitle="Solo lo esencial; al final te sugeriremos cierre express."
          icon={<BatteryLow size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
          onPress={() => onSelectEnergy('LOW')}
        />
        <CategoryCard
          accessibilityRole="button"
          title="Media"
          subtitle="Ritmo tranquilo y manejable para una tanda normal."
          icon={<BatteryMedium size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
          onPress={() => onSelectEnergy('MEDIUM')}
        />
        <CategoryCard
          accessibilityRole="button"
          title="Alta"
          subtitle="Buena energía para cerrar con calma y guardar en el clóset."
          icon={<BatteryFull size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
          onPress={() => onSelectEnergy('HIGH')}
        />
      </View>

      <PhysicalButton
        label="Mejor en otro momento"
        variant="ghost"
        loading={saving}
        onPress={onDefer}
        accessibilityHint="Guarda esta intención para después sin afectar nada"
      />
    </View>
  );
}

/* ===========================
 * Paso 2 · Ancla Sensorial (ANCHOR)
 * =========================== */
export function AnchorStep({
  onNext,
  onBack,
}: {
  onNext: () => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={2} totalSteps={9} stepLabel="Preparar el ambiente" />

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={styles.iconPair}>
          <View style={[styles.iconBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle }]}>
            <Headphones size={iconTokens.lg} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          </View>
          <View style={[styles.iconBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle }]}>
            <Coffee size={iconTokens.lg} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          </View>
        </View>

        <Text style={[typography.display, { color: colors.ink }]}>
          Activa tu modo ritual
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Ponte audífonos con música o un podcast y ten agua o café cerca. Solo somos tú, el sonido y las fibras.
        </Text>
      </View>

      <View style={styles.group}>
        <PhysicalButton label="Listo, ya estoy en la zona" variant="primary" onPress={onNext} />
        <PhysicalButton label="Volver" variant="ghost" onPress={onBack} />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 3 · Clasificación (CLASSIFICATION)
 * =========================== */
export function ClassificationStep({
  categories,
  loading,
  saving,
  semaphoreColor,
  onSelectCategory,
  onUseSafeDefault,
  onGoToSoaking,
  onBack,
}: {
  categories: CategoryOption[];
  loading: boolean;
  saving: boolean;
  semaphoreColor: SemaphoreColor;
  onSelectCategory: (category: CategoryOption) => void;
  onUseSafeDefault: () => void;
  onGoToSoaking: () => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  const [showHelp, setShowHelp] = useState(false);

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={3} totalSteps={9} stepLabel="Clasificar carga" />

      <View style={styles.headingBlock}>
        <Text style={[typography.display, { color: colors.ink }]}>
          ¿Qué vas a meter hoy?
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Separa por uso y peso, no por colores. Si mezclas telas delicadas, usa bolsa de malla.
        </Text>
      </View>

      {semaphoreColor === 'RED' ? (
        <InlineNotice
          tone="warning"
          title="Poca luz solar hoy"
          message="Si prefieres no secar adentro, puedes dejar la ropa en remojo nocturno y lavarla mañana."
        />
      ) : null}

      {loading ? (
        <ActivityIndicator size="large" color={colors.accent} />
      ) : (
        <View style={styles.group}>
          {categories.map((cat) => (
            <CategoryCard
              key={cat.id}
              accessibilityRole="button"
              title={formatCategoryPlainName(cat.name)}
              subtitle={getCategoryHint(cat.id + ' ' + cat.name)}
              meta={`${cat.durationMins} min`}
              icon={renderCategoryIcon(cat.id + ' ' + cat.name, colors.accent)}
              onPress={() => onSelectCategory(cat)}
            />
          ))}
        </View>
      )}

      <View style={styles.group}>
        <PhysicalButton
          label={showHelp ? 'Ocultar guía rápida' : '¿Tienes dudas con una prenda?'}
          variant="secondary"
          size="compact"
          icon={<HelpCircle size={iconTokens.md} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
          onPress={() => setShowHelp((prev) => !prev)}
        />

        {showHelp ? (
          <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderInteractive }]}>
            <Text style={[typography.section, { color: colors.ink }]}>
              Guía rápida de 10 segundos
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Si estira o es deportiva: Ropa deportiva (sin suavizante).
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Si es pesada o rasposa (jeans, toallas): Ropa resistente.
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Si es algodón suave o de uso diario: Ropa suave.
            </Text>
            <PhysicalButton
              label="Usar opción segura (agua fría, 20 min)"
              variant="secondary"
              size="compact"
              loading={saving}
              icon={<ShieldCheck size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
              onPress={onUseSafeDefault}
            />
          </View>
        ) : null}

        <PhysicalButton
          label="Dejar en remojo nocturno"
          variant="secondary"
          size="compact"
          loading={saving}
          onPress={onGoToSoaking}
        />

        <PhysicalButton label="Volver" variant="ghost" onPress={onBack} />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 4 · Transporte a lavadora (TRANSPORT_TO_WASHER)
 * =========================== */
export function TransportToWasherStep({
  categoryLabel,
  saving,
  onArrived,
  onGoToSoaking,
  onDefer,
  onBack,
}: {
  categoryLabel?: string;
  saving: boolean;
  onArrived: () => void;
  onGoToSoaking: () => void;
  onDefer: () => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={4} totalSteps={9} stepLabel="Llevar a lavadora" />

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle }]}>
          <Truck size={iconTokens.lg} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
        </View>
        {categoryLabel ? <StatusPill label={categoryLabel} tone="neutral" /> : null}
        <Text style={[typography.display, { color: colors.ink }]}>
          Lleva la ropa a la lavadora
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Pon la carga en tu caja de transporte y llévala hasta la zona de lavado. Todavía no empezamos a contar el tiempo.
        </Text>
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label="Ya estoy frente a la lavadora"
          variant="primary"
          loading={saving}
          onPress={onArrived}
        />
        <PhysicalButton
          label="Prefiero dejarla en remojo nocturno"
          variant="secondary"
          size="compact"
          loading={saving}
          onPress={onGoToSoaking}
        />
        <PhysicalButton
          label="Guardar para después (volver al inicio)"
          variant="ghost"
          loading={saving}
          onPress={onDefer}
        />
        <PhysicalButton label="Cambiar categoría" variant="ghost" onPress={onBack} />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 5 · Cargar y encender (LOAD_WASHER)
 * =========================== */
export function LoadWasherStep({
  categoryLabel,
  plannedDurationMins,
  historicalSampleCount,
  safeDefault,
  saving,
  onStartWashing,
  onBack,
}: {
  categoryLabel?: string;
  plannedDurationMins: number;
  historicalSampleCount?: number;
  safeDefault?: boolean;
  saving: boolean;
  onStartWashing: (durationMins: number) => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  const [durationMins, setDurationMins] = useState<number>(Math.max(10, plannedDurationMins || 30));
  const previewFinish = formatClockTime(Date.now() + durationMins * 60 * 1000);

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={5} totalSteps={9} stepLabel="Cargar y encender" />

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle }]}>
          <Clock size={iconTokens.lg} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
        </View>
        {categoryLabel ? (
          <StatusPill
            label={safeDefault ? `${categoryLabel} · Agua fría` : categoryLabel}
            tone="neutral"
          />
        ) : null}
        <Text style={[typography.display, { color: colors.ink }]}>
          Carga la lavadora y enciéndela
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Usa máximo 2 cucharadas de detergente y sin suavizante. El reloj empieza solo cuando pulses iniciar.
        </Text>

        <View style={styles.durationBlock}>
          <Text style={[typography.label, { color: colors.ink }]}>
            Duración del ciclo real
          </Text>
          <View style={styles.durationControls}>
            <PhysicalButton
              label="10 min"
              variant="secondary"
              size="compact"
              accessibilityLabel="Restar 10 min"
              icon={<Minus size={iconTokens.sm} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
              onPress={() => setDurationMins((prev) => Math.max(10, prev - 10))}
            />
            <Text style={[typography.title, styles.tabular, styles.durationValue, { color: colors.ink }]}>
              {durationMins} min
            </Text>
            <PhysicalButton
              label="10 min"
              variant="secondary"
              size="compact"
              accessibilityLabel="Sumar 10 min"
              icon={<Plus size={iconTokens.sm} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
              onPress={() => setDurationMins((prev) => Math.min(180, prev + 10))}
            />
          </View>
          <Text style={[typography.meta, styles.tabular, { color: colors.accent }]}>
            Si la enciendes ahora, termina aprox. a las {previewFinish}
          </Text>
          {typeof historicalSampleCount === 'number' && historicalSampleCount >= 3 ? (
            <Text style={[typography.meta, { color: colors.muted }]}>
              Estimado con base en tus últimas {historicalSampleCount} tandas reales.
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label="Ya encendí la lavadora"
          variant="primary"
          loading={saving}
          onPress={() => onStartWashing(durationMins)}
        />
        <PhysicalButton label="Volver" variant="ghost" onPress={onBack} />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 3B · Remojo (SOAKING)
 * =========================== */
export function SoakingStep({
  initialLocation,
  saving,
  onSaveSoak,
  onStartWashing,
  onBackDashboard,
}: {
  initialLocation: SoakingLocation;
  saving: boolean;
  onSaveSoak: (location: SoakingLocation) => void;
  onStartWashing: () => void;
  onBackDashboard: () => void;
}) {
  const { colors } = useTheme();
  const [location, setLocation] = useState<SoakingLocation>(initialLocation);

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={4} totalSteps={9} stepLabel="Remojo nocturno" />

      <View style={styles.headingBlock}>
        <Text style={[typography.display, { color: colors.ink }]}>
          Remojo tranquilo
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Evita camisas delicadas. Usa máximo 2 cucharadas de detergente y elige dónde queda la ropa.
        </Text>
      </View>

      <View style={styles.group}>
        <CategoryCard
          title="En la lavadora"
          subtitle="La máquina queda reservada hasta mañana."
          selected={location === 'WASHER'}
          icon={
            <Droplets
              size={iconTokens.md}
              color={location === 'WASHER' ? colors.onAccent : colors.accent}
              strokeWidth={iconTokens.strokeWidth}
            />
          }
          onPress={() => setLocation('WASHER')}
        />
        <CategoryCard
          title="En una cubeta"
          subtitle="La lavadora queda libre para otras cargas."
          selected={location === 'BUCKET'}
          icon={
            <Droplets
              size={iconTokens.md}
              color={location === 'BUCKET' ? colors.onAccent : colors.accent}
              strokeWidth={iconTokens.strokeWidth}
            />
          }
          onPress={() => setLocation('BUCKET')}
        />
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label="Ya encendí la lavadora"
          variant="primary"
          loading={saving}
          onPress={onStartWashing}
        />
        <PhysicalButton
          label="Guardar remojo y volver al inicio"
          variant="secondary"
          loading={saving}
          onPress={() => onSaveSoak(location)}
        />
        <PhysicalButton label="Volver al inicio" variant="ghost" onPress={onBackDashboard} />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 6 · Lavando (WASHING)
 * =========================== */
export function WashingStep({
  categoryLabel,
  expectedFinishAt,
  saving,
  onMarkFinished,
  onExtendWash,
  onBackDashboard,
}: {
  categoryLabel?: string;
  expectedFinishAt?: number;
  saving: boolean;
  onMarkFinished: () => void;
  onExtendWash: (extraMins: number) => void;
  onBackDashboard: () => void;
}) {
  const { colors } = useTheme();
  const finishClock = expectedFinishAt ? formatClockTime(expectedFinishAt) : null;

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={6} totalSteps={9} stepLabel="Lavadora en marcha" />

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.statusViableBg, borderColor: colors.statusViableBorder }]}>
          <Droplets size={iconTokens.lg} color={colors.statusViableInk} strokeWidth={iconTokens.strokeWidth} />
        </View>
        {categoryLabel ? <StatusPill label={categoryLabel} tone="neutral" /> : null}
        <Text style={[typography.display, { color: colors.ink }]}>
          Lavadora en marcha
        </Text>
        <Text style={[typography.title, styles.tabular, { color: colors.accent }]}>
          {finishClock ? `Termina aprox. a las ${finishClock}` : 'Ciclo en progreso'}
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Si el ciclo real tarda más de lo esperado, puedes sumar minutos sin marcarla como terminada.
        </Text>
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label="La lavadora ya terminó"
          variant="primary"
          loading={saving}
          onPress={onMarkFinished}
        />
        <View style={styles.extendBlock}>
          <Text style={[typography.meta, { color: colors.muted }]}>
            ¿Sigue lavando? Sumar tiempo:
          </Text>
          <View style={styles.extendRow}>
            <View style={styles.flexButton}>
              <PhysicalButton
                label="+15 min"
                variant="secondary"
                size="compact"
                accessibilityLabel="Sigue lavando, +15 min"
                loading={saving}
                onPress={() => onExtendWash(15)}
              />
            </View>
            <View style={styles.flexButton}>
              <PhysicalButton
                label="+30 min"
                variant="secondary"
                size="compact"
                accessibilityLabel="Sigue lavando, +30 min"
                loading={saving}
                onPress={() => onExtendWash(30)}
              />
            </View>
          </View>
        </View>
        <PhysicalButton
          label="Volver al inicio (sigue lavando)"
          variant="ghost"
          onPress={onBackDashboard}
        />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 7 · Sacar y colgar (HANGING)
 * =========================== */
export function HangingStep({
  finishedAtMs,
  inWetBox,
  saving,
  onConfirmHung,
  onMoveToWetBox,
  onExtendWash,
  onSosRinse,
  onDeferHanging,
}: {
  finishedAtMs?: number;
  inWetBox?: boolean;
  saving: boolean;
  onConfirmHung: () => void;
  onMoveToWetBox: () => void;
  onExtendWash: (extraMins: number) => void;
  onSosRinse: () => void;
  onDeferHanging: () => void;
}) {
  const { colors } = useTheme();
  const elapsedMs = finishedAtMs ? Math.max(0, Date.now() - finishedAtMs) : 0;
  const needsSosRinse = !inWetBox && elapsedMs >= 3 * 60 * 60 * 1000;
  const finishedClock = finishedAtMs ? formatClockTime(finishedAtMs) : null;

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={7} totalSteps={9} stepLabel="Sacar y colgar" />

      <InlineNotice
        tone={needsSosRinse ? 'error' : 'warning'}
        title={
          inWetBox
            ? 'Ropa húmeda en la caja de transporte'
            : needsSosRinse
              ? 'Ropa húmeda por varias horas'
              : 'Ropa lista según la hora estimada'
        }
        message={
          inWetBox
            ? 'La lavadora ya está libre. Cuelga la ropa pronto para evitar olor a humedad en la caja.'
            : finishedClock
              ? `Estaba estimada para las ${finishedClock}. Si la lavadora sigue trabajando, suma minutos abajo.`
              : 'Si terminó, sácala del tambor. Si todavía está lavando, suma minutos abajo.'
        }
      />

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <Text style={[typography.section, { color: colors.ink }]}>
          Antes de colgar cada prenda
        </Text>
        <View style={styles.careRow}>
          <Shirt size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          <Text style={[typography.body, styles.flexText, { color: colors.muted }]}>
            Voltea al revés las prendas con color o estampado para protegerlas del sol.
          </Text>
        </View>
        <View style={styles.careRow}>
          <Wind size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          <Text style={[typography.body, styles.flexText, { color: colors.muted }]}>
            Da 2 sacudidas firmes antes de tender para evitar arrugas.
          </Text>
        </View>
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label="Ya colgué toda la tanda"
          variant="primary"
          loading={saving}
          onPress={onConfirmHung}
        />
        {!inWetBox ? (
          <>
            <PhysicalButton
              label="La saqué a la caja (lavadora libre)"
              variant="secondary"
              loading={saving}
              icon={<Box size={iconTokens.md} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
              onPress={onMoveToWetBox}
            />
            <View style={styles.extendBlock}>
              <Text style={[typography.meta, { color: colors.muted }]}>
                ¿Sigue lavando? Sumar tiempo:
              </Text>
              <View style={styles.extendRow}>
                <View style={styles.flexButton}>
                  <PhysicalButton
                    label="+15 min"
                    variant="secondary"
                    size="compact"
                    accessibilityLabel="Sigue lavando, +15 min"
                    loading={saving}
                    onPress={() => onExtendWash(15)}
                  />
                </View>
                <View style={styles.flexButton}>
                  <PhysicalButton
                    label="+30 min"
                    variant="secondary"
                    size="compact"
                    accessibilityLabel="Sigue lavando, +30 min"
                    loading={saving}
                    onPress={() => onExtendWash(30)}
                  />
                </View>
              </View>
            </View>
          </>
        ) : null}
        {needsSosRinse ? (
          <PhysicalButton
            label="Rescate: hacer enjuague rápido (15 min)"
            variant="secondary"
            loading={saving}
            icon={<RefreshCw size={iconTokens.md} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
            onPress={onSosRinse}
          />
        ) : null}
        <PhysicalButton
          label={inWetBox ? 'Seguiré en un momento (volver al inicio)' : 'Aún no puedo colgar (volver al inicio)'}
          variant="ghost"
          onPress={onDeferHanging}
        />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 8 · Secando y transporte (DRYING)
 * =========================== */
export function DryingStep({
  categoryLabel,
  estimatedFinishAt,
  inDryBox,
  saving,
  onConfirmUnloaded,
  onUnloadToDryBox,
  onDelayRain,
  onBackDashboard,
}: {
  categoryLabel?: string;
  estimatedFinishAt?: number;
  inDryBox?: boolean;
  saving: boolean;
  onConfirmUnloaded: () => void;
  onUnloadToDryBox: () => void;
  onDelayRain: () => void;
  onBackDashboard: () => void;
}) {
  const { colors } = useTheme();
  const finishClock = estimatedFinishAt ? formatClockTime(estimatedFinishAt) : null;

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={8} totalSteps={9} stepLabel={inDryBox ? 'Subir al cuarto' : 'Secándose'} />

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle }]}>
          {inDryBox ? (
            <Box size={iconTokens.lg} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          ) : (
            <Wind size={iconTokens.lg} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          )}
        </View>
        {categoryLabel ? <StatusPill label={categoryLabel} tone="neutral" /> : null}
        <Text style={[typography.display, { color: colors.ink }]}>
          {inDryBox ? 'Ropa en caja de transporte' : 'Secándose al aire'}
        </Text>
        <Text style={[typography.title, styles.tabular, { color: colors.accent }]}>
          {inDryBox
            ? 'El tendedero ya está libre'
            : finishClock
              ? `Lista aprox. a las ${finishClock}`
              : 'Secado en curso'}
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          {inDryBox
            ? 'Cuando puedas, sube la caja al cuarto para poder doblarla y liberar la caja.'
            : 'La lavadora ya está libre. Cuando esté seca, descuelga toda la tanda de una vez para liberar la cuerda.'}
        </Text>
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label={inDryBox ? 'Ya subí la caja al cuarto' : 'Ya descolgué y subí al cuarto'}
          variant="primary"
          loading={saving}
          onPress={onConfirmUnloaded}
        />
        {!inDryBox ? (
          <>
            <PhysicalButton
              label="Descolgué en la caja (aún abajo)"
              variant="secondary"
              loading={saving}
              icon={<Box size={iconTokens.md} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
              onPress={onUnloadToDryBox}
            />
            <PhysicalButton
              label="Se nubló · agregar 2 horas"
              variant="secondary"
              size="compact"
              loading={saving}
              icon={<CloudRain size={iconTokens.md} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
              onPress={onDelayRain}
            />
          </>
        ) : null}
        <PhysicalButton
          label={inDryBox ? 'Subir después (volver al inicio)' : 'Volver al inicio (seguir secando)'}
          variant="ghost"
          onPress={onBackDashboard}
        />
      </View>
    </View>
  );
}

/* ===========================
 * Paso 5B · Cierre Elástico (CLOSURE)
 * =========================== */
export function ClosureStep({
  energyLevel,
  selectedGoal,
  showChairPrompt,
  cameFromTransportBox,
  saving,
  onSelectGoal,
  onChangeGoal,
  onComplete,
  onDefer,
}: {
  energyLevel?: EnergyLevel;
  selectedGoal: ClosureGoal | null;
  showChairPrompt: boolean;
  cameFromTransportBox?: boolean;
  saving: boolean;
  onSelectGoal: (goal: ClosureGoal) => void;
  onChangeGoal: () => void;
  onComplete: () => void;
  onDefer: () => void;
}) {
  const { colors } = useTheme();
  const suggested = getSuggestedClosureGoal(energyLevel);

  if (!selectedGoal) {
    return (
      <View style={styles.section}>
        <PipelineStepper currentStep={9} totalSteps={9} stepLabel="Cierre sin culpa" />

        <View style={styles.headingBlock}>
          <Text style={[typography.display, { color: colors.ink }]}>
            Ropa en el cuarto
          </Text>
          <Text style={[typography.body, { color: colors.muted }]}>
            El tendedero ya está libre. Los tres niveles cierran la tanda por completo.
          </Text>
        </View>

        {showChairPrompt ? (
          <InlineNotice
            tone="info"
            title="Aviso de espacio"
            message="Si aún quedan prendas de la tanda anterior en la silla, cuélgalas rápido o úsalas hoy antes de colocar esta tanda."
          />
        ) : null}

        {cameFromTransportBox ? (
          <InlineNotice
            tone="info"
            title="Caja de transporte en uso"
            message="Al vaciarla y doblar, devuelve la caja vacía a su lugar para la siguiente tanda."
          />
        ) : null}

        <View style={styles.group}>
          <CategoryCard
            accessibilityRole="button"
            title="Mini · Doblado express"
            subtitle="Un pliegue rápido a la mitad y apilada en silla limpia o canasta."
            meta={suggested === 'MINI' ? 'Sugerida hoy' : undefined}
            icon={<Package size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
            onPress={() => onSelectGoal('MINI')}
          />
          <CategoryCard
            accessibilityRole="button"
            title="Plus · Solo lo urgente"
            subtitle="Dobla las 3 a 5 prendas clave de la semana y deja el resto prolijo."
            meta={suggested === 'PLUS' ? 'Sugerida hoy' : undefined}
            icon={<Inbox size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
            onPress={() => onSelectGoal('PLUS')}
          />
          <CategoryCard
            accessibilityRole="button"
            title="Elite · Todo en el clóset"
            subtitle="Doblado completo y guardado vertical en sus repisas o ganchos."
            meta={suggested === 'ELITE' ? 'Sugerida hoy' : undefined}
            icon={<Archive size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />}
            onPress={() => onSelectGoal('ELITE')}
          />
        </View>

        <PhysicalButton
          label="Doblar más tarde (volver al inicio)"
          variant="ghost"
          onPress={onDefer}
        />
      </View>
    );
  }

  const goalTitle =
    selectedGoal === 'MINI'
      ? 'Meta Mini: doblado express'
      : selectedGoal === 'PLUS'
        ? 'Meta Plus: solo lo urgente'
        : 'Meta Elite: clóset completo';

  const goalDesc =
    selectedGoal === 'MINI'
      ? 'Dobla cada prenda a la mitad (un pliegue rápido) y apílala en la silla limpia o canasta. Toma solo unos minutos.'
      : selectedGoal === 'PLUS'
        ? 'Dobla únicamente las 3 a 5 prendas que usarás esta semana. El resto déjalo ordenado.'
        : 'Dobla cada prenda y ubícala en su lugar dentro del clóset o en ganchos.';

  return (
    <View style={styles.section}>
      <PipelineStepper currentStep={9} totalSteps={9} stepLabel="Ejecutar cierre" />

      <View style={styles.headingBlock}>
        <Text style={[typography.display, { color: colors.ink }]}>{goalTitle}</Text>
        <View style={styles.careRow}>
          <Headphones size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
          <Text style={[typography.body, styles.flexText, { color: colors.muted }]}>
            Ponte música o un podcast para hacer más ligero el movimiento repetitivo.
          </Text>
        </View>
      </View>

      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.statusViableBorder }]}>
        <Text style={[typography.label, { color: colors.statusViableInk }]}>
          Tu compromiso de hoy
        </Text>
        <Text style={[typography.body, { color: colors.ink }]}>{goalDesc}</Text>
      </View>

      <View style={styles.group}>
        <PhysicalButton
          label="Listo, ya terminé de doblar"
          variant="primary"
          loading={saving}
          onPress={onComplete}
        />
        <PhysicalButton
          label="Cambiar meta de cierre"
          variant="ghost"
          onPress={onChangeGoal}
        />
      </View>
    </View>
  );
}

/* ===========================
 * Paso Final · Completado (DONE)
 * =========================== */
export function DoneStep({
  canStartAnother,
  onBackDashboard,
  onStartNew,
}: {
  canStartAnother: boolean;
  onBackDashboard: () => void;
  onStartNew: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <View style={[styles.surfaceCard, { backgroundColor: colors.surface, borderColor: colors.statusViableBorder }]}>
        <View style={[styles.iconBadge, { backgroundColor: colors.statusViableBg, borderColor: colors.statusViableBorder }]}>
          <CheckCircle2 size={iconTokens.lg} color={colors.statusViableInk} strokeWidth={iconTokens.strokeWidth} />
        </View>
        <Text style={[typography.display, { color: colors.ink }]}>
          Ritual cerrado
        </Text>
        <Text style={[typography.body, { color: colors.muted }]}>
          Un paso más hacia el orden sin culpa. Disfruta tu ropa limpia.
        </Text>
      </View>

      <View style={styles.group}>
        <PhysicalButton label="Volver al inicio" variant="primary" onPress={onBackDashboard} />
        {canStartAnother ? (
          <PhysicalButton label="Iniciar otra tanda" variant="secondary" onPress={onStartNew} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.xl,
  },
  headingBlock: {
    gap: spacing.sm,
  },
  group: {
    gap: spacing.md,
  },
  surfaceCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  iconPair: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  careRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  flexText: {
    flex: 1,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  durationBlock: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  durationControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  durationValue: {
    textAlign: 'center',
    minWidth: 80,
  },
  extendBlock: {
    gap: spacing.xs,
  },
  extendRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
});
