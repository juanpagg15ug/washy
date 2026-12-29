import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadAuthConfig, SESSION_COOKIE_NAME, signPayload } from './auth';
import { createWashyRequestHandler } from './server';
import { defaultSettings, type BatchCategoryRow, type BatchRow, type SettingsRow, type WashyStore } from './store';

interface TestMemoryState {
  batches: BatchRow[];
  batchCategories: BatchCategoryRow[];
  events: Array<{ batchId: string; eventType: string; fromStatus: string | null; toStatus: string }>;
  notifications: Array<{ batchId: string; type: string }>;
  settings: Map<string, SettingsRow>;
}

function createMemoryStore(): { store: WashyStore; state: TestMemoryState } {
  const state: TestMemoryState = {
    batches: [],
    batchCategories: [],
    events: [],
    notifications: [],
    settings: new Map(),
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
        b.status === 'WASHING' || b.status === 'SOAKING' || b.status === 'READY_TO_FOLD'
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
    async insertNotificationLog({ batchId, type }) {
      state.notifications.push({ batchId, type });
    },
  };

  return { store, state };
}

async function startTestServer(opts: { authRequired: boolean; staticDir: string }) {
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

  const handler = createWashyRequestHandler({ authConfig, store, staticDir: opts.staticDir });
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
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><html><body>Washy SPA</body></html>');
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

      // 2ª tanda PERMITIDA porque la 1ª está en CUBETA
      const r2 = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'WASHING', enforceWipGuard: true }),
      });
      expect(r2.status).toBe(201);
      const b2 = (await r2.json()).batch;
      expect(b2.metadata.batchNumber).toBe('T-002');

      // 3ª tanda BLOQUEADA (lavadora ocupada + WIP=2)
      const r3 = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'BACKLOG', enforceWipGuard: true }),
      });
      expect(r3.status).toBe(409);
      expect(await r3.json()).toMatchObject({ error: 'WIP_LIMIT_REACHED', washerBusy: true, activeCount: 2 });

      // Si liberamos la lavadora pero seguimos en WIP=2, sigue bloqueado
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

  it('reconcilia WASHING vencida sin saltar a READY_TO_FOLD y auto-cierra READY_TO_FOLD tras el umbral', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir });
    try {
      const now = Date.now();
      const washRes = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'WASHING',
          metadata: { expectedMachineFinishAt: now - 60 * 60 * 1000 },
        }),
      });
      const washBatch = (await washRes.json()).batch;

      const chairRes = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'READY_TO_FOLD',
          metadata: { dryingFinishedAt: now - 4 * 24 * 60 * 60 * 1000 },
        }),
      });
      const chairBatch = (await chairRes.json()).batch;

      const recRes = await fetch(`${srv.baseUrl}/api/reconcile`, { method: 'POST' });
      expect(recRes.status).toBe(200);
      const recJson = await recRes.json();
      expect(recJson.reconciledCount).toBe(2);
      expect(recJson.notifications.length).toBe(1);
      expect(recJson.notifications[0].batchId).toBe(washBatch.id);

      const washAfter = srv.state.batches.find((b) => b.id === washBatch.id)!;
      expect(washAfter.status).toBe('WASHING');
      expect((washAfter.metadata as Record<string, unknown>).needsHangingAlert).toBe(true);
      expect(srv.state.notifications.length).toBe(1);

      const chairAfter = srv.state.batches.find((b) => b.id === chairBatch.id)!;
      expect(chairAfter.status).toBe('DONE');
      expect(srv.state.events.some((e) => e.batchId === chairBatch.id && e.eventType === 'SYSTEM_AUTO_DONE')).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it('sirve la SPA en rutas cliente y bloquea path traversal fuera de staticDir', async () => {
    const srv = await startTestServer({ authRequired: false, staticDir });
    try {
      const spa = await fetch(`${srv.baseUrl}/batch/123`);
      expect(spa.status).toBe(200);
      expect(await spa.text()).toContain('Washy SPA');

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
});
