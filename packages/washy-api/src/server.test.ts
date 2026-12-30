import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAuthConfig, SESSION_COOKIE_NAME, signPayload } from './auth';
import {
  buildCalendarEventPayload,
  GOOGLE_CALENDAR_SCOPE,
  type CalendarSyncClient,
  type GoogleCalendarConnectionRecord,
} from './calendar';
import type { PushDispatcher, PushPayload, PushSubscriptionRecord } from './push';
import { createWashyRequestHandler } from './server';
import { defaultSettings, type BatchCategoryRow, type BatchRow, type SettingsRow, type WashyStore } from './store';

interface TestMemoryState {
  batches: BatchRow[];
  batchCategories: BatchCategoryRow[];
  events: Array<{ batchId: string; eventType: string; fromStatus: string | null; toStatus: string }>;
  notifications: Array<{ batchId: string; type: string; status: string }>;
  settings: Map<string, SettingsRow>;
  pushSubscriptions: PushSubscriptionRecord[];
  sentPushes: Array<{ endpoint: string; payload: PushPayload }>;
  calendarConnections: Map<string, GoogleCalendarConnectionRecord>;
  calendarCalls: Array<{ action: 'UPSERT' | 'DELETE'; batchId?: string; eventId?: string }>;
}

function createMemoryStore(): { store: WashyStore; state: TestMemoryState } {
  const state: TestMemoryState = {
    batches: [],
    batchCategories: [],
    events: [],
    notifications: [],
    settings: new Map(),
    pushSubscriptions: [],
    sentPushes: [],
    calendarConnections: new Map(),
    calendarCalls: [],
  };

  const categories = [
    { id: 'cat-tech', name: 'Ropa deportiva', colorHex: '#1F6E68', defaultWashRuleId: 'rule-express' },
    { id: 'cat-soft', name: 'Ropa suave', colorHex: '#2B7A62', defaultWashRuleId: 'rule-delicate' },
  ];
  const washRules = [
    { id: 'rule-express', name: 'Rápido tibio', waterTemp: 'WARM' as const, cycleType: 'EXPRESS' as const, baseDurationMins: 30 },
    { id: 'rule-delicate', name: 'Delicado frío', waterTemp: 'COLD' as const, cycleType: 'DELICATE' as const, baseDurationMins: 20 },
  ];

  const store: WashyStore = {
    async ping() {},
    async upsertGoogleUser({ sub }) {
      return { userId: `google-${sub}` };
    },
    async getEffectiveSettings(userId) {
      return state.settings.get(userId) ?? defaultSettings(userId);
    },
    async saveSettings({ userId, naggingProfile, autoDoneDaysThreshold, defaultWasherMins }) {
      const saved: SettingsRow = { userId, naggingProfile, autoDoneDaysThreshold, defaultWasherMins };
      state.settings.set(userId, saved);
      return saved;
    },
    async getBootstrapData(userId) {
      return {
        batches: [...state.batches],
        batchCategories: [...state.batchCategories],
        categories,
        washRules,
        settings: state.settings.get(userId) ?? defaultSettings(userId),
      };
    },
    async listBatches() {
      return [...state.batches];
    },
    async getBatchById(batchId) {
      const row = state.batches.find((b) => b.id === batchId);
      return row ? { ...row, metadata: row.metadata ? { ...(row.metadata as Record<string, unknown>) } : row.metadata } : null;
    },
    async insertBatch({ id, status, priorityScore, ownerId, metadata, categoryId }) {
      const row: BatchRow = {
        id,
        status,
        priorityScore,
        ownerId,
        handlerId: null,
        createdAt: new Date(),
        metadata,
      };
      state.batches.push(row);
      if (categoryId) {
        state.batchCategories.push({ batchId: id, categoryId });
      }
      return row;
    },
    async updateBatch({ batchId, status, metadata, categoryId }) {
      const row = state.batches.find((b) => b.id === batchId);
      if (!row) throw new Error('NOT_FOUND');
      row.status = status;
      row.metadata = metadata;
      if (categoryId && !state.batchCategories.some((l) => l.batchId === batchId && l.categoryId === categoryId)) {
        state.batchCategories.push({ batchId, categoryId });
      }
      return row;
    },
    async listCandidateBatchesForReconcile() {
      return state.batches.filter((b) =>
        ['BACKLOG', 'SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD'].includes(b.status)
      );
    },
    async getBatchWashDurationMins(batchId) {
      const link = state.batchCategories.find((l) => l.batchId === batchId);
      if (!link) return null;
      const cat = categories.find((c) => c.id === link.categoryId);
      const rule = washRules.find((r) => r.id === cat?.defaultWashRuleId);
      return rule?.baseDurationMins ?? null;
    },
    async insertBatchEvent({ batchId, eventType, fromStatus, toStatus }) {
      state.events.push({ batchId, eventType, fromStatus: fromStatus ?? null, toStatus });
    },
    async insertNotificationLog({ batchId, type, status }) {
      state.notifications.push({ batchId, type, status: status ?? 'PENDING' });
    },
    async listPushSubscriptions(userId) {
      return userId
        ? state.pushSubscriptions.filter((s) => s.userId === userId)
        : [...state.pushSubscriptions];
    },
    async getPushSubscriptionById(id, userId) {
      const found = state.pushSubscriptions.find(
        (s) => s.id === id && (!userId || s.userId === userId)
      );
      return found ?? null;
    },
    async upsertPushSubscription({ userId, endpoint, p256dh, auth, userAgent, deviceLabel, enabled }) {
      const existing = state.pushSubscriptions.find((s) => s.endpoint === endpoint);
      if (existing) {
        existing.userId = userId;
        existing.p256dh = p256dh;
        existing.auth = auth;
        existing.userAgent = userAgent;
        if (deviceLabel !== undefined) existing.deviceLabel = deviceLabel;
        if (enabled !== undefined) existing.enabled = enabled;
        return existing;
      }
      const created: PushSubscriptionRecord = {
        id: `sub-${state.pushSubscriptions.length + 1}`,
        userId,
        endpoint,
        p256dh,
        auth,
        userAgent,
        deviceLabel: deviceLabel ?? null,
        enabled: enabled ?? true,
        createdAt: new Date(),
        lastUsedAt: null,
      };
      state.pushSubscriptions.push(created);
      return created;
    },
    async updatePushSubscription({ id, userId, deviceLabel, enabled }) {
      const found = state.pushSubscriptions.find(
        (s) => s.id === id && (!userId || s.userId === userId)
      );
      if (!found) return null;
      if (deviceLabel !== undefined) found.deviceLabel = deviceLabel;
      if (enabled !== undefined) found.enabled = enabled;
      return found;
    },
    async deletePushSubscription(endpoint, userId) {
      state.pushSubscriptions = state.pushSubscriptions.filter(
        (s) => !(s.endpoint === endpoint && (!userId || s.userId === userId))
      );
    },
    async deletePushSubscriptionById(id, userId) {
      const before = state.pushSubscriptions.length;
      state.pushSubscriptions = state.pushSubscriptions.filter(
        (s) => !(s.id === id && (!userId || s.userId === userId))
      );
      return state.pushSubscriptions.length < before;
    },
    async touchPushSubscription(endpoint) {
      const found = state.pushSubscriptions.find((s) => s.endpoint === endpoint);
      if (found) found.lastUsedAt = new Date();
    },
    async getGoogleCalendarConnection(userId) {
      return state.calendarConnections.get(userId) ?? null;
    },
    async upsertGoogleCalendarConnection({
      userId,
      refreshToken,
      accessToken,
      expiresAt,
      scope,
      enabled,
    }) {
      const existing = state.calendarConnections.get(userId);
      const next: GoogleCalendarConnectionRecord = {
        userId,
        refreshToken: refreshToken || existing?.refreshToken || '',
        accessToken: accessToken !== undefined ? accessToken : (existing?.accessToken ?? null),
        expiresAt: expiresAt !== undefined ? expiresAt : (existing?.expiresAt ?? null),
        scope: scope !== undefined ? scope : (existing?.scope ?? null),
        calendarId: 'primary',
        eventTag: null,
        enabled: enabled !== undefined ? enabled : (existing?.enabled ?? true),
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastError: null,
      };
      state.calendarConnections.set(userId, next);
      return next;
    },
    async updateGoogleCalendarSyncState({
      userId,
      accessToken,
      expiresAt,
      calendarId,
      eventTag,
      enabled,
      lastSyncedAt,
      lastError,
    }) {
      const existing = state.calendarConnections.get(userId);
      if (!existing) return null;
      if (accessToken !== undefined) existing.accessToken = accessToken;
      if (expiresAt !== undefined) existing.expiresAt = expiresAt;
      if (calendarId !== undefined) existing.calendarId = calendarId;
      if (eventTag !== undefined) existing.eventTag = eventTag;
      if (enabled !== undefined) existing.enabled = enabled;
      if (lastSyncedAt !== undefined) existing.lastSyncedAt = lastSyncedAt;
      if (lastError !== undefined) existing.lastError = lastError;
      return existing;
    },
    async deleteGoogleCalendarConnection(userId) {
      state.calendarConnections.delete(userId);
    },
  };

  return { store, state };
}

function createMockPushDispatcher(state: TestMemoryState): PushDispatcher {
  return {
    isConfigured: () => true,
    getPublicKey: () => 'BTestPublicKeyValue',
    async send(sub, payload) {
      if (sub.endpoint.includes('gone.example')) {
        return { ok: false, gone: true, error: 'HTTP_410' };
      }
      state.sentPushes.push({ endpoint: sub.endpoint, payload });
      return { ok: true };
    },
  };
}

function createMockCalendarClient(state: TestMemoryState): CalendarSyncClient {
  let seq = 0;
  return {
    async upsertBatchEvent(_conn, input) {
      const eventId = input.existingEventId || `gcal-evt-${++seq}`;
      state.calendarCalls.push({ action: 'UPSERT', batchId: input.batchId, eventId });
      return { eventId };
    },
    async deleteBatchEvent(_conn, eventId) {
      state.calendarCalls.push({ action: 'DELETE', eventId });
      return { ok: true };
    },
    async listBusyIntervals(_conn, timeMinIso, timeMaxIso) {
      return { busy: [{ start: timeMinIso, end: timeMaxIso }] };
    },
  };
}

async function startTestServer(opts: {
  authRequired: boolean;
  staticDir: string;
  withPush?: boolean;
  withCalendar?: boolean;
}) {
  const { store, state } = createMemoryStore();
  const secret = 's'.repeat(64);
  const authConfig = loadAuthConfig({
    NODE_ENV: opts.authRequired ? 'production' : 'development',
    GOOGLE_CLIENT_ID: opts.authRequired ? 'test-client-id' : '',
    GOOGLE_CLIENT_SECRET: opts.authRequired ? 'test-client-secret' : '',
    ALLOWED_GOOGLE_EMAILS: opts.authRequired ? 'owner@example.com' : '',
    SESSION_SECRET: secret,
    APP_ORIGIN: 'http://127.0.0.1',
  });

  const handler = createWashyRequestHandler({
    authConfig,
    store,
    staticDir: opts.staticDir,
    pushDispatcher: opts.withPush ? createMockPushDispatcher(state) : undefined,
    calendarClient: opts.withCalendar ? createMockCalendarClient(state) : undefined,
  });
  const server = http.createServer((req, res) => {
    handler(req, res).catch(() => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end();
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const validCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    signPayload({ userId: 'google-1', email: 'owner@example.com', name: 'Owner', exp: Date.now() + 60_000 }, secret)
  )}`;

  return {
    baseUrl,
    state,
    validCookie,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('washy-api HTTP integration tests', () => {
  let tmpRoot: string;
  let staticDir: string;

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'washy-api-test-'));
    staticDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(staticDir, { recursive: true });
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><html lang="en"><head><title>washy-ui</title></head><body>Washy SPA</body></html>');
    fs.writeFileSync(path.join(staticDir, 'manifest.json'), '{"name":"Washy"}');
    fs.writeFileSync(path.join(staticDir, 'sw.js'), 'self.addEventListener("push",()=>{});');
    fs.writeFileSync(path.join(tmpRoot, 'secret.txt'), 'TOP_SECRET_DO_NOT_SERVE');
  });

  afterAll(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('protege endpoints privados con 401 y permite acceso con cookie HMAC válida', async () => {
    const srv = await startTestServer({ authRequired: true, staticDir });
    try {
      const health = await fetch(`${srv.baseUrl}/api/health`);
      expect(health.status).toBe(200);
      expect(health.headers.get('x-content-type-options')).toBe('nosniff');
      expect(health.headers.get('x-frame-options')).toBe('DENY');

      for (const [method, endpoint] of [
        ['GET', '/api/bootstrap'],
        ['POST', '/api/batches'],
        ['GET', '/api/settings'],
        ['POST', '/api/reconcile'],
        ['GET', '/api/push/public-key'],
      ] as const) {
        const resNoCookie = await fetch(`${srv.baseUrl}${endpoint}`, { method });
        expect(resNoCookie.status).toBe(401);

        const resBadCookie = await fetch(`${srv.baseUrl}${endpoint}`, {
          method,
          headers: { Cookie: `${SESSION_COOKIE_NAME}=forged.token` },
        });
        expect(resBadCookie.status).toBe(401);
      }

      const me = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Cookie: srv.validCookie },
      });
      expect(me.status).toBe(200);
      expect(await me.json()).toMatchObject({ authRequired: true, authenticated: true });

      const bootstrap = await fetch(`${srv.baseUrl}/api/bootstrap`, {
        headers: { Cookie: srv.validCookie },
      });
      expect(bootstrap.status).toBe(200);

      const logout = await fetch(`${srv.baseUrl}/api/auth/logout`, { method: 'POST' });
      expect(logout.status).toBe(200);
      expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    } finally {
      await srv.close();
    }
  });

  it('asigna folios secuenciales T-NNN y aplica mutex Lavadora vs Cubeta y límite WIP=2', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir });
    try {
      const r1 = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'SOAKING', metadata: { soakingLocation: 'BUCKET' }, enforceWipGuard: true }),
      });
      expect(r1.status).toBe(201);
      const b1 = (await r1.json()).batch;
      expect(b1.metadata.batchNumber).toBe('T-001');

      const r2 = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'WASHING', enforceWipGuard: true }),
      });
      expect(r2.status).toBe(201);
      const b2 = (await r2.json()).batch;
      expect(b2.metadata.batchNumber).toBe('T-002');

      const r3 = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'BACKLOG', enforceWipGuard: true }),
      });
      expect(r3.status).toBe(409);
      expect(await r3.json()).toMatchObject({ error: 'WIP_LIMIT_REACHED', washerBusy: true, activeCount: 2 });

      await fetch(`${srv.baseUrl}/api/batches/${b2.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DRYING' }),
      });
      const r4 = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'BACKLOG', enforceWipGuard: true }),
      });
      expect(r4.status).toBe(409);
      expect(await r4.json()).toMatchObject({ error: 'WIP_LIMIT_REACHED', washerBusy: false, activeCount: 2 });
    } finally {
      await srv.close();
    }
  });

  it('soporta PATCH con unsetMetadataKeys, 404 y validación de PUT /api/settings', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir });
    try {
      const missing = await fetch(`${srv.baseUrl}/api/batches/does-not-exist`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DONE' }),
      });
      expect(missing.status).toBe(404);

      const createdRes = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'WASHING',
          metadata: { machineFinishedAt: 123456, pendingNotificationId: 'notif-1', label: 'Gym' },
        }),
      });
      const created = (await createdRes.json()).batch;

      const patchedRes = await fetch(`${srv.baseUrl}/api/batches/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'DRYING',
          metadata: { needsHangingAlert: false },
          unsetMetadataKeys: ['machineFinishedAt', 'pendingNotificationId'],
        }),
      });
      expect(patchedRes.status).toBe(200);
      const patched = (await patchedRes.json()).batch;
      expect(patched.status).toBe('DRYING');
      expect(patched.metadata.label).toBe('Gym');
      expect(patched.metadata.machineFinishedAt).toBeUndefined();
      expect(patched.metadata.pendingNotificationId).toBeUndefined();
      expect(srv.state.events.some((e) => e.fromStatus === 'WASHING' && e.toStatus === 'DRYING')).toBe(true);

      const badSettings = await fetch(`${srv.baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ naggingProfile: 'INVALID', autoDoneDaysThreshold: 0, defaultWasherMins: 5 }),
      });
      expect(badSettings.status).toBe(400);

      const okSettings = await fetch(`${srv.baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ naggingProfile: 'HARD', autoDoneDaysThreshold: 5, defaultWasherMins: 45 }),
      });
      expect(okSettings.status).toBe(200);
      expect(await okSettings.json()).toEqual({
        settings: {
          userId: 'local-user-default',
          naggingProfile: 'HARD',
          autoDoneDaysThreshold: 5,
          defaultWasherMins: 45,
        },
      });
    } finally {
      await srv.close();
    }
  });

  it('gestiona suscripciones Web Push, poda 410 y envía aviso de prueba', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir, withPush: true });
    try {
      const pk = await (await fetch(`${srv.baseUrl}/api/push/public-key`)).json();
      expect(pk).toEqual({ configured: true, publicKey: 'BTestPublicKeyValue', subscribedCount: 0 });

      const badSub = await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: 'http://insecure.example/sub', keys: { p256dh: 'k1', auth: 'a1' } }),
      });
      expect(badSub.status).toBe(400);

      const okSub = await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: 'https://push.example/ok', keys: { p256dh: 'k1', auth: 'a1' } }),
      });
      expect(okSub.status).toBe(200);
      expect(await okSub.json()).toEqual({ ok: true, subscribedCount: 1 });

      await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: 'https://gone.example/old', keys: { p256dh: 'k2', auth: 'a2' } }),
      });

      const testPush = await fetch(`${srv.baseUrl}/api/push/test`, { method: 'POST' });
      expect(testPush.status).toBe(200);
      expect(await testPush.json()).toEqual({ sent: 1, failed: 0, pruned: 1 });
      expect(srv.state.pushSubscriptions.length).toBe(1);
      expect(srv.state.sentPushes[0]?.payload.url).toBe('/settings');

      const del = await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: 'https://push.example/ok' }),
      });
      expect(del.status).toBe(200);
      expect(await del.json()).toEqual({ ok: true, subscribedCount: 0 });
    } finally {
      await srv.close();
    }
  });

  it('soporta múltiples dispositivos estilo Google Devices (listar, renombrar, pausar, probar uno y quitar)', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir, withPush: true });
    try {
      await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
        },
        body: JSON.stringify({ endpoint: 'https://push.example/pixel', keys: { p256dh: 'kp', auth: 'ap' } }),
      });
      await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({ endpoint: 'https://push.example/pc', keys: { p256dh: 'kw', auth: 'aw' } }),
      });

      const listRes = await (await fetch(`${srv.baseUrl}/api/push/devices`)).json();
      expect(listRes.configured).toBe(true);
      expect(listRes.devices.length).toBe(2);
      const pixel = listRes.devices.find((d: { kind: string }) => d.kind === 'phone');
      const pc = listRes.devices.find((d: { kind: string }) => d.kind === 'desktop');
      expect(pixel.defaultLabel).toBe('Android · Chrome');
      expect(pc.defaultLabel).toBe('Windows · Chrome');
      expect(pixel.endpointHash).toMatch(/^[a-f0-9]{64}$/);
      expect(pixel.p256dh).toBeUndefined();
      expect(pixel.auth).toBeUndefined();
      expect(pixel.endpoint).toBeUndefined();

      // Renombrar y pausar PC
      const patchRes = await fetch(`${srv.baseUrl}/api/push/devices/${pc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceLabel: '  PC casa  ', enabled: false }),
      });
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()).device;
      expect(patched.deviceLabel).toBe('PC casa');
      expect(patched.enabled).toBe(false);

      // Re-suscribir el mismo endpoint conserva nombre y pausa
      await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: 'https://push.example/pc', keys: { p256dh: 'kw2', auth: 'aw2' } }),
      });
      const afterResub = await (await fetch(`${srv.baseUrl}/api/push/devices`)).json();
      const pcAfter = afterResub.devices.find((d: { id: string }) => d.id === pc.id);
      expect(pcAfter.deviceLabel).toBe('PC casa');
      expect(pcAfter.enabled).toBe(false);

      // POST /api/push/test omite el dispositivo pausado
      srv.state.sentPushes.length = 0;
      const testAll = await (await fetch(`${srv.baseUrl}/api/push/test`, { method: 'POST' })).json();
      expect(testAll).toEqual({ sent: 1, failed: 0, pruned: 0 });
      expect(srv.state.sentPushes.map((p) => p.endpoint)).toEqual(['https://push.example/pixel']);

      // POST /api/reconcile también omite el dispositivo pausado
      srv.state.sentPushes.length = 0;
      await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'WASHING',
          metadata: { expectedMachineFinishAt: Date.now() - 60 * 60 * 1000 },
        }),
      });
      await fetch(`${srv.baseUrl}/api/reconcile`, { method: 'POST' });
      expect(srv.state.sentPushes.map((p) => p.endpoint)).toEqual(['https://push.example/pixel']);

      // POST /api/push/devices/:id/test prueba SOLO el dispositivo elegido (incluso pausado)
      srv.state.sentPushes.length = 0;
      const testOne = await (
        await fetch(`${srv.baseUrl}/api/push/devices/${pc.id}/test`, { method: 'POST' })
      ).json();
      expect(testOne).toEqual({ ok: true, sent: 1, failed: 0, pruned: 0 });
      expect(srv.state.sentPushes.map((p) => p.endpoint)).toEqual(['https://push.example/pc']);
      expect(srv.state.sentPushes[0]?.payload.body).toContain('PC casa');

      // DELETE remoto
      const delRes = await fetch(`${srv.baseUrl}/api/push/devices/${pc.id}`, { method: 'DELETE' });
      expect(delRes.status).toBe(200);
      const afterDel = await (await fetch(`${srv.baseUrl}/api/push/devices`)).json();
      expect(afterDel.devices.length).toBe(1);

      const missingPatch = await fetch(`${srv.baseUrl}/api/push/devices/non-existent`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      });
      expect(missingPatch.status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it('reconcilia con cooldown determinista (WASHING, DRYING, BACKLOG agendado) y Auto-Done', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir, withPush: true });
    try {
      await fetch(`${srv.baseUrl}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: 'https://push.example/device', keys: { p256dh: 'k1', auth: 'a1' } }),
      });

      const now = Date.now();
      const washBatch = (
        await (
          await fetch(`${srv.baseUrl}/api/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'WASHING',
              metadata: { expectedMachineFinishAt: now - 60 * 60 * 1000 },
            }),
          })
        ).json()
      ).batch;

      const dryBatch = (
        await (
          await fetch(`${srv.baseUrl}/api/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'DRYING',
              metadata: { dryingStartedAt: now - 5 * 60 * 60 * 1000, estimatedDryingMins: 180 },
            }),
          })
        ).json()
      ).batch;

      const schedBatch = (
        await (
          await fetch(`${srv.baseUrl}/api/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'BACKLOG',
              metadata: { calendarScheduledAt: new Date(now - 5 * 60 * 1000).toISOString() },
            }),
          })
        ).json()
      ).batch;

      const chairBatch = (
        await (
          await fetch(`${srv.baseUrl}/api/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'READY_TO_FOLD',
              metadata: { dryingFinishedAt: now - 4 * 24 * 60 * 60 * 1000 },
            }),
          })
        ).json()
      ).batch;

      const rec1 = await (await fetch(`${srv.baseUrl}/api/reconcile`, { method: 'POST' })).json();
      expect(rec1.reconciledCount).toBe(4);
      expect(rec1.notifications.length).toBe(3);
      expect(srv.state.sentPushes.length).toBe(3);

      // 2ª llamada inmediata: cooldown determinista bloquea reenvíos y duplicados
      const rec2 = await (await fetch(`${srv.baseUrl}/api/reconcile`, { method: 'POST' })).json();
      expect(rec2.notifications.length).toBe(0);
      expect(srv.state.sentPushes.length).toBe(3);

      expect(srv.state.batches.find((b) => b.id === washBatch.id)?.status).toBe('WASHING');
      expect(srv.state.batches.find((b) => b.id === dryBatch.id)?.status).toBe('DRYING');
      expect(srv.state.batches.find((b) => b.id === schedBatch.id)?.status).toBe('BACKLOG');
      expect(srv.state.batches.find((b) => b.id === chairBatch.id)?.status).toBe('DONE');
    } finally {
      await srv.close();
    }
  });

  it('sirve manifest.json, sw.js, SPA y bloquea path traversal fuera de staticDir', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir });
    try {
      const manifest = await fetch(`${srv.baseUrl}/manifest.json`);
      expect(manifest.status).toBe(200);
      expect(manifest.headers.get('content-type')).toContain('application/manifest+json');

      const sw = await fetch(`${srv.baseUrl}/sw.js`);
      expect(sw.status).toBe(200);
      expect(sw.headers.get('cache-control')).toBe('no-cache');

      const spa = await fetch(`${srv.baseUrl}/batch/123`);
      expect(spa.status).toBe(200);
      const spaHtml = await spa.text();
      expect(spaHtml).toContain('Washy SPA');
      expect(spaHtml).toContain('lang="es"');
      expect(spaHtml).toContain('<title>Washy</title>');
      expect(spaHtml).toContain('rel="manifest"');

      const traversalRaw = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: Number(new URL(srv.baseUrl).port),
            path: '/%2e%2e/secret.txt',
            method: 'GET',
          },
          (res) => {
            let body = '';
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
          }
        );
        req.on('error', reject);
        req.end();
      });
      expect([403, 404]).toContain(traversalRaw.status);
      expect(traversalRaw.body).not.toContain('TOP_SECRET_DO_NOT_SERVE');
    } finally {
      await srv.close();
    }
  });

  it('sincroniza tandas agendadas con Google Calendar (sin filtrar tokens, upsert, sync manual, pausa y borrado)', async () => {
    const payload = buildCalendarEventPayload({
      batchId: 'b-1',
      batchNumber: 'T-007',
      label: 'Toallas',
      eventTag: 'hogar',
      scheduledAtIso: '2026-12-30T16:00:00.000Z',
      durationMins: 45,
      appOrigin: 'https://washy.juanpagilg.site',
    });
    expect(payload.summary).toBe('Lavado · T-007 · Toallas #hogar');
    expect(payload.description).toContain('Etiqueta: #hogar');
    expect(payload.description).toContain('https://washy.juanpagilg.site/batch/b-1');
    expect(payload.end.dateTime).toBe('2026-12-30T16:45:00.000Z');

    const srv = await startTestServer({ authRequired: false, staticDir, withCalendar: true });
    try {
      const initialStatus = await (await fetch(`${srv.baseUrl}/api/calendar/status`)).json();
      expect(initialStatus.connected).toBe(false);
      expect(initialStatus.refreshToken).toBeUndefined();

      // Crea una tanda agendada ANTES de conectar Calendar
      const preBatch = (
        await (
          await fetch(`${srv.baseUrl}/api/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'BACKLOG',
              metadata: { calendarScheduledAt: '2026-12-30T16:00:00.000Z', label: 'Mañana' },
            }),
          })
        ).json()
      ).batch;
      expect(srv.state.calendarCalls.length).toBe(0);

      // Conecta Google Calendar en store
      srv.state.calendarConnections.set('local-user-default', {
        userId: 'local-user-default',
        refreshToken: 'secret-refresh-token',
        accessToken: 'secret-access-token',
        expiresAt: new Date(Date.now() + 3600 * 1000),
        scope: `openid email ${GOOGLE_CALENDAR_SCOPE}`,
        calendarId: 'primary',
        eventTag: null,
        enabled: true,
        lastSyncedAt: null,
        lastError: null,
      });

      // Sincronización manual sube la tanda de mañana
      const syncRes = await (await fetch(`${srv.baseUrl}/api/calendar/sync`, { method: 'POST' })).json();
      expect(syncRes).toEqual({ ok: true, syncedCount: 1, failedCount: 0, lastError: null });
      expect(srv.state.calendarCalls).toEqual([
        { action: 'UPSERT', batchId: preBatch.id, eventId: 'gcal-evt-1' },
      ]);

      const statusAfter = await (await fetch(`${srv.baseUrl}/api/calendar/status`)).json();
      expect(statusAfter.connected).toBe(true);
      expect(statusAfter.enabled).toBe(true);
      expect(statusAfter.upcomingSyncedCount).toBe(1);
      expect(statusAfter.refreshToken).toBeUndefined();
      expect(statusAfter.accessToken).toBeUndefined();

      // Cerrar la tanda elimina el evento de Google Calendar
      const doneRes = await (
        await fetch(`${srv.baseUrl}/api/batches/${preBatch.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'DONE' }),
        })
      ).json();
      expect(doneRes.batch.metadata.googleEventId).toBeUndefined();
      expect(srv.state.calendarCalls[1]).toEqual({ action: 'DELETE', eventId: 'gcal-evt-1' });

      // Guardar calendarId personalizado y etiqueta Sunsama
      const cfgRes = await (
        await fetch(`${srv.baseUrl}/api/calendar/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ calendarId: 'washy-custom@group.calendar.google.com', eventTag: 'lavado' }),
        })
      ).json();
      expect(cfgRes).toMatchObject({
        ok: true,
        calendarId: 'washy-custom@group.calendar.google.com',
        eventTag: '#lavado',
      });

      // Consulta freeBusy (sin filtrar tokens)
      const busyRes = await (await fetch(`${srv.baseUrl}/api/calendar/busy?hours=6`)).json();
      expect(busyRes.ok).toBe(true);
      expect(busyRes.busy.length).toBe(1);

      // Limpieza zombie cuando AUTO_DONE_CHAIR_BUFFER cierra una tanda con googleEventId
      srv.state.calendarCalls.length = 0;
      const zombieBatch = (
        await (
          await fetch(`${srv.baseUrl}/api/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'READY_TO_FOLD',
              metadata: {
                dryingFinishedAt: Date.now() - 5 * 24 * 60 * 60 * 1000,
                googleEventId: 'gcal-zombie-1',
              },
            }),
          })
        ).json()
      ).batch;
      await fetch(`${srv.baseUrl}/api/reconcile`, { method: 'POST' });
      expect(srv.state.batches.find((b) => b.id === zombieBatch.id)?.status).toBe('DONE');
      expect(srv.state.batches.find((b) => b.id === zombieBatch.id)?.metadata).not.toHaveProperty('googleEventId');
      expect(srv.state.calendarCalls).toEqual([{ action: 'DELETE', eventId: 'gcal-zombie-1' }]);

      // Pausar y desconectar
      const pauseRes = await (
        await fetch(`${srv.baseUrl}/api/calendar/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: false }),
        })
      ).json();
      expect(pauseRes).toMatchObject({ ok: true, enabled: false });

      const delRes = await (
        await fetch(`${srv.baseUrl}/api/calendar/connection`, { method: 'DELETE' })
      ).json();
      expect(delRes).toEqual({ ok: true });
      const finalStatus = await (await fetch(`${srv.baseUrl}/api/calendar/status`)).json();
      expect(finalStatus.connected).toBe(false);
    } finally {
      await srv.close();
    }
  });

  it('expone Sunny MCP stateless en POST /api/mcp (fail-closed con SUNNY_MCP_API_KEY, tools list y llamada)', async () => {
    const prevKey = process.env.SUNNY_MCP_API_KEY;
    const srv = await startTestServer({ authRequired: false, staticDir, withCalendar: true });
    try {
      // GET devuelve 405
      const getRes = await fetch(`${srv.baseUrl}/api/mcp`);
      expect(getRes.status).toBe(405);

      // Sin SUNNY_MCP_API_KEY -> 503 fail-closed
      delete process.env.SUNNY_MCP_API_KEY;
      const noKeyRes = await fetch(`${srv.baseUrl}/api/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      expect(noKeyRes.status).toBe(503);

      // Clave válida -> 401 con clave errónea
      const testKey = 'washy-sunny-mcp-test-key-0123456789';
      process.env.SUNNY_MCP_API_KEY = testKey;
      const badKeyRes = await fetch(`${srv.baseUrl}/api/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: 'Bearer wrong-key',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      expect(badKeyRes.status).toBe(401);

      // tools/list con clave válida
      const listRes = await fetch(`${srv.baseUrl}/api/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${testKey}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      });
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      const toolNames = (listJson.result?.tools ?? []).map((t: { name: string }) => t.name);
      expect(toolNames).toContain('get_washy_status');
      expect(toolNames).toContain('get_ritual_triage');
      expect(toolNames).toContain('suggest_best_wash_windows');
      expect(toolNames).toContain('list_waiting_batches');
      expect(toolNames).toContain('schedule_batch');
      expect(toolNames).toContain('reschedule_batch');
      expect(toolNames).toContain('update_batch_status');

      // schedule_batch + get_washy_status via MCP
      const schedRes = await fetch(`${srv.baseUrl}/api/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'x-api-key': testKey,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'schedule_batch',
            arguments: { label: 'Sábanas MCP', scheduledAtIso: '2026-12-30T16:00:00.000Z' },
          },
        }),
      });
      expect(schedRes.status).toBe(200);
      const schedJson = await schedRes.json();
      expect(schedJson.result?.structuredContent?.ok).toBe(true);
      expect(schedJson.result?.structuredContent?.batch?.batchNumber).toBe('T-001');

      const statusRes = await fetch(`${srv.baseUrl}/api/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${testKey}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'get_washy_status', arguments: {} },
        }),
      });
      expect(statusRes.status).toBe(200);
      const statusJson = await statusRes.json();
      expect(statusJson.result?.structuredContent?.waitingCount).toBe(1);
    } finally {
      if (prevKey === undefined) delete process.env.SUNNY_MCP_API_KEY;
      else process.env.SUNNY_MCP_API_KEY = prevKey;
      await srv.close();
    }
  });
});
