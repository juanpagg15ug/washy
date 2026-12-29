import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Bell,
  BellOff,
  Calendar,
  ChevronLeft,
  Clock,
  Feather,
  LogOut,
  Monitor,
  Moon,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  CategoryCard,
  IconButton,
  InlineNotice,
  PhysicalButton,
  RitualScreenShell,
} from '../src/components/ui';
import { useAuth } from '../src/shared/auth/AuthProvider';
import {
  fetchPushPublicKey,
  fetchSettings,
  saveSettings,
  sendTestPush,
} from '../src/shared/lib/api';
import {
  disableWebPushOnDevice,
  enableWebPushOnDevice,
  getCurrentWebPushEndpoint,
  getWebNotificationPermission,
  isWebPushSupported,
} from '../src/shared/lib/push';
import { formatNaggingProfileLabel } from '../src/shared/lib/plainLanguage';
import { useTheme } from '../src/shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography, type ThemeMode } from '../src/shared/theme/tokens';

type ReminderProfile = 'SOFT' | 'MEDIUM' | 'HARD';

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, mode, setMode } = useTheme();
  const { authRequired, authenticated, user, signOut } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const [profile, setProfile] = useState<ReminderProfile>('MEDIUM');
  const [autoDoneDaysThreshold, setAutoDoneDaysThreshold] = useState<number>(3);
  const [defaultWasherMins, setDefaultWasherMins] = useState<number>(30);

  const [pushConfigured, setPushConfigured] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    message: string;
  } | null>(null);
  const pushSupported = isWebPushSupported();

  const refreshPushState = useCallback(async () => {
    try {
      const [keyInfo, endpoint] = await Promise.all([
        fetchPushPublicKey(),
        getCurrentWebPushEndpoint(),
      ]);
      setPushConfigured(Boolean(keyInfo.configured));
      setPushSubscribed(Boolean(endpoint));
    } catch {
      setPushConfigured(false);
      setPushSubscribed(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const setting = await fetchSettings();
      if (setting) {
        setProfile((setting.naggingProfile as ReminderProfile) || 'MEDIUM');
        setAutoDoneDaysThreshold(setting.autoDoneDaysThreshold ?? 3);
        setDefaultWasherMins(setting.defaultWasherMins ?? 30);
      }
    } catch (err) {
      console.error('Error cargando ajustes:', err);
      setNotice({
        tone: 'error',
        message: 'No pudimos cargar tus ajustes guardados. Usando valores iniciales.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
    refreshPushState();
  }, [loadSettings, refreshPushState]);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      await enableWebPushOnDevice();
      setPushSubscribed(true);
      setPushNotice({
        tone: 'success',
        message: 'Avisos activados en este dispositivo. Puedes enviar una prueba ahora.',
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'PERMISSION_DENIED') {
        setPushNotice({
          tone: 'warning',
          message: 'El navegador bloqueó el permiso de avisos. Actívalo en la configuración del sitio.',
        });
      } else if (code === 'PUSH_NOT_CONFIGURED') {
        setPushNotice({
          tone: 'warning',
          message: 'El servidor aún no tiene claves para avisos en este dispositivo.',
        });
      } else if (code === 'UNSUPPORTED') {
        setPushNotice({
          tone: 'info',
          message: 'Este navegador no soporta avisos en segundo plano. Prueba desde Chrome en Android o Windows.',
        });
      } else {
        setPushNotice({
          tone: 'error',
          message: 'No pudimos activar los avisos en este dispositivo. Intenta de nuevo.',
        });
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      await disableWebPushOnDevice();
      setPushSubscribed(false);
      setPushNotice({
        tone: 'success',
        message: 'Avisos desactivados en este dispositivo.',
      });
    } catch {
      setPushNotice({
        tone: 'error',
        message: 'No pudimos desactivar los avisos. Intenta de nuevo.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      const res = await sendTestPush();
      if (res.sent > 0) {
        setPushNotice({
          tone: 'success',
          message: 'Aviso de prueba enviado. Revisa la barra de notificaciones.',
        });
      } else {
        setPushNotice({
          tone: 'warning',
          message: 'No se pudo entregar el aviso de prueba. Intenta volver a activarlos.',
        });
        await refreshPushState();
      }
    } catch {
      setPushNotice({
        tone: 'error',
        message: 'No pudimos enviar el aviso de prueba. Intenta de nuevo.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await saveSettings({
        naggingProfile: profile,
        autoDoneDaysThreshold,
        defaultWasherMins,
      });

      setNotice({
        tone: 'success',
        message: 'Preferencias guardadas correctamente.',
      });
    } catch (err) {
      console.error('Error guardando ajustes:', err);
      setNotice({
        tone: 'error',
        message: 'No pudimos guardar tus preferencias. Revisa tu conexión e intenta de nuevo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const renderProfileCard = (value: ReminderProfile, IconComponent: typeof Bell) => {
    const copy = formatNaggingProfileLabel(value);
    const isSelected = profile === value;
    return (
      <CategoryCard
        key={value}
        title={copy.title}
        subtitle={copy.detail}
        meta={isSelected ? copy.subtitle : undefined}
        selected={isSelected}
        icon={
          <IconComponent
            size={iconTokens.md}
            color={isSelected ? colors.onAccent : colors.accent}
            strokeWidth={iconTokens.strokeWidth}
          />
        }
        onPress={() => setProfile(value)}
      />
    );
  };

  const themeOptions: Array<{ value: ThemeMode; title: string; subtitle: string; Icon: typeof Sun }> = [
    { value: 'system', title: 'Automático', subtitle: 'Sigue el tema del dispositivo.', Icon: Monitor },
    { value: 'light', title: 'Patio Soleado', subtitle: 'Claro cálido para leer mejor al sol.', Icon: Sun },
    { value: 'dark', title: 'Tarde Tranquila', subtitle: 'Oscuro cálido para la noche.', Icon: Moon },
  ];

  return (
    <RitualScreenShell
      title="Ajustes"
      leftAction={
        <IconButton
          variant="ghost"
          accessibilityLabel="Volver"
          onPress={() => router.back()}
          icon={<ChevronLeft size={iconTokens.lg} color={colors.ink} strokeWidth={iconTokens.strokeWidth} />}
        />
      }
    >
      {notice ? (
        <InlineNotice
          tone={notice.tone}
          message={notice.message}
          onRetry={notice.tone === 'error' ? handleSave : undefined}
          onDismiss={() => setNotice(null)}
        />
      ) : null}

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <View style={styles.content}>
          {/* Sección 1 · Apariencia */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Apariencia
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Usa modo claro si tiendes ropa al sol o modo oscuro para descansar la vista de noche.
            </Text>
            <View style={styles.group}>
              {themeOptions.map((opt) => {
                const selected = mode === opt.value;
                const IconComp = opt.Icon;
                return (
                  <CategoryCard
                    key={opt.value}
                    title={opt.title}
                    subtitle={opt.subtitle}
                    selected={selected}
                    icon={
                      <IconComp
                        size={iconTokens.md}
                        color={selected ? colors.onAccent : colors.accent}
                        strokeWidth={iconTokens.strokeWidth}
                      />
                    }
                    onPress={() => setMode(opt.value)}
                  />
                );
              })}
            </View>
          </View>

          {/* Sección 2 · Nivel de recordatorios */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Nivel de recordatorios
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Ajusta qué tan insistente será Washy cuando haya ropa húmeda esperando.
            </Text>
            <View style={styles.group}>
              {renderProfileCard('SOFT', Feather)}
              {renderProfileCard('MEDIUM', Bell)}
              {renderProfileCard('HARD', ShieldAlert)}
            </View>
          </View>

          {/* Sección 3 · Tolerancias y tiempos */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Reglas y tiempos
            </Text>

            <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.boxHeader}>
                <Calendar size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
                <Text style={[typography.label, { color: colors.ink }]}>Tolerancia de la silla</Text>
              </View>
              <Text style={[typography.body, { color: colors.muted }]}>
                Días que una tanda limpia puede quedarse en la silla antes de cerrarse automáticamente sin culpa.
              </Text>
              <View style={styles.chipsRow}>
                {[1, 2, 3, 5, 7].map((days) => {
                  const active = autoDoneDaysThreshold === days;
                  return (
                    <Pressable
                      key={days}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      aria-checked={active}
                      accessibilityLabel={`${days} ${days === 1 ? 'día' : 'días'}`}
                      onPress={() => setAutoDoneDaysThreshold(days)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.accent : colors.surfaceElevated,
                          borderColor: active ? colors.accent : colors.borderInteractive,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.label,
                          styles.tabular,
                          { color: active ? colors.onAccent : colors.ink },
                        ]}
                      >
                        {days} {days === 1 ? 'día' : 'días'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.boxHeader}>
                <Clock size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
                <Text style={[typography.label, { color: colors.ink }]}>Duración base de lavadora</Text>
              </View>
              <Text style={[typography.body, { color: colors.muted }]}>
                Tiempo estimado si la carga no tiene una duración asignada.
              </Text>
              <View style={styles.chipsRow}>
                {[20, 30, 45, 60].map((mins) => {
                  const active = defaultWasherMins === mins;
                  return (
                    <Pressable
                      key={mins}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      aria-checked={active}
                      accessibilityLabel={`${mins} minutos`}
                      onPress={() => setDefaultWasherMins(mins)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.accent : colors.surfaceElevated,
                          borderColor: active ? colors.accent : colors.borderInteractive,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.label,
                          styles.tabular,
                          { color: active ? colors.onAccent : colors.ink },
                        ]}
                      >
                        {mins} min
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <PhysicalButton
            label={saving ? 'Guardando...' : 'Guardar preferencias'}
            variant="primary"
            loading={saving}
            onPress={handleSave}
          />

          {/* Sección 4 · Avisos en este dispositivo */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Avisos en este dispositivo
            </Text>
            <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.boxHeader}>
                {pushSubscribed ? (
                  <Bell size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
                ) : (
                  <BellOff size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
                )}
                <Text style={[typography.label, { color: colors.ink }]}>
                  {pushSubscribed ? 'Avisos activos aquí' : 'Avisos sin activar aquí'}
                </Text>
              </View>
              <Text style={[typography.body, { color: colors.muted }]}>
                {!pushSupported
                  ? 'Este navegador no admite avisos con la pestaña cerrada.'
                  : !pushConfigured
                    ? 'Aún falta configurar los avisos en el servidor.'
                    : getWebNotificationPermission() === 'denied'
                      ? 'Los avisos están bloqueados por el navegador. Permítelos en la configuración del sitio.'
                      : 'Recibe recordatorios en Android o Windows incluso con la pestaña cerrada.'}
              </Text>

              {pushNotice ? (
                <InlineNotice
                  tone={pushNotice.tone}
                  message={pushNotice.message}
                  onDismiss={() => setPushNotice(null)}
                />
              ) : null}

              {pushSupported && pushConfigured ? (
                <View style={styles.group}>
                  {pushSubscribed ? (
                    <>
                      <PhysicalButton
                        label="Enviar aviso de prueba"
                        variant="secondary"
                        size="compact"
                        loading={pushBusy}
                        icon={
                          <Send
                            size={iconTokens.sm}
                            color={colors.ink}
                            strokeWidth={iconTokens.strokeWidth}
                          />
                        }
                        onPress={handleTestPush}
                      />
                      <PhysicalButton
                        label="Desactivar en este dispositivo"
                        variant="ghost"
                        size="compact"
                        disabled={pushBusy}
                        onPress={handleDisablePush}
                      />
                    </>
                  ) : (
                    <PhysicalButton
                      label="Activar avisos en este dispositivo"
                      variant="secondary"
                      size="compact"
                      loading={pushBusy}
                      icon={
                        <Bell
                          size={iconTokens.sm}
                          color={colors.ink}
                          strokeWidth={iconTokens.strokeWidth}
                        />
                      }
                      onPress={handleEnablePush}
                    />
                  )}
                </View>
              ) : null}
            </View>
          </View>

          {/* Sección 5 · Cuenta y acceso */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Cuenta y acceso
            </Text>
            <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.boxHeader}>
                <ShieldCheck size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
                <Text style={[typography.label, { color: colors.ink }]}>
                  {authRequired && authenticated ? 'Sesión activa con Google' : 'Modo local de desarrollo'}
                </Text>
              </View>
              <Text style={[typography.body, { color: colors.muted }]}>
                {authRequired && authenticated && user?.email
                  ? `Conectado como ${user.email}.`
                  : 'Acceso directo habilitado en este equipo. En producción se exige acceso con tu cuenta de Google.'}
              </Text>
              {authRequired && authenticated ? (
                <PhysicalButton
                  label="Cerrar sesión"
                  variant="secondary"
                  size="compact"
                  icon={
                    <LogOut
                      size={iconTokens.sm}
                      color={colors.ink}
                      strokeWidth={iconTokens.strokeWidth}
                    />
                  }
                  onPress={signOut}
                />
              ) : null}
            </View>
          </View>
        </View>
      )}
    </RitualScreenShell>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center',
  },
  content: {
    gap: spacing.xxl,
  },
  section: {
    gap: spacing.md,
  },
  group: {
    gap: spacing.md,
  },
  box: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  boxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: layout.hitboxMin,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
});
