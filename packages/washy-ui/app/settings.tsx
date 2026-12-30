import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Platform } from 'react-native';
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
  Pencil,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  Tablet,
  Trash2,
} from 'lucide-react';
import {
  CategoryCard,
  IconButton,
  InlineNotice,
  PhysicalButton,
  RitualScreenShell,
  StatusPill,
} from '../src/components/ui';
import { useAuth } from '../src/shared/auth/AuthProvider';
import {
  deletePushDevice,
  disconnectCalendar,
  fetchCalendarStatus,
  fetchPushDevices,
  fetchPushPublicKey,
  fetchSettings,
  getGoogleCalendarConnectUrl,
  saveSettings,
  sendTestPush,
  syncCalendarNow,
  testPushDevice,
  updateCalendarEnabled,
  updateCalendarSettings,
  updatePushDevice,
  type GoogleCalendarStatus,
  type WashyPushDevice,
} from '../src/shared/lib/api';
import {
  disableWebPushOnDevice,
  enableWebPushOnDevice,
  getCurrentWebPushEndpoint,
  getWebNotificationPermission,
  hashEndpoint,
  isWebPushSupported,
} from '../src/shared/lib/push';
import { formatNaggingProfileLabel } from '../src/shared/lib/plainLanguage';
import { useTheme } from '../src/shared/theme/ThemeProvider';
import { iconTokens, layout, radius, spacing, typography, type ThemeMode } from '../src/shared/theme/tokens';

type ReminderProfile = 'SOFT' | 'MEDIUM' | 'HARD';

function formatDeviceLastSeen(iso: string | null): string {
  if (!iso) return 'Sin avisos aún';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sin avisos aún';
  try {
    return `Último aviso: ${date.toLocaleString('es-MX', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return 'Aviso reciente';
  }
}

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
  const [pushDevices, setPushDevices] = useState<WashyPushDevice[]>([]);
  const [currentEndpointHash, setCurrentEndpointHash] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [editingDeviceName, setEditingDeviceName] = useState('');
  const [pushNotice, setPushNotice] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    message: string;
  } | null>(null);
  const pushSupported = isWebPushSupported();

  const [calStatus, setCalStatus] = useState<GoogleCalendarStatus | null>(null);
  const [calTagInput, setCalTagInput] = useState('');
  const [calIdInput, setCalIdInput] = useState('primary');
  const [calBusy, setCalBusy] = useState(false);
  const [calNotice, setCalNotice] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    message: string;
  } | null>(null);

  const refreshCalendarState = useCallback(async () => {
    try {
      const status = await fetchCalendarStatus();
      setCalStatus(status);
      setCalTagInput(status.eventTag ?? '');
      setCalIdInput(status.calendarId || 'primary');
    } catch {
      setCalStatus(null);
    }
  }, []);

  const currentDeviceRegistered = Boolean(
    currentEndpointHash && pushDevices.some((d) => d.endpointHash === currentEndpointHash)
  );
  const enabledDevicesCount = pushDevices.filter((d) => d.enabled).length;

  const refreshPushState = useCallback(async () => {
    try {
      const [keyInfo, devicesRes, endpoint] = await Promise.all([
        fetchPushPublicKey(),
        fetchPushDevices().catch(() => ({ configured: false, devices: [] as WashyPushDevice[] })),
        getCurrentWebPushEndpoint(),
      ]);
      setPushConfigured(Boolean(keyInfo.configured || devicesRes.configured));
      setPushDevices(devicesRes.devices ?? []);
      setCurrentEndpointHash(endpoint ? await hashEndpoint(endpoint) : null);
    } catch {
      setPushConfigured(false);
      setPushDevices([]);
      setCurrentEndpointHash(null);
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
    refreshCalendarState();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('calendar');
      if (param === 'connected') {
        setCalNotice({
          tone: 'success',
          message: 'Google Calendar conectado. Toca "Sincronizar ahora" para subir tus tandas agendadas.',
        });
      } else if (param === 'missing_scope') {
        setCalNotice({
          tone: 'warning',
          message: 'No se otorgó el permiso para editar eventos en Google Calendar. Vuelve a conectar.',
        });
      } else if (param === 'error' || param === 'unauthorized') {
        setCalNotice({
          tone: 'error',
          message: 'No pudimos conectar Google Calendar. Verifica que la API esté habilitada e intenta de nuevo.',
        });
      }
    }
  }, [loadSettings, refreshPushState, refreshCalendarState]);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      await enableWebPushOnDevice();
      await refreshPushState();
      setPushNotice({
        tone: 'success',
        message: 'Avisos activados en este dispositivo. Puedes probarlo ahora.',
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

  const handleTestAllPush = async () => {
    setPushBusy(true);
    setPushNotice(null);
    try {
      const res = await sendTestPush();
      if (res.sent > 0) {
        setPushNotice({
          tone: 'success',
          message: `Aviso de prueba enviado a ${res.sent} ${res.sent === 1 ? 'dispositivo activo' : 'dispositivos activos'}.`,
        });
        await refreshPushState();
      } else {
        setPushNotice({
          tone: 'warning',
          message: 'No se pudo entregar el aviso de prueba. Verifica que haya al menos un dispositivo activo.',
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

  const handleTestSingleDevice = async (device: WashyPushDevice) => {
    setBusyDeviceId(device.id);
    setPushNotice(null);
    const label = device.deviceLabel || device.defaultLabel;
    try {
      const res = await testPushDevice(device.id);
      if (res.sent > 0) {
        setPushNotice({
          tone: 'success',
          message: `Prueba enviada a ${label}.`,
        });
      } else if (res.pruned > 0) {
        setPushNotice({
          tone: 'warning',
          message: `${label} ya no estaba disponible y se quitó de tu lista.`,
        });
      } else {
        setPushNotice({
          tone: 'warning',
          message: `No se pudo entregar el aviso a ${label}.`,
        });
      }
      await refreshPushState();
    } catch {
      setPushNotice({
        tone: 'error',
        message: `No pudimos probar ${label}. Intenta de nuevo.`,
      });
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleToggleDeviceEnabled = async (device: WashyPushDevice) => {
    setBusyDeviceId(device.id);
    setPushNotice(null);
    const nextEnabled = !device.enabled;
    const label = device.deviceLabel || device.defaultLabel;
    try {
      await updatePushDevice(device.id, { enabled: nextEnabled });
      await refreshPushState();
      setPushNotice({
        tone: 'success',
        message: nextEnabled
          ? `Avisos reanudados en ${label}.`
          : `Avisos pausados en ${label}.`,
      });
    } catch {
      setPushNotice({
        tone: 'error',
        message: `No pudimos actualizar ${label}. Intenta de nuevo.`,
      });
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleStartRenameDevice = (device: WashyPushDevice) => {
    setEditingDeviceId(device.id);
    setEditingDeviceName(device.deviceLabel ?? device.defaultLabel);
  };

  const handleSaveRenameDevice = async (device: WashyPushDevice) => {
    setBusyDeviceId(device.id);
    setPushNotice(null);
    const trimmed = editingDeviceName.trim().slice(0, 60);
    try {
      await updatePushDevice(device.id, { deviceLabel: trimmed || null });
      setEditingDeviceId(null);
      setEditingDeviceName('');
      await refreshPushState();
      setPushNotice({
        tone: 'success',
        message: trimmed
          ? `Nombre actualizado a ${trimmed}.`
          : 'Se restauró el nombre automático del dispositivo.',
      });
    } catch {
      setPushNotice({
        tone: 'error',
        message: 'No pudimos guardar el nombre del dispositivo.',
      });
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleRemoveDevice = async (device: WashyPushDevice) => {
    setBusyDeviceId(device.id);
    setPushNotice(null);
    const isCurrent = Boolean(currentEndpointHash && device.endpointHash === currentEndpointHash);
    const label = device.deviceLabel || device.defaultLabel;
    try {
      await deletePushDevice(device.id);
      if (isCurrent) {
        await disableWebPushOnDevice().catch(() => {});
      }
      if (editingDeviceId === device.id) {
        setEditingDeviceId(null);
        setEditingDeviceName('');
      }
      await refreshPushState();
      setPushNotice({
        tone: 'success',
        message: `${label} se quitó de tus dispositivos.`,
      });
    } catch {
      setPushNotice({
        tone: 'error',
        message: `No pudimos quitar ${label}. Intenta de nuevo.`,
      });
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleConnectCalendar = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.assign(getGoogleCalendarConnectUrl());
    }
  };

  const handleSyncCalendar = async () => {
    setCalBusy(true);
    setCalNotice(null);
    try {
      const res = await syncCalendarNow();
      await refreshCalendarState();
      if (res.failedCount > 0) {
        setCalNotice({
          tone: 'warning',
          message: res.lastError || 'Algunas tandas no pudieron sincronizarse con Google Calendar.',
        });
      } else if (res.syncedCount > 0) {
        setCalNotice({
          tone: 'success',
          message: `${res.syncedCount} ${res.syncedCount === 1 ? 'tanda sincronizada' : 'tandas sincronizadas'} en Google Calendar.`,
        });
      } else {
        setCalNotice({
          tone: 'info',
          message: 'Calendario al día. No hay tandas agendadas pendientes de sincronizar.',
        });
      }
    } catch {
      setCalNotice({
        tone: 'error',
        message: 'No pudimos sincronizar con Google Calendar. Intenta de nuevo.',
      });
    } finally {
      setCalBusy(false);
    }
  };

  const handleSaveCalendarTag = async () => {
    setCalBusy(true);
    setCalNotice(null);
    const trimmedTag = calTagInput.trim();
    const trimmedCalId = calIdInput.trim() || 'primary';
    try {
      const res = await updateCalendarSettings({
        eventTag: trimmedTag || null,
        calendarId: trimmedCalId,
      });
      await refreshCalendarState();
      const targetLabel = res.calendarId === 'primary' ? 'tu calendario principal' : 'el calendario seleccionado';
      setCalNotice({
        tone: 'success',
        message: res.eventTag
          ? `Guardado: ${targetLabel} con etiqueta ${res.eventTag}.`
          : `Guardado: ${targetLabel} sin etiqueta adicional.`,
      });
    } catch {
      setCalNotice({
        tone: 'error',
        message: 'No pudimos guardar la configuración de Google Calendar.',
      });
    } finally {
      setCalBusy(false);
    }
  };

  const handleToggleCalendar = async () => {
    if (!calStatus) return;
    setCalBusy(true);
    setCalNotice(null);
    const nextEnabled = !calStatus.enabled;
    try {
      await updateCalendarEnabled(nextEnabled);
      await refreshCalendarState();
      setCalNotice({
        tone: 'success',
        message: nextEnabled
          ? 'Sincronización con Google Calendar reanudada.'
          : 'Sincronización con Google Calendar pausada.',
      });
    } catch {
      setCalNotice({
        tone: 'error',
        message: 'No pudimos actualizar Google Calendar. Intenta de nuevo.',
      });
    } finally {
      setCalBusy(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    setCalBusy(true);
    setCalNotice(null);
    try {
      await disconnectCalendar();
      await refreshCalendarState();
      setCalNotice({
        tone: 'success',
        message: 'Google Calendar desconectado.',
      });
    } catch {
      setCalNotice({
        tone: 'error',
        message: 'No pudimos desconectar Google Calendar. Intenta de nuevo.',
      });
    } finally {
      setCalBusy(false);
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

          {/* Sección 4 · Tus dispositivos */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Tus dispositivos
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Administra dónde recibes avisos de Washy, envía pruebas o pausa un equipo sin quitarlo.
            </Text>

            {pushNotice ? (
              <InlineNotice
                tone={pushNotice.tone}
                message={pushNotice.message}
                onDismiss={() => setPushNotice(null)}
              />
            ) : null}

            {!pushSupported ? (
              <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={styles.boxHeader}>
                  <BellOff size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
                  <Text style={[typography.label, { color: colors.ink }]}>Navegador no compatible</Text>
                </View>
                <Text style={[typography.body, { color: colors.muted }]}>
                  Este navegador no admite avisos con la pestaña cerrada. Puedes seguir gestionando tus otros dispositivos abajo.
                </Text>
              </View>
            ) : !pushConfigured ? (
              <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={styles.boxHeader}>
                  <BellOff size={iconTokens.md} color={colors.muted} strokeWidth={iconTokens.strokeWidth} />
                  <Text style={[typography.label, { color: colors.ink }]}>Avisos sin configurar</Text>
                </View>
                <Text style={[typography.body, { color: colors.muted }]}>
                  Aún falta configurar los avisos en el servidor.
                </Text>
              </View>
            ) : !currentDeviceRegistered ? (
              <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={styles.boxHeader}>
                  <Bell size={iconTokens.md} color={colors.accent} strokeWidth={iconTokens.strokeWidth} />
                  <Text style={[typography.label, { color: colors.ink }]}>Agrega este dispositivo</Text>
                </View>
                <Text style={[typography.body, { color: colors.muted }]}>
                  {getWebNotificationPermission() === 'denied'
                    ? 'Los avisos están bloqueados por el navegador. Permítelos en la configuración del sitio.'
                    : 'Activa los avisos aquí para recibir recordatorios en Android o Windows incluso con la pestaña cerrada.'}
                </Text>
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
              </View>
            ) : null}

            {pushDevices.length > 0 ? (
              <View style={styles.group}>
                {pushDevices.map((device) => {
                  const isCurrent = Boolean(
                    currentEndpointHash && device.endpointHash === currentEndpointHash
                  );
                  const isBusy = busyDeviceId === device.id;
                  const isEditing = editingDeviceId === device.id;
                  const displayName = device.deviceLabel || device.defaultLabel;
                  const DeviceIcon =
                    device.kind === 'phone'
                      ? Smartphone
                      : device.kind === 'tablet'
                        ? Tablet
                        : Monitor;

                  return (
                    <View
                      key={device.id}
                      style={[
                        styles.deviceCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: isCurrent ? colors.accent : colors.borderSubtle,
                        },
                      ]}
                    >
                      <View style={styles.deviceHeader}>
                        <View
                          style={[
                            styles.deviceIconBox,
                            {
                              backgroundColor: device.enabled ? colors.surfaceElevated : colors.canvas,
                              borderColor: colors.borderSubtle,
                            },
                          ]}
                        >
                          <DeviceIcon
                            size={iconTokens.md}
                            color={device.enabled ? colors.accent : colors.muted}
                            strokeWidth={iconTokens.strokeWidth}
                          />
                        </View>

                        <View style={styles.deviceTitleWrap}>
                          <Text style={[typography.label, { color: colors.ink }]} numberOfLines={1}>
                            {displayName}
                          </Text>
                          {device.deviceLabel ? (
                            <Text style={[typography.meta, { color: colors.muted }]}>
                              {device.defaultLabel}
                            </Text>
                          ) : null}
                          <Text style={[typography.meta, { color: colors.muted }]}>
                            {formatDeviceLastSeen(device.lastUsedAt)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.devicePills}>
                        {isCurrent ? (
                          <StatusPill label="Este dispositivo" tone="neutral" />
                        ) : null}
                        <StatusPill
                          label={device.enabled ? 'Activo' : 'Pausado'}
                          tone={device.enabled ? 'viable' : 'caution'}
                        />
                      </View>

                      {isEditing ? (
                        <View style={styles.renameRow}>
                          <TextInput
                            value={editingDeviceName}
                            onChangeText={setEditingDeviceName}
                            placeholder={device.defaultLabel}
                            placeholderTextColor={colors.muted}
                            maxLength={60}
                            accessibilityLabel="Nombre del dispositivo"
                            style={[
                              typography.body,
                              styles.renameInput,
                              {
                                color: colors.ink,
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.borderInteractive,
                              },
                            ]}
                          />
                          <View style={styles.deviceActions}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Guardar nombre de ${displayName}`}
                              disabled={isBusy}
                              onPress={() => handleSaveRenameDevice(device)}
                              style={[
                                styles.deviceActionBtn,
                                {
                                  backgroundColor: colors.accent,
                                  borderColor: colors.accent,
                                },
                              ]}
                            >
                              <Text style={[typography.label, { color: colors.onAccent }]}>Guardar</Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Cancelar cambio de nombre"
                              disabled={isBusy}
                              onPress={() => {
                                setEditingDeviceId(null);
                                setEditingDeviceName('');
                              }}
                              style={[
                                styles.deviceActionBtn,
                                {
                                  backgroundColor: colors.surfaceElevated,
                                  borderColor: colors.borderInteractive,
                                },
                              ]}
                            >
                              <Text style={[typography.label, { color: colors.ink }]}>Cancelar</Text>
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <View style={styles.deviceActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Probar avisos en ${displayName}`}
                            disabled={isBusy || !pushConfigured}
                            onPress={() => handleTestSingleDevice(device)}
                            style={[
                              styles.deviceActionBtn,
                              {
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.borderInteractive,
                              },
                            ]}
                          >
                            <Send
                              size={iconTokens.sm}
                              color={colors.ink}
                              strokeWidth={iconTokens.strokeWidth}
                            />
                            <Text style={[typography.meta, { color: colors.ink }]}>Probar</Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              device.enabled
                                ? `Pausar avisos en ${displayName}`
                                : `Reanudar avisos en ${displayName}`
                            }
                            disabled={isBusy}
                            onPress={() => handleToggleDeviceEnabled(device)}
                            style={[
                              styles.deviceActionBtn,
                              {
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.borderInteractive,
                              },
                            ]}
                          >
                            {device.enabled ? (
                              <BellOff
                                size={iconTokens.sm}
                                color={colors.ink}
                                strokeWidth={iconTokens.strokeWidth}
                              />
                            ) : (
                              <Bell
                                size={iconTokens.sm}
                                color={colors.ink}
                                strokeWidth={iconTokens.strokeWidth}
                              />
                            )}
                            <Text style={[typography.meta, { color: colors.ink }]}>
                              {device.enabled ? 'Pausar' : 'Reanudar'}
                            </Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Renombrar ${displayName}`}
                            disabled={isBusy}
                            onPress={() => handleStartRenameDevice(device)}
                            style={[
                              styles.deviceActionBtn,
                              {
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.borderInteractive,
                              },
                            ]}
                          >
                            <Pencil
                              size={iconTokens.sm}
                              color={colors.ink}
                              strokeWidth={iconTokens.strokeWidth}
                            />
                            <Text style={[typography.meta, { color: colors.ink }]}>Renombrar</Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Quitar ${displayName}`}
                            disabled={isBusy}
                            onPress={() => handleRemoveDevice(device)}
                            style={[
                              styles.deviceActionBtn,
                              {
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.borderInteractive,
                              },
                            ]}
                          >
                            <Trash2
                              size={iconTokens.sm}
                              color={colors.statusAlertInk}
                              strokeWidth={iconTokens.strokeWidth}
                            />
                            <Text style={[typography.meta, { color: colors.statusAlertInk }]}>Quitar</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                  );
                })}

                {pushConfigured && enabledDevicesCount >= 2 ? (
                  <PhysicalButton
                    label={`Probar todos (${enabledDevicesCount})`}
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
                    onPress={handleTestAllPush}
                  />
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Sección 5 · Google Calendar */}
          <View style={styles.section}>
            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Google Calendar
            </Text>
            <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.boxHeader}>
                <Calendar
                  size={iconTokens.md}
                  color={calStatus?.connected && calStatus.enabled ? colors.accent : colors.muted}
                  strokeWidth={iconTokens.strokeWidth}
                />
                <Text style={[typography.label, { color: colors.ink }]}>
                  {calStatus?.connected
                    ? calStatus.enabled
                      ? 'Google Calendar conectado'
                      : 'Sincronización pausada'
                    : 'Conectar Google Calendar'}
                </Text>
              </View>

              <View style={styles.devicePills}>
                {calStatus?.connected ? (
                  <StatusPill
                    label={calStatus.enabled ? 'Conectado' : 'Pausado'}
                    tone={calStatus.enabled ? 'viable' : 'caution'}
                  />
                ) : (
                  <StatusPill label="Sin conectar" tone="neutral" />
                )}
                {calStatus?.connected ? (
                  <StatusPill
                    label={`${calStatus.upcomingSyncedCount} ${calStatus.upcomingSyncedCount === 1 ? 'tanda sincronizada' : 'tandas sincronizadas'}`}
                    tone="neutral"
                  />
                ) : null}
              </View>

              <Text style={[typography.body, { color: colors.muted }]}>
                {!calStatus?.oauthConfigured
                  ? 'Google OAuth no está configurado en este entorno local.'
                  : calStatus.connected
                    ? calStatus.lastSyncedAt
                      ? `Última sincronización: ${new Date(calStatus.lastSyncedAt).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`
                      : 'Cada tanda agendada se creará automáticamente en tu calendario principal.'
                    : 'Crea y actualiza automáticamente un evento en tu calendario cuando agendas una tanda.'}
              </Text>

              {calStatus?.lastError ? (
                <InlineNotice tone="warning" message={calStatus.lastError} />
              ) : null}

              {calNotice ? (
                <InlineNotice
                  tone={calNotice.tone}
                  message={calNotice.message}
                  onDismiss={() => setCalNotice(null)}
                />
              ) : null}

              {calStatus?.oauthConfigured ? (
                calStatus.connected ? (
                  <View style={styles.group}>
                    <View style={styles.renameRow}>
                      <Text style={[typography.meta, { color: colors.muted }]}>
                        Etiqueta para Sunsama (opcional, ej. #hogar)
                      </Text>
                      <TextInput
                        value={calTagInput}
                        onChangeText={setCalTagInput}
                        placeholder="#hogar"
                        placeholderTextColor={colors.muted}
                        maxLength={40}
                        accessibilityLabel="Etiqueta de canal para Sunsama"
                        style={[
                          typography.body,
                          styles.renameInput,
                          {
                            color: colors.ink,
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.borderInteractive,
                          },
                        ]}
                      />
                      <Text style={[typography.meta, { color: colors.muted }]}>
                        Calendario destino (usa &quot;primary&quot; o el ID de tu calendario Washy)
                      </Text>
                      <TextInput
                        value={calIdInput}
                        onChangeText={setCalIdInput}
                        placeholder="primary"
                        placeholderTextColor={colors.muted}
                        maxLength={128}
                        accessibilityLabel="ID de calendario de Google"
                        style={[
                          typography.body,
                          styles.renameInput,
                          {
                            color: colors.ink,
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.borderInteractive,
                          },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Guardar configuración de Google Calendar"
                        disabled={calBusy}
                        onPress={handleSaveCalendarTag}
                        style={[
                          styles.deviceActionBtn,
                          {
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.borderInteractive,
                            alignSelf: 'flex-start',
                          },
                        ]}
                      >
                        <Text style={[typography.meta, { color: colors.ink }]}>Guardar ajustes de calendario</Text>
                      </Pressable>
                    </View>

                    <View style={styles.deviceActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Sincronizar tandas agendadas con Google Calendar"
                      disabled={calBusy || !calStatus.enabled}
                      onPress={handleSyncCalendar}
                      style={[
                        styles.deviceActionBtn,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.borderInteractive,
                        },
                      ]}
                    >
                      <Calendar
                        size={iconTokens.sm}
                        color={colors.ink}
                        strokeWidth={iconTokens.strokeWidth}
                      />
                      <Text style={[typography.meta, { color: colors.ink }]}>Sincronizar ahora</Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        calStatus.enabled
                          ? 'Pausar sincronización con Google Calendar'
                          : 'Reanudar sincronización con Google Calendar'
                      }
                      disabled={calBusy}
                      onPress={handleToggleCalendar}
                      style={[
                        styles.deviceActionBtn,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.borderInteractive,
                        },
                      ]}
                    >
                      <Text style={[typography.meta, { color: colors.ink }]}>
                        {calStatus.enabled ? 'Pausar' : 'Reanudar'}
                      </Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Desconectar Google Calendar"
                      disabled={calBusy}
                      onPress={handleDisconnectCalendar}
                      style={[
                        styles.deviceActionBtn,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.borderInteractive,
                        },
                      ]}
                    >
                      <Trash2
                        size={iconTokens.sm}
                        color={colors.statusAlertInk}
                        strokeWidth={iconTokens.strokeWidth}
                      />
                      <Text style={[typography.meta, { color: colors.statusAlertInk }]}>Desconectar</Text>
                    </Pressable>
                    </View>
                  </View>
                ) : (
                  <PhysicalButton
                    label="Conectar Google Calendar"
                    variant="secondary"
                    size="compact"
                    icon={
                      <Calendar
                        size={iconTokens.sm}
                        color={colors.ink}
                        strokeWidth={iconTokens.strokeWidth}
                      />
                    }
                    onPress={handleConnectCalendar}
                  />
                )
              ) : null}
            </View>
          </View>

          {/* Sección 6 · Cuenta y acceso */}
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
  deviceCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  deviceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  deviceIconBox: {
    width: layout.hitboxMin,
    height: layout.hitboxMin,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceTitleWrap: {
    flex: 1,
    gap: 2,
  },
  devicePills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  deviceActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  deviceActionBtn: {
    minHeight: layout.hitboxMin,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  renameRow: {
    gap: spacing.sm,
  },
  renameInput: {
    minHeight: layout.hitboxMin,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
