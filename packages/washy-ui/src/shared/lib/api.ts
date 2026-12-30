import { Platform } from 'react-native';
import type { NaggingProfile } from 'washy-core/src/rules/nagging';

export type WashyBatchStatus =
  | 'BACKLOG'
  | 'SOAKING'
  | 'WASHING'
  | 'DRYING'
  | 'READY_TO_FOLD'
  | 'DONE';

export interface WashyBatch {
  id: string;
  status: WashyBatchStatus;
  priorityScore: number;
  ownerId?: string | null;
  handlerId?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
}

export interface WashyBatchCategory {
  batchId: string;
  categoryId: string;
}

export interface WashyCategory {
  id: string;
  name: string;
  colorHex?: string | null;
  defaultWashRuleId?: string | null;
}

export interface WashyWashRule {
  id: string;
  name: string;
  waterTemp: 'COLD' | 'WARM' | 'HOT';
  cycleType: 'EXPRESS' | 'DELICATE' | 'NORMAL' | 'HEAVY';
  baseDurationMins: number;
}

export interface WashyUserSettings {
  userId: string;
  defaultWasherMins: number;
  autoDoneDaysThreshold: number;
  naggingProfile: NaggingProfile;
}

export interface WashyAuthUser {
  id: string;
  email: string | null;
  name: string;
}

export interface AuthMeResponse {
  authRequired: boolean;
  authenticated: boolean;
  user: WashyAuthUser | null;
}

export interface BootstrapResponse {
  batches: WashyBatch[];
  batchCategories: WashyBatchCategory[];
  categories: WashyCategory[];
  washRules: WashyWashRule[];
  settings: WashyUserSettings;
}

export interface BatchDetailResponse {
  batch: WashyBatch;
  allBatches: WashyBatch[];
  categories: WashyCategory[];
  washRules: WashyWashRule[];
  settings: WashyUserSettings;
}

export interface ReconcileNotification {
  batchId: string;
  action: 'NOTIFY_NEEDS_HANGING' | 'NOTIFY_SOAK_READY';
  title: string;
  body: string;
  severity: string;
}

export interface ReconcileResponse {
  reconciledCount: number;
  notifications: ReconcileNotification[];
}

export class ApiError extends Error {
  status: number;
  code: string;
  payload: unknown;

  constructor(status: number, code: string, message?: string, payload?: unknown) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (Platform.OS === 'web') return '';
  return 'http://localhost:8081';
}

export function getGoogleAuthUrl(): string {
  return `${getApiBaseUrl()}/api/auth/google`;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers ?? {});
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let data: any = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const code = typeof data?.error === 'string' ? data.error : `HTTP_${res.status}`;
    const msg = typeof data?.message === 'string' ? data.message : code;
    throw new ApiError(res.status, code, msg, data);
  }

  return data as T;
}

export function getAuthMe(): Promise<AuthMeResponse> {
  return apiFetch<AuthMeResponse>('/api/auth/me');
}

export function logoutSession(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export function fetchBootstrap(): Promise<BootstrapResponse> {
  return apiFetch<BootstrapResponse>('/api/bootstrap');
}

export async function createBatch(input: {
  status?: WashyBatchStatus;
  priorityScore?: number;
  metadata?: Record<string, unknown>;
  categoryId?: string;
  enforceWipGuard?: boolean;
}): Promise<WashyBatch> {
  const res = await apiFetch<{ batch: WashyBatch }>('/api/batches', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.batch;
}

export function fetchBatchDetail(id: string): Promise<BatchDetailResponse> {
  return apiFetch<BatchDetailResponse>(`/api/batches/${encodeURIComponent(id)}`);
}

export async function updateBatchRemote(
  id: string,
  input: {
    status?: WashyBatchStatus;
    metadata?: Record<string, unknown>;
    unsetMetadataKeys?: string[];
    categoryId?: string;
    eventType?: 'STATE_CHANGE' | 'HANDOFF' | 'WEATHER_DELAY' | 'ABORT' | 'SYSTEM_AUTO_DONE';
    recordEvent?: boolean;
  }
): Promise<WashyBatch> {
  const res = await apiFetch<{ batch: WashyBatch }>(`/api/batches/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.batch;
}

export function triggerReconciliation(): Promise<ReconcileResponse> {
  return apiFetch<ReconcileResponse>('/api/reconcile', { method: 'POST' });
}

export async function fetchSettings(): Promise<WashyUserSettings> {
  const res = await apiFetch<{ settings: WashyUserSettings }>('/api/settings');
  return res.settings;
}

export async function saveSettings(input: {
  naggingProfile: NaggingProfile;
  autoDoneDaysThreshold: number;
  defaultWasherMins: number;
}): Promise<WashyUserSettings> {
  const res = await apiFetch<{ settings: WashyUserSettings }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return res.settings;
}

export function fetchPushPublicKey(): Promise<{
  configured: boolean;
  publicKey: string | null;
  subscribedCount: number;
}> {
  return apiFetch('/api/push/public-key');
}

export function subscribePush(input: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}): Promise<{ ok: boolean; subscribedCount: number }> {
  return apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function unsubscribePush(endpoint: string): Promise<{ ok: boolean; subscribedCount: number }> {
  return apiFetch('/api/push/subscribe', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
  });
}

export function sendTestPush(): Promise<{ sent: number; failed: number; pruned: number }> {
  return apiFetch('/api/push/test', { method: 'POST' });
}

export interface WashyPushDevice {
  id: string;
  deviceLabel: string | null;
  defaultLabel: string;
  kind: 'phone' | 'tablet' | 'desktop';
  os: string;
  browser: string;
  endpointHash: string;
  enabled: boolean;
  createdAt: string | null;
  lastUsedAt: string | null;
}

export function fetchPushDevices(): Promise<{
  configured: boolean;
  devices: WashyPushDevice[];
}> {
  return apiFetch('/api/push/devices');
}

export function updatePushDevice(
  id: string,
  patch: { deviceLabel?: string | null; enabled?: boolean }
): Promise<{ device: WashyPushDevice }> {
  return apiFetch(`/api/push/devices/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function testPushDevice(
  id: string
): Promise<{ ok: boolean; sent: number; failed: number; pruned: number }> {
  return apiFetch(`/api/push/devices/${encodeURIComponent(id)}/test`, { method: 'POST' });
}

export function deletePushDevice(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/push/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface GoogleCalendarStatus {
  oauthConfigured: boolean;
  connected: boolean;
  enabled: boolean;
  hasCalendarScope: boolean;
  calendarId?: string;
  eventTag?: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  upcomingSyncedCount: number;
}

export function getGoogleCalendarConnectUrl(): string {
  return `${getApiBaseUrl()}/api/calendar/connect`;
}

export function fetchCalendarStatus(): Promise<GoogleCalendarStatus> {
  return apiFetch('/api/calendar/status');
}

export function updateCalendarSettings(patch: {
  enabled?: boolean;
  eventTag?: string | null;
  calendarId?: string;
}): Promise<{ ok: boolean; enabled: boolean; calendarId: string; eventTag: string | null }> {
  return apiFetch('/api/calendar/status', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function updateCalendarEnabled(enabled: boolean): Promise<{ ok: boolean; enabled: boolean }> {
  return updateCalendarSettings({ enabled });
}

export function syncCalendarNow(): Promise<{
  ok: boolean;
  syncedCount: number;
  failedCount: number;
  lastError: string | null;
}> {
  return apiFetch('/api/calendar/sync', { method: 'POST' });
}

export function disconnectCalendar(): Promise<{ ok: boolean }> {
  return apiFetch('/api/calendar/connection', { method: 'DELETE' });
}

export function fetchCalendarBusy(hours = 12): Promise<{
  ok: boolean;
  busy: Array<{ start: string; end: string }>;
  reason?: string;
}> {
  return apiFetch(`/api/calendar/busy?hours=${encodeURIComponent(String(hours))}`);
}
