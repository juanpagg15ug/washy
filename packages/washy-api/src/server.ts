import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { runMigrations } from 'washy-core/src/db/migrate';
import { DEFAULT_LOCAL_USER_ID, runSeed } from 'washy-core/src/db/seed';
import { getNextBatchNumber } from 'washy-core/src/rules/batchNumber';
import { parseDeviceSummary } from 'washy-core/src/rules/deviceLabel';
import type { NaggingProfile } from 'washy-core/src/rules/nagging';
import {
  countActiveWip,
  evaluateBatchReconciliation,
  isWasherOccupied,
  type ReconcilableBatchMetadata,
} from 'washy-core/src/rules/reconciliation';
import {
  buildGoogleAuthUrl,
  buildSetCookie,
  createPkcePair,
  exchangeGoogleCode,
  isEmailAllowed,
  loadAuthConfig,
  OAUTH_STATE_COOKIE_NAME,
  parseCookies,
  SESSION_COOKIE_NAME,
  signPayload,
  validateAuthConfig,
  verifyPayload,
  type AuthConfig,
  type OAuthStatePayload,
  type SessionPayload,
} from './auth';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  createGoogleCalendarClient,
  createNoopCalendarClient,
  GOOGLE_CALENDAR_SCOPE,
  normalizeEventTag,
  type CalendarSyncClient,
} from './calendar';
import { createWashyMcpServer, verifySunnyMcpApiKey } from './mcp/sunny-mcp-server';
import {
  createNoopPushDispatcher,
  createWebPushDispatcher,
  loadVapidConfig,
  type PushDispatcher,
  type PushPayload,
} from './push';
import { createPgStore, type BatchRow, type WashyStore } from './store';

const SESSION_MAX_AGE_SECS = 7 * 24 * 60 * 60;
const OAUTH_STATE_MAX_AGE_SECS = 10 * 60;
const RECONCILE_INTERVAL_MS = 60 * 1000;

const VALID_BATCH_STATUSES = new Set([
  'BACKLOG',
  'SOAKING',
  'WASHING',
  'DRYING',
  'READY_TO_FOLD',
  'DONE',
]);
const VALID_EVENT_TYPES = new Set([
  'STATE_CHANGE',
  'HANDOFF',
  'WEATHER_DELAY',
  'ABORT',
  'SYSTEM_AUTO_DONE',
]);
const VALID_NAGGING_PROFILES = new Set(['SOFT', 'MEDIUM', 'HARD']);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

interface RequestUser {
  id: string;
  email: string | null;
  name: string;
}

export interface WashyHandlerDeps {
  authConfig: AuthConfig;
  store: WashyStore;
  staticDir: string;
  pushDispatcher?: PushDispatcher;
  calendarClient?: CalendarSyncClient;
  port?: number;
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string | string[]>
): void {
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function redirect(res: http.ServerResponse, location: string, setCookies?: string[]): void {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  if (setCookies && setCookies.length > 0) {
    res.setHeader('Set-Cookie', setCookies);
  }
  res.end();
}

async function readJsonBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1024 * 1024) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

function hashEndpoint(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

function serializePushDevice(sub: {
  id: string;
  endpoint: string;
  userAgent: string | null;
  deviceLabel: string | null;
  enabled: boolean;
  createdAt?: Date | string | null;
  lastUsedAt?: Date | string | null;
}) {
  const summary = parseDeviceSummary(sub.userAgent);
  const toIso = (val: Date | string | null | undefined): string | null => {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString();
    return typeof val === 'string' ? val : null;
  };
  return {
    id: sub.id,
    deviceLabel: sub.deviceLabel ?? null,
    defaultLabel: summary.defaultLabel,
    kind: summary.kind,
    os: summary.os,
    browser: summary.browser,
    endpointHash: hashEndpoint(sub.endpoint),
    enabled: sub.enabled !== false,
    createdAt: toIso(sub.createdAt),
    lastUsedAt: toIso(sub.lastUsedAt),
  };
}

async function dispatchPushToUser(
  store: WashyStore,
  pushDispatcher: PushDispatcher,
  userId: string | undefined,
  payload: PushPayload
): Promise<{ sent: number; failed: number; pruned: number }> {
  if (!pushDispatcher.isConfigured()) {
    return { sent: 0, failed: 0, pruned: 0 };
  }
  const allSubs = await store.listPushSubscriptions(userId);
  const subs = allSubs.filter((s) => s.enabled !== false);
  let sent = 0;
  let failed = 0;
  let pruned = 0;

  for (const sub of subs) {
    const result = await pushDispatcher.send(sub, payload);
    if (result.ok) {
      sent += 1;
      await store.touchPushSubscription(sub.endpoint);
    } else if (result.gone) {
      pruned += 1;
      await store.deletePushSubscription(sub.endpoint);
    } else {
      failed += 1;
    }
  }
  return { sent, failed, pruned };
}

export async function runReconciliationPass(input: {
  store: WashyStore;
  pushDispatcher: PushDispatcher;
  calendarClient?: CalendarSyncClient;
  authConfig?: AuthConfig;
  fallbackUserId?: string;
  nowMs?: number;
}) {
  const { store, pushDispatcher, calendarClient, authConfig, fallbackUserId, nowMs = Date.now() } = input;
  const candidateBatches = await store.listCandidateBatchesForReconcile();
  const notifications: Array<{
    batchId: string;
    action:
      | 'NOTIFY_NEEDS_HANGING'
      | 'NOTIFY_SOAK_READY'
      | 'NOTIFY_DRYING_READY'
      | 'NOTIFY_DRY_BOX_READY'
      | 'NOTIFY_SCHEDULED_REMINDER';
    title: string;
    body: string;
    severity: string;
  }> = [];

  for (const batch of candidateBatches) {
    const targetUserId = batch.ownerId ?? fallbackUserId ?? DEFAULT_LOCAL_USER_ID;
    const settings = await store.getEffectiveSettings(targetUserId);
    const naggingProfile = (settings.naggingProfile as NaggingProfile) || 'MEDIUM';
    const autoDoneDaysThreshold = settings.autoDoneDaysThreshold ?? 3;
    const defaultWasherMins = settings.defaultWasherMins ?? 30;

    const metadata = ((batch.metadata ?? {}) as Record<string, unknown>) as ReconcilableBatchMetadata;
    let durationMins = defaultWasherMins;
    if (batch.status === 'WASHING') {
      const customDuration = await store.getBatchWashDurationMins(batch.id);
      if (customDuration) durationMins = customDuration;
    }

    const decision = evaluateBatchReconciliation({
      batch: {
        id: batch.id,
        status: batch.status,
        createdAt: batch.createdAt,
        metadata,
      },
      nowMs,
      durationMins,
      naggingProfile,
      autoDoneDaysThreshold,
    });

    if (decision.action === 'AUTO_DONE_CHAIR_BUFFER') {
      const updatedDone = await store.updateBatch({
        batchId: batch.id,
        status: 'DONE',
        metadata: metadata as Record<string, unknown>,
      });
      await store.insertBatchEvent({
        batchId: batch.id,
        eventType: 'SYSTEM_AUTO_DONE',
        fromStatus: 'READY_TO_FOLD',
        toStatus: 'DONE',
        actorId: null,
        metadata: {
          note: 'Cierre automático sin culpa (tolerancia silla-clóset)',
          idleDays: decision.idleDays,
        },
      });
      // Limpieza de evento zombie en Google Calendar si existía
      if (calendarClient && authConfig) {
        await syncBatchWithCalendar({
          store,
          calendarClient,
          authConfig,
          userId: targetUserId,
          batch: updatedDone,
        });
      }
      continue;
    }

    if (
      decision.action === 'NOTIFY_NEEDS_HANGING' &&
      (!metadata.machineFinishedAt || !metadata.needsHangingAlert)
    ) {
      const updatedMeta: Record<string, unknown> = {
        ...metadata,
        machineFinishedAt: metadata.machineFinishedAt ?? decision.machineFinishedAt,
        needsHangingAlert: true,
      };
      await store.updateBatch({
        batchId: batch.id,
        status: batch.status,
        metadata: updatedMeta,
      });
      Object.assign(metadata, updatedMeta);
    }

    if (
      (decision.action === 'NOTIFY_NEEDS_HANGING' || decision.action === 'NOTIFY_SOAK_READY') &&
      decision.nagging.shouldNotify
    ) {
      const notifType =
        decision.nagging.severity === 'CRITICAL'
          ? 'CRITICAL'
          : decision.nagging.severity === 'WARNING'
            ? 'NAGGING'
            : 'REMINDER';

      const prevSent =
        typeof metadata.naggingNotificationsSent === 'number'
          ? metadata.naggingNotificationsSent
          : 0;

      const actions =
        decision.action === 'NOTIFY_NEEDS_HANGING'
          ? decision.inWetBox
            ? [{ action: 'mark_hanging', title: 'Ya colgué' }]
            : [
                { action: 'mark_hanging', title: 'Ya colgué' },
                { action: 'rinse_15', title: 'Enjuague 15m' },
              ]
          : undefined;

      const pushRes = await dispatchPushToUser(store, pushDispatcher, targetUserId, {
        title: decision.nagging.title,
        body: decision.nagging.body,
        url: `/batch/${batch.id}`,
        tag: `washy-${batch.id}`,
        batchId: batch.id,
        requireInteraction: decision.nagging.severity === 'CRITICAL',
        actions,
      });

      // Solo avanzamos contador/cooldown cuando al menos 1 dispositivo recibió el push
      // (evita "quemar" el único aviso de SOFT o de una tanda si el envío falló o no había suscripciones).
      if (pushRes.sent > 0) {
        await store.updateBatch({
          batchId: batch.id,
          status: batch.status,
          metadata: {
            ...metadata,
            naggingNotificationsSent: prevSent + 1,
            lastReconciliationAlertAt: nowMs,
          },
        });
      } else if (pushDispatcher.isConfigured()) {
        console.warn(
          `[washy-api:push] No se entregó alerta (${decision.action}) para tanda ${batch.id} (user=${targetUserId}, failed=${pushRes.failed}, pruned=${pushRes.pruned}). Se reintentará.`
        );
      }

      await store.insertNotificationLog({
        batchId: batch.id,
        type: notifType,
        scheduledFor: new Date(nowMs),
        deliveredAt: pushRes.sent > 0 ? new Date(nowMs) : null,
        status: pushRes.sent > 0 ? 'DELIVERED' : pushRes.failed > 0 ? 'ERROR' : 'PENDING',
      });

      notifications.push({
        batchId: batch.id,
        action: decision.action,
        title: decision.nagging.title,
        body: decision.nagging.body,
        severity: decision.nagging.severity,
      });
      continue;
    }

    if (decision.action === 'NOTIFY_DRYING_READY') {
      const pushRes = await dispatchPushToUser(store, pushDispatcher, targetUserId, {
        title: decision.title,
        body: decision.body,
        url: `/batch/${batch.id}`,
        tag: `washy-dry-${batch.id}`,
      });

      if (pushRes.sent > 0) {
        await store.updateBatch({
          batchId: batch.id,
          status: batch.status,
          metadata: { ...metadata, dryingAlertSentAt: nowMs },
        });
      } else if (pushDispatcher.isConfigured()) {
        console.warn(
          `[washy-api:push] No se entregó alerta DRYING para tanda ${batch.id} (user=${targetUserId}). Se reintentará.`
        );
      }

      await store.insertNotificationLog({
        batchId: batch.id,
        type: 'REMINDER',
        scheduledFor: new Date(nowMs),
        deliveredAt: pushRes.sent > 0 ? new Date(nowMs) : null,
        status: pushRes.sent > 0 ? 'DELIVERED' : pushRes.failed > 0 ? 'ERROR' : 'PENDING',
      });

      notifications.push({
        batchId: batch.id,
        action: decision.action,
        title: decision.title,
        body: decision.body,
        severity: 'INFO',
      });
      continue;
    }

    if (decision.action === 'NOTIFY_DRY_BOX_READY') {
      const pushRes = await dispatchPushToUser(store, pushDispatcher, targetUserId, {
        title: decision.title,
        body: decision.body,
        url: `/batch/${batch.id}`,
        tag: `washy-drybox-${batch.id}`,
      });

      if (pushRes.sent > 0) {
        await store.updateBatch({
          batchId: batch.id,
          status: batch.status,
          metadata: { ...metadata, dryBoxAlertSentAt: nowMs },
        });
      } else if (pushDispatcher.isConfigured()) {
        console.warn(
          `[washy-api:push] No se entregó alerta DRY_BOX para tanda ${batch.id} (user=${targetUserId}). Se reintentará.`
        );
      }

      await store.insertNotificationLog({
        batchId: batch.id,
        type: 'REMINDER',
        scheduledFor: new Date(nowMs),
        deliveredAt: pushRes.sent > 0 ? new Date(nowMs) : null,
        status: pushRes.sent > 0 ? 'DELIVERED' : pushRes.failed > 0 ? 'ERROR' : 'PENDING',
      });

      notifications.push({
        batchId: batch.id,
        action: decision.action,
        title: decision.title,
        body: decision.body,
        severity: 'INFO',
      });
      continue;
    }

    if (decision.action === 'NOTIFY_SCHEDULED_REMINDER') {
      const pushRes = await dispatchPushToUser(store, pushDispatcher, targetUserId, {
        title: decision.title,
        body: decision.body,
        url: `/batch/${batch.id}`,
        tag: `washy-sched-${batch.id}`,
      });

      if (pushRes.sent > 0) {
        await store.updateBatch({
          batchId: batch.id,
          status: batch.status,
          metadata: { ...metadata, scheduledReminderSentAt: nowMs },
        });
      } else if (pushDispatcher.isConfigured()) {
        console.warn(
          `[washy-api:push] No se entregó recordatorio agendado para tanda ${batch.id} (user=${targetUserId}). Se reintentará.`
        );
      }

      await store.insertNotificationLog({
        batchId: batch.id,
        type: 'REMINDER',
        scheduledFor: new Date(decision.scheduledAtMs),
        deliveredAt: pushRes.sent > 0 ? new Date(nowMs) : null,
        status: pushRes.sent > 0 ? 'DELIVERED' : pushRes.failed > 0 ? 'ERROR' : 'PENDING',
      });

      notifications.push({
        batchId: batch.id,
        action: decision.action,
        title: decision.title,
        body: decision.body,
        severity: 'INFO',
      });
    }
  }

  return {
    reconciledCount: candidateBatches.length,
    notifications,
  };
}

function hasCalendarScope(scope: string | null | undefined): boolean {
  if (!scope) return false;
  return scope.split(/\s+/).some((s) => s === GOOGLE_CALENDAR_SCOPE);
}

async function syncBatchWithCalendar(input: {
  store: WashyStore;
  calendarClient: CalendarSyncClient;
  authConfig: AuthConfig;
  userId: string;
  batch: BatchRow;
}): Promise<{ synced: boolean; action: 'UPSERTED' | 'DELETED' | 'SKIPPED'; error?: string; updatedBatch?: BatchRow }> {
  const { store, calendarClient, authConfig, userId, batch } = input;
  const conn = await store.getGoogleCalendarConnection(userId);
  if (!conn || !conn.enabled || !hasCalendarScope(conn.scope)) {
    return { synced: false, action: 'SKIPPED' };
  }

  const meta =
    batch.metadata && typeof batch.metadata === 'object'
      ? ({ ...(batch.metadata as Record<string, unknown>) })
      : {};
  const scheduledAtIso =
    typeof meta.calendarScheduledAt === 'string' && meta.calendarScheduledAt.trim().length > 0
      ? meta.calendarScheduledAt.trim()
      : null;
  const existingEventId =
    typeof meta.googleEventId === 'string' && meta.googleEventId.trim().length > 0
      ? meta.googleEventId.trim()
      : null;

  try {
    if (batch.status === 'BACKLOG' && scheduledAtIso) {
      const settings = await store.getEffectiveSettings(userId);
      const res = await calendarClient.upsertBatchEvent(conn, {
        batchId: batch.id,
        batchNumber: typeof meta.batchNumber === 'string' ? meta.batchNumber : null,
        label: typeof meta.label === 'string' ? meta.label : null,
        eventTag: conn.eventTag,
        scheduledAtIso,
        durationMins: Math.max(30, settings.defaultWasherMins ?? 60),
        existingEventId,
        appOrigin: authConfig.appOrigin,
      });

      const nextMeta: Record<string, unknown> = { ...meta, googleEventId: res.eventId };
      const updatedBatch = await store.updateBatch({
        batchId: batch.id,
        status: batch.status,
        metadata: nextMeta,
      });
      await store.updateGoogleCalendarSyncState({
        userId,
        accessToken: res.updatedToken?.accessToken,
        expiresAt: res.updatedToken?.expiresAt,
        lastSyncedAt: new Date(),
        lastError: null,
      });
      return { synced: true, action: 'UPSERTED', updatedBatch };
    }

    if (existingEventId && (batch.status === 'DONE' || !scheduledAtIso)) {
      const res = await calendarClient.deleteBatchEvent(conn, existingEventId);
      const nextMeta: Record<string, unknown> = { ...meta };
      delete nextMeta.googleEventId;
      const updatedBatch = await store.updateBatch({
        batchId: batch.id,
        status: batch.status,
        metadata: nextMeta,
      });
      await store.updateGoogleCalendarSyncState({
        userId,
        accessToken: res.updatedToken?.accessToken,
        expiresAt: res.updatedToken?.expiresAt,
        lastSyncedAt: new Date(),
        lastError: null,
      });
      return { synced: true, action: 'DELETED', updatedBatch };
    }

    return { synced: false, action: 'SKIPPED' };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'No pudimos sincronizar la tanda con Google Calendar.';
    await store.updateGoogleCalendarSyncState({
      userId,
      lastError: message,
    });
    return { synced: false, action: 'SKIPPED', error: message };
  }
}

export function createWashyRequestHandler(deps: WashyHandlerDeps) {
  const { authConfig, store, staticDir } = deps;
  const pushDispatcher = deps.pushDispatcher ?? createNoopPushDispatcher();
  const calendarClient =
    deps.calendarClient ??
    (authConfig.googleConfigured
      ? createGoogleCalendarClient(authConfig)
      : createNoopCalendarClient());
  const fallbackPort = deps.port ?? 8081;
  const useSecureCookie = authConfig.isProduction || authConfig.appOrigin.startsWith('https://');
  const resolvedStaticDir = path.resolve(staticDir);
  const rootWithSep = resolvedStaticDir.endsWith(path.sep)
    ? resolvedStaticDir
    : `${resolvedStaticDir}${path.sep}`;

  function setSecurityHeaders(res: http.ServerResponse, req: http.IncomingMessage): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');

    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.length > 0) {
      const isAllowedOrigin =
        origin === authConfig.appOrigin ||
        (!authConfig.isProduction && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
      if (isAllowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Vary', 'Origin');
      }
    }
  }

  function resolveRequestUser(req: http.IncomingMessage): RequestUser | null {
    if (!authConfig.authRequired) {
      return {
        id: DEFAULT_LOCAL_USER_ID,
        email: null,
        name: 'Usuario Local',
      };
    }
    const cookies = parseCookies(req.headers.cookie);
    const session = verifyPayload<SessionPayload>(
      cookies[SESSION_COOKIE_NAME],
      authConfig.sessionSecret
    );
    if (!session) return null;
    return {
      id: session.userId,
      email: session.email,
      name: session.name,
    };
  }

  function serveStaticFile(reqPath: string, res: http.ServerResponse): void {
    const decodedPath = (() => {
      try {
        return decodeURIComponent(reqPath);
      } catch {
        return reqPath;
      }
    })();

    const safeRelative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const resolved = path.resolve(resolvedStaticDir, safeRelative);

    if (resolved !== resolvedStaticDir && !resolved.startsWith(rootWithSep)) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    let filePath = resolved;
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const indexHtml = path.join(resolvedStaticDir, 'index.html');
      if (fs.existsSync(indexHtml) && !path.extname(safeRelative)) {
        filePath = indexHtml;
      } else if (fs.existsSync(indexHtml) && safeRelative.startsWith('batch/')) {
        filePath = indexHtml;
      } else {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Not found');
        return;
      }
    }

    const baseName = path.basename(filePath).toLowerCase();
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      baseName === 'manifest.json'
        ? 'application/manifest+json; charset=utf-8'
        : MIME_TYPES[ext] ?? 'application/octet-stream';
    res.statusCode = 200;
    res.setHeader('Content-Type', mime);
    if (baseName === 'sw.js' || baseName === 'manifest.json' || ext === '.html') {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (ext === '.woff2' || ext === '.woff' || filePath.includes(`${path.sep}_expo${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }

    // Inyecta metadatos PWA (manifest, icono, theme-color, lang="es") en index.html de Expo SPA
    if (baseName === 'index.html') {
      let html = fs.readFileSync(filePath, 'utf8');
      html = html.replace(/<html lang="[^"]*">/i, '<html lang="es">');
      html = html.replace(/<title>[^<]*<\/title>/i, '<title>Washy</title>');
      if (!html.includes('rel="manifest"')) {
        const pwaTags = [
          '    <link rel="manifest" href="/manifest.json" />',
          '    <meta name="theme-color" content="#1F6E68" />',
          '    <link rel="icon" href="/icons/icon-192.png" />',
          '    <link rel="apple-touch-icon" href="/icons/icon-192.png" />',
        ].join('\n');
        html = html.replace('</head>', `${pwaTags}\n  </head>`);
      }
      res.end(html);
      return;
    }

    fs.createReadStream(filePath).pipe(res);
  }

  return async function handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    setSecurityHeaders(res, req);

    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const host = req.headers.host ?? `localhost:${fallbackPort}`;
    const url = new URL(req.url ?? '/', `http://${host}`);
    const pathname = url.pathname;

    // ==========================
    // RUTAS PÚBLICAS DE SALUD / AUTH
    // ==========================
    if (method === 'GET' && pathname === '/api/health') {
      try {
        await store.ping();
        sendJson(res, 200, {
          ok: true,
          db: 'connected',
          authRequired: authConfig.authRequired,
          pushConfigured: pushDispatcher.isConfigured(),
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error('[washy-api:health]', err instanceof Error ? err.message : err);
        sendJson(res, 503, {
          ok: false,
          db: 'disconnected',
          authRequired: authConfig.authRequired,
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const user = resolveRequestUser(req);
      sendJson(res, 200, {
        authRequired: authConfig.authRequired,
        authenticated: Boolean(user),
        user,
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/google') {
      if (!authConfig.googleConfigured) {
        sendJson(res, 503, {
          error: 'GOOGLE_OAUTH_NOT_CONFIGURED',
          message: 'Google OAuth no está configurado en este entorno.',
        });
        return;
      }

      const state = crypto.randomBytes(24).toString('base64url');
      const { codeVerifier, codeChallenge } = createPkcePair();
      const stateToken = signPayload(
        {
          state,
          codeVerifier,
          exp: Date.now() + OAUTH_STATE_MAX_AGE_SECS * 1000,
        } satisfies OAuthStatePayload,
        authConfig.sessionSecret
      );

      const stateCookie = buildSetCookie(OAUTH_STATE_COOKIE_NAME, stateToken, {
        maxAge: OAUTH_STATE_MAX_AGE_SECS,
        secure: useSecureCookie,
      });
      redirect(res, buildGoogleAuthUrl(authConfig, state, codeChallenge), [stateCookie]);
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/google/callback') {
      const clearStateCookie = buildSetCookie(OAUTH_STATE_COOKIE_NAME, '', {
        maxAge: 0,
        secure: useSecureCookie,
      });

      if (!authConfig.googleConfigured) {
        redirect(res, '/?authError=not_configured', [clearStateCookie]);
        return;
      }

      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const cookies = parseCookies(req.headers.cookie);
      const savedState = verifyPayload<OAuthStatePayload>(
        cookies[OAUTH_STATE_COOKIE_NAME],
        authConfig.sessionSecret
      );

      if (!code || !state || !savedState || savedState.state !== state) {
        redirect(res, '/?authError=invalid_state', [clearStateCookie]);
        return;
      }

      if (savedState.purpose === 'calendar') {
        const sessionUser = resolveRequestUser(req);
        try {
          const info = await exchangeGoogleCode(authConfig, code, savedState.codeVerifier);
          if (!info.email_verified || !isEmailAllowed(info.email, authConfig.allowedEmails)) {
            redirect(res, '/settings?calendar=unauthorized', [clearStateCookie]);
            return;
          }
          const normalizedEmail = info.email.trim().toLowerCase();
          const targetUserId =
            sessionUser?.id ??
            savedState.userId ??
            (await store.upsertGoogleUser({
              sub: info.sub,
              email: normalizedEmail,
              name: info.name,
            })).userId;

          const expiresAt = info.tokens?.expiresIn
            ? new Date(Date.now() + info.tokens.expiresIn * 1000)
            : null;
          const grantedScope = info.tokens?.scope ?? '';
          if (!hasCalendarScope(grantedScope)) {
            redirect(res, '/settings?calendar=missing_scope', [clearStateCookie]);
            return;
          }

          await store.upsertGoogleCalendarConnection({
            userId: targetUserId,
            userName: info.name,
            userEmail: normalizedEmail,
            refreshToken: info.tokens?.refreshToken,
            accessToken: info.tokens?.accessToken ?? null,
            expiresAt,
            scope: grantedScope,
            enabled: true,
          });
          redirect(res, '/settings?calendar=connected', [clearStateCookie]);
        } catch (err) {
          console.error('[washy-api:calendar-oauth]', err instanceof Error ? err.message : err);
          redirect(res, '/settings?calendar=error', [clearStateCookie]);
        }
        return;
      }

      try {
        const info = await exchangeGoogleCode(authConfig, code, savedState.codeVerifier);
        if (!info.email_verified || !isEmailAllowed(info.email, authConfig.allowedEmails)) {
          redirect(res, '/?authError=unauthorized', [clearStateCookie]);
          return;
        }

        const normalizedEmail = info.email.trim().toLowerCase();
        const { userId } = await store.upsertGoogleUser({
          sub: info.sub,
          email: normalizedEmail,
          name: info.name,
        });

        const sessionToken = signPayload(
          {
            userId,
            email: normalizedEmail,
            name: info.name,
            exp: Date.now() + SESSION_MAX_AGE_SECS * 1000,
          } satisfies SessionPayload,
          authConfig.sessionSecret
        );

        const sessionCookie = buildSetCookie(SESSION_COOKIE_NAME, sessionToken, {
          maxAge: SESSION_MAX_AGE_SECS,
          secure: useSecureCookie,
        });

        redirect(res, '/', [clearStateCookie, sessionCookie]);
      } catch (err) {
        console.error('[washy-api:oauth-callback]', err instanceof Error ? err.message : err);
        redirect(res, '/?authError=oauth_failed', [clearStateCookie]);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const clearSessionCookie = buildSetCookie(SESSION_COOKIE_NAME, '', {
        maxAge: 0,
        secure: useSecureCookie,
      });
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie });
      return;
    }

    // ==========================
    // SUNNY MCP (/api/mcp) — Fail-closed con SUNNY_MCP_API_KEY
    // ==========================
    if (pathname === '/api/mcp') {
      if (method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Allow', 'POST, OPTIONS');
        sendJson(res, 405, {
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Method not allowed. Use stateless POST /api/mcp.' },
          id: null,
        });
        return;
      }

      const authCheck = verifySunnyMcpApiKey(req, process.env);
      if (!authCheck.ok) {
        sendJson(res, authCheck.status, { ok: false, error: authCheck.error });
        return;
      }

      let parsedBody: unknown;
      try {
        parsedBody = await readJsonBody(req);
      } catch {
        sendJson(res, 400, {
          jsonrpc: '2.0',
          error: { code: -32700, message: 'Parse error' },
          id: null,
        });
        return;
      }

      const mcpUserId =
        (await store.listBatches())[0]?.ownerId || DEFAULT_LOCAL_USER_ID;
      const mcpServer = createWashyMcpServer({
        store,
        calendarClient,
        defaultUserId: mcpUserId,
        syncBatchToCalendar: async (uid, batch) => {
          const resSync = await syncBatchWithCalendar({
            store,
            calendarClient,
            authConfig,
            userId: uid,
            batch,
          });
          return resSync.updatedBatch ?? batch;
        },
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      try {
        await mcpServer.connect(transport);
        await transport.handleRequest(req, res, parsedBody);
      } catch (err) {
        console.error('[washy-api:mcp]', err instanceof Error ? err.message : err);
        if (!res.headersSent) {
          sendJson(res, 500, {
            jsonrpc: '2.0',
            error: { code: -32603, message: 'Error interno del servidor MCP.' },
            id: null,
          });
        }
      } finally {
        await mcpServer.close().catch(() => {});
      }
      return;
    }

    // ==========================
    // RUTAS PROTEGIDAS /api/*
    // ==========================
    if (pathname.startsWith('/api/')) {
      const user = resolveRequestUser(req);
      if (!user) {
        sendJson(res, 401, { error: 'UNAUTHENTICATED' });
        return;
      }

      // ---- Web Push (VAPID) ----
      if (method === 'GET' && pathname === '/api/push/public-key') {
        const subs = await store.listPushSubscriptions(user.id);
        sendJson(res, 200, {
          configured: pushDispatcher.isConfigured(),
          publicKey: pushDispatcher.getPublicKey(),
          subscribedCount: subs.length,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/push/subscribe') {
        let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
        try {
          body = await readJsonBody(req);
        } catch {
          sendJson(res, 400, { error: 'INVALID_JSON' });
          return;
        }
        const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
        const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : '';
        const auth = typeof body.keys?.auth === 'string' ? body.keys.auth.trim() : '';

        if (!endpoint.startsWith('https://') || !p256dh || !auth) {
          sendJson(res, 400, { error: 'INVALID_SUBSCRIPTION' });
          return;
        }

        await store.upsertPushSubscription({
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          endpoint,
          p256dh,
          auth,
          userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
        });
        const subs = await store.listPushSubscriptions(user.id);
        sendJson(res, 200, { ok: true, subscribedCount: subs.length });
        return;
      }

      if (method === 'DELETE' && pathname === '/api/push/subscribe') {
        let endpoint = url.searchParams.get('endpoint')?.trim() ?? '';
        if (!endpoint) {
          try {
            const body = await readJsonBody<{ endpoint?: string }>(req);
            endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
          } catch {
            // ignore empty body
          }
        }
        if (!endpoint) {
          sendJson(res, 400, { error: 'MISSING_ENDPOINT' });
          return;
        }
        await store.deletePushSubscription(endpoint, user.id);
        const subs = await store.listPushSubscriptions(user.id);
        sendJson(res, 200, { ok: true, subscribedCount: subs.length });
        return;
      }

      if (method === 'POST' && pathname === '/api/push/test') {
        if (!pushDispatcher.isConfigured()) {
          sendJson(res, 503, { error: 'PUSH_NOT_CONFIGURED' });
          return;
        }
        const subs = await store.listPushSubscriptions(user.id);
        const activeSubs = subs.filter((s) => s.enabled !== false);
        if (activeSubs.length === 0) {
          sendJson(res, 400, { error: 'NO_SUBSCRIPTIONS' });
          return;
        }
        const result = await dispatchPushToUser(store, pushDispatcher, user.id, {
          title: 'Washy · Aviso de prueba',
          body: 'Las notificaciones en tus dispositivos activos están funcionando correctamente.',
          url: '/settings',
          tag: 'washy-test',
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathname === '/api/push/devices') {
        const subs = await store.listPushSubscriptions(user.id);
        sendJson(res, 200, {
          configured: pushDispatcher.isConfigured(),
          devices: subs.map((s) => serializePushDevice(s)),
        });
        return;
      }

      const deviceTestMatch = pathname.match(/^\/api\/push\/devices\/([^/]+)\/test$/);
      if (method === 'POST' && deviceTestMatch && deviceTestMatch[1]) {
        if (!pushDispatcher.isConfigured()) {
          sendJson(res, 503, { error: 'PUSH_NOT_CONFIGURED' });
          return;
        }
        const deviceId = decodeURIComponent(deviceTestMatch[1]);
        const sub = await store.getPushSubscriptionById(deviceId, user.id);
        if (!sub) {
          sendJson(res, 404, { error: 'NOT_FOUND' });
          return;
        }
        const summary = parseDeviceSummary(sub.userAgent);
        const label = sub.deviceLabel || summary.defaultLabel;
        const result = await pushDispatcher.send(sub, {
          title: 'Washy · Prueba de sonido',
          body: `Este aviso llegó correctamente a ${label}.`,
          url: '/settings',
          tag: `washy-test-${sub.id}`,
        });
        if (result.ok) {
          await store.touchPushSubscription(sub.endpoint);
          sendJson(res, 200, { ok: true, sent: 1, failed: 0, pruned: 0 });
        } else if (result.gone) {
          await store.deletePushSubscription(sub.endpoint, user.id);
          sendJson(res, 200, { ok: false, sent: 0, failed: 0, pruned: 1 });
        } else {
          sendJson(res, 200, { ok: false, sent: 0, failed: 1, pruned: 0 });
        }
        return;
      }

      const deviceMatch = pathname.match(/^\/api\/push\/devices\/([^/]+)$/);
      if (deviceMatch && deviceMatch[1]) {
        const deviceId = decodeURIComponent(deviceMatch[1]);

        if (method === 'PATCH') {
          let body: { deviceLabel?: string | null; enabled?: boolean };
          try {
            body = await readJsonBody(req);
          } catch {
            sendJson(res, 400, { error: 'INVALID_JSON' });
            return;
          }

          let nextLabel: string | null | undefined = undefined;
          if (body.deviceLabel === null) {
            nextLabel = null;
          } else if (typeof body.deviceLabel === 'string') {
            const trimmed = body.deviceLabel.trim().slice(0, 60);
            nextLabel = trimmed.length > 0 ? trimmed : null;
          }

          const nextEnabled =
            typeof body.enabled === 'boolean' ? body.enabled : undefined;

          const updated = await store.updatePushSubscription({
            id: deviceId,
            userId: user.id,
            deviceLabel: nextLabel,
            enabled: nextEnabled,
          });
          if (!updated) {
            sendJson(res, 404, { error: 'NOT_FOUND' });
            return;
          }
          sendJson(res, 200, { device: serializePushDevice(updated) });
          return;
        }

        if (method === 'DELETE') {
          const deleted = await store.deletePushSubscriptionById(deviceId, user.id);
          if (!deleted) {
            sendJson(res, 404, { error: 'NOT_FOUND' });
            return;
          }
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // ---- Google Calendar MVP ----
      if (method === 'GET' && pathname === '/api/calendar/connect') {
        if (!authConfig.googleConfigured) {
          sendJson(res, 503, { error: 'GOOGLE_OAUTH_NOT_CONFIGURED' });
          return;
        }
        const state = crypto.randomBytes(24).toString('base64url');
        const { codeVerifier, codeChallenge } = createPkcePair();
        const stateToken = signPayload(
          {
            state,
            codeVerifier,
            purpose: 'calendar',
            userId: user.id,
            exp: Date.now() + OAUTH_STATE_MAX_AGE_SECS * 1000,
          } satisfies OAuthStatePayload,
          authConfig.sessionSecret
        );
        const stateCookie = buildSetCookie(OAUTH_STATE_COOKIE_NAME, stateToken, {
          maxAge: OAUTH_STATE_MAX_AGE_SECS,
          secure: useSecureCookie,
        });
        redirect(
          res,
          buildGoogleAuthUrl(authConfig, state, codeChallenge, {
            extraScopes: [GOOGLE_CALENDAR_SCOPE],
            accessTypeOffline: true,
            forceConsent: true,
          }),
          [stateCookie]
        );
        return;
      }

      if (method === 'GET' && pathname === '/api/calendar/status') {
        const [conn, batches] = await Promise.all([
          store.getGoogleCalendarConnection(user.id),
          store.listBatches(),
        ]);
        const upcomingSyncedCount = batches.filter((b) => {
          const meta = (b.metadata ?? {}) as Record<string, unknown>;
          return (
            b.status === 'BACKLOG' &&
            typeof meta.calendarScheduledAt === 'string' &&
            typeof meta.googleEventId === 'string'
          );
        }).length;
        sendJson(res, 200, {
          oauthConfigured: authConfig.googleConfigured,
          connected: Boolean(conn),
          enabled: conn ? conn.enabled : false,
          hasCalendarScope: hasCalendarScope(conn?.scope),
          calendarId: conn?.calendarId || 'primary',
          eventTag: conn?.eventTag ?? null,
          lastSyncedAt: conn?.lastSyncedAt ? conn.lastSyncedAt.toISOString() : null,
          lastError: conn?.lastError ?? null,
          upcomingSyncedCount,
        });
        return;
      }

      if (method === 'PATCH' && pathname === '/api/calendar/status') {
        let body: { enabled?: boolean; eventTag?: string | null; calendarId?: string };
        try {
          body = await readJsonBody(req);
        } catch {
          sendJson(res, 400, { error: 'INVALID_JSON' });
          return;
        }
        const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : undefined;
        const nextEventTag =
          body.eventTag === null
            ? null
            : typeof body.eventTag === 'string'
              ? normalizeEventTag(body.eventTag)
              : undefined;
        const nextCalendarId =
          typeof body.calendarId === 'string' && body.calendarId.trim().length > 0
            ? body.calendarId.trim().slice(0, 128)
            : undefined;

        if (nextEnabled === undefined && nextEventTag === undefined && nextCalendarId === undefined) {
          sendJson(res, 400, { error: 'INVALID_INPUT' });
          return;
        }
        const updated = await store.updateGoogleCalendarSyncState({
          userId: user.id,
          enabled: nextEnabled,
          eventTag: nextEventTag,
          calendarId: nextCalendarId,
          lastError: nextEnabled === true ? null : undefined,
        });
        if (!updated) {
          sendJson(res, 404, { error: 'NOT_CONNECTED' });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          enabled: updated.enabled,
          calendarId: updated.calendarId,
          eventTag: updated.eventTag,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/calendar/sync') {
        const conn = await store.getGoogleCalendarConnection(user.id);
        if (!conn) {
          sendJson(res, 400, { error: 'NOT_CONNECTED' });
          return;
        }
        if (!conn.enabled) {
          sendJson(res, 400, { error: 'CALENDAR_PAUSED' });
          return;
        }
        if (!hasCalendarScope(conn.scope)) {
          sendJson(res, 400, { error: 'MISSING_CALENDAR_SCOPE' });
          return;
        }
        const batches = await store.listBatches();
        let syncedCount = 0;
        let failedCount = 0;
        let lastError: string | null = null;
        for (const batch of batches) {
          const meta = (batch.metadata ?? {}) as Record<string, unknown>;
          const shouldSync =
            (batch.status === 'BACKLOG' && typeof meta.calendarScheduledAt === 'string') ||
            (typeof meta.googleEventId === 'string' &&
              (batch.status === 'DONE' || typeof meta.calendarScheduledAt !== 'string'));
          if (!shouldSync) continue;
          const resSync = await syncBatchWithCalendar({
            store,
            calendarClient,
            authConfig,
            userId: user.id,
            batch,
          });
          if (resSync.synced) syncedCount += 1;
          else if (resSync.error) {
            failedCount += 1;
            lastError = resSync.error;
          }
        }
        if (syncedCount === 0 && failedCount === 0) {
          await store.updateGoogleCalendarSyncState({
            userId: user.id,
            lastSyncedAt: new Date(),
            lastError: null,
          });
        }
        sendJson(res, 200, { ok: failedCount === 0, syncedCount, failedCount, lastError });
        return;
      }

      if (method === 'GET' && pathname === '/api/calendar/busy') {
        const conn = await store.getGoogleCalendarConnection(user.id);
        if (!conn || !conn.enabled || !hasCalendarScope(conn.scope)) {
          sendJson(res, 200, { ok: false, busy: [], reason: 'NOT_CONNECTED' });
          return;
        }
        if (!calendarClient.listBusyIntervals) {
          sendJson(res, 200, { ok: false, busy: [], reason: 'NOT_SUPPORTED' });
          return;
        }
        const hoursParam = Number.parseInt(url.searchParams.get('hours') ?? '12', 10);
        const hours = Number.isFinite(hoursParam) ? Math.min(48, Math.max(1, hoursParam)) : 12;
        const timeMin = new Date();
        const timeMax = new Date(timeMin.getTime() + hours * 60 * 60 * 1000);
        try {
          const result = await calendarClient.listBusyIntervals(
            conn,
            timeMin.toISOString(),
            timeMax.toISOString()
          );
          if (result.updatedToken) {
            await store.updateGoogleCalendarSyncState({
              userId: user.id,
              accessToken: result.updatedToken.accessToken,
              expiresAt: result.updatedToken.expiresAt,
            });
          }
          sendJson(res, 200, {
            ok: true,
            busy: result.busy,
            timeMin: timeMin.toISOString(),
            timeMax: timeMax.toISOString(),
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'No pudimos consultar disponibilidad.';
          sendJson(res, 200, { ok: false, busy: [], reason: message });
        }
        return;
      }

      if (method === 'DELETE' && pathname === '/api/calendar/connection') {
        await store.deleteGoogleCalendarConnection(user.id);
        sendJson(res, 200, { ok: true });
        return;
      }

      // ---- Dominio principal ----
      if (method === 'GET' && pathname === '/api/bootstrap') {
        const data = await store.getBootstrapData(user.id);
        sendJson(res, 200, data);
        return;
      }

      if (method === 'POST' && pathname === '/api/batches') {
        let body: {
          status?: string;
          priorityScore?: number;
          metadata?: Record<string, unknown>;
          categoryId?: string;
          enforceWipGuard?: boolean;
        };
        try {
          body = await readJsonBody(req);
        } catch {
          sendJson(res, 400, { error: 'INVALID_JSON' });
          return;
        }

        const nextStatus =
          body.status && VALID_BATCH_STATUSES.has(body.status) ? body.status : 'BACKLOG';
        const priorityScore =
          typeof body.priorityScore === 'number' && Number.isFinite(body.priorityScore)
            ? Math.round(body.priorityScore)
            : 0;

        const allBatches = await store.listBatches();
        if (body.enforceWipGuard === true) {
          const activeCount = countActiveWip(allBatches);
          const washerBusy = isWasherOccupied(
            allBatches.map((b) => ({
              status: b.status,
              metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
            }))
          );
          if (activeCount >= 2 || washerBusy) {
            sendJson(res, 409, {
              error: 'WIP_LIMIT_REACHED',
              washerBusy,
              activeCount,
            });
            return;
          }
        }

        const incomingMeta =
          body.metadata && typeof body.metadata === 'object' ? { ...body.metadata } : {};
        if (
          typeof incomingMeta.batchNumber !== 'string' ||
          typeof incomingMeta.batchSeq !== 'number'
        ) {
          const { batchSeq, batchNumber } = getNextBatchNumber(
            allBatches.map((b) => ({
              metadata: (b.metadata ?? null) as { batchSeq?: number; batchNumber?: string } | null,
            }))
          );
          incomingMeta.batchSeq = batchSeq;
          incomingMeta.batchNumber = batchNumber;
        }

        const newId = crypto.randomUUID();
        const inserted = await store.insertBatch({
          id: newId,
          status: nextStatus as BatchRow['status'],
          priorityScore,
          ownerId: user.id,
          metadata: incomingMeta,
          categoryId: typeof body.categoryId === 'string' ? body.categoryId : undefined,
        });

        await store.insertBatchEvent({
          batchId: newId,
          eventType: 'STATE_CHANGE',
          toStatus: nextStatus as BatchRow['status'],
          actorId: user.id,
        });

        const calSync = await syncBatchWithCalendar({
          store,
          calendarClient,
          authConfig,
          userId: user.id,
          batch: inserted,
        });
        sendJson(res, 201, { batch: calSync.updatedBatch ?? inserted });
        return;
      }

      const batchMatch = pathname.match(/^\/api\/batches\/([^/]+)$/);
      if (batchMatch && batchMatch[1]) {
        const batchId = decodeURIComponent(batchMatch[1]);

        if (method === 'GET') {
          const [batch, bootstrap] = await Promise.all([
            store.getBatchById(batchId),
            store.getBootstrapData(user.id),
          ]);
          if (!batch) {
            sendJson(res, 404, { error: 'NOT_FOUND' });
            return;
          }
          sendJson(res, 200, {
            batch,
            allBatches: bootstrap.batches,
            categories: bootstrap.categories,
            washRules: bootstrap.washRules,
            settings: bootstrap.settings,
          });
          return;
        }

        if (method === 'PATCH') {
          let body: {
            status?: string;
            metadata?: Record<string, unknown>;
            unsetMetadataKeys?: string[];
            categoryId?: string;
            eventType?: string;
            recordEvent?: boolean;
          };
          try {
            body = await readJsonBody(req);
          } catch {
            sendJson(res, 400, { error: 'INVALID_JSON' });
            return;
          }

          const current = await store.getBatchById(batchId);
          if (!current) {
            sendJson(res, 404, { error: 'NOT_FOUND' });
            return;
          }
          const currentMeta =
            current.metadata && typeof current.metadata === 'object'
              ? { ...(current.metadata as Record<string, unknown>) }
              : {};

          if (body.metadata && typeof body.metadata === 'object') {
            for (const [k, v] of Object.entries(body.metadata)) {
              if (v === undefined) {
                delete currentMeta[k];
              } else {
                currentMeta[k] = v;
              }
            }
          }
          if (Array.isArray(body.unsetMetadataKeys)) {
            for (const key of body.unsetMetadataKeys) {
              if (typeof key === 'string') {
                delete currentMeta[key];
              }
            }
          }

          const previousStatus = current.status;
          const nextStatus =
            body.status && VALID_BATCH_STATUSES.has(body.status) ? body.status : previousStatus;
          const statusChanged = nextStatus !== previousStatus;

          const updated = await store.updateBatch({
            batchId,
            status: nextStatus as BatchRow['status'],
            metadata: currentMeta,
            categoryId: typeof body.categoryId === 'string' ? body.categoryId : undefined,
          });

          if (statusChanged || body.recordEvent === true) {
            const eventType =
              body.eventType && VALID_EVENT_TYPES.has(body.eventType)
                ? body.eventType
                : 'STATE_CHANGE';
            await store.insertBatchEvent({
              batchId,
              eventType: eventType as 'STATE_CHANGE' | 'HANDOFF' | 'WEATHER_DELAY' | 'ABORT' | 'SYSTEM_AUTO_DONE',
              fromStatus: previousStatus,
              toStatus: nextStatus as BatchRow['status'],
              actorId: user.id,
              metadata: body.metadata ?? null,
            });
          }

          const calSync = await syncBatchWithCalendar({
            store,
            calendarClient,
            authConfig,
            userId: user.id,
            batch: updated,
          });
          sendJson(res, 200, { batch: calSync.updatedBatch ?? updated });
          return;
        }
      }

      if (method === 'POST' && pathname === '/api/reconcile') {
        const result = await runReconciliationPass({
          store,
          pushDispatcher,
          calendarClient,
          authConfig,
          fallbackUserId: user.id,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathname === '/api/settings') {
        const settings = await store.getEffectiveSettings(user.id);
        sendJson(res, 200, { settings });
        return;
      }

      if (method === 'PUT' && pathname === '/api/settings') {
        let body: {
          naggingProfile?: string;
          autoDoneDaysThreshold?: number;
          defaultWasherMins?: number;
        };
        try {
          body = await readJsonBody(req);
        } catch {
          sendJson(res, 400, { error: 'INVALID_JSON' });
          return;
        }

        const naggingProfile =
          body.naggingProfile && VALID_NAGGING_PROFILES.has(body.naggingProfile)
            ? (body.naggingProfile as NaggingProfile)
            : null;
        const autoDoneDaysThreshold =
          typeof body.autoDoneDaysThreshold === 'number' &&
          Number.isInteger(body.autoDoneDaysThreshold) &&
          body.autoDoneDaysThreshold >= 1 &&
          body.autoDoneDaysThreshold <= 30
            ? body.autoDoneDaysThreshold
            : null;
        const defaultWasherMins =
          typeof body.defaultWasherMins === 'number' &&
          Number.isInteger(body.defaultWasherMins) &&
          body.defaultWasherMins >= 10 &&
          body.defaultWasherMins <= 240
            ? body.defaultWasherMins
            : null;

        if (!naggingProfile || autoDoneDaysThreshold === null || defaultWasherMins === null) {
          sendJson(res, 400, { error: 'INVALID_SETTINGS' });
          return;
        }

        const saved = await store.saveSettings({
          userId: user.id,
          name: user.name,
          email: user.email,
          naggingProfile,
          autoDoneDaysThreshold,
          defaultWasherMins,
        });
        sendJson(res, 200, { settings: saved });
        return;
      }

      sendJson(res, 404, { error: 'API_NOT_FOUND' });
      return;
    }

    // ==========================
    // HOSTING ESTÁTICO PWA
    // ==========================
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405;
      res.end('Method not allowed');
      return;
    }
    serveStaticFile(pathname, res);
  };
}

async function start(): Promise<void> {
  const port = Number.parseInt(process.env.PORT ?? '8081', 10) || 8081;
  const staticDir = path.resolve(
    process.env.WASHY_STATIC_DIR || path.resolve(__dirname, '../../washy-ui/dist')
  );
  const authConfig = loadAuthConfig(process.env);
  validateAuthConfig(authConfig);

  const vapidConfig = loadVapidConfig(process.env);
  const pushDispatcher = createWebPushDispatcher(vapidConfig);
  const calendarClient = authConfig.googleConfigured
    ? createGoogleCalendarClient(authConfig)
    : createNoopCalendarClient();

  const { db, pool } = await import('./db');
  await runMigrations(pool);
  await runSeed(db);

  const store = createPgStore(pool, db);
  const handleRequest = createWashyRequestHandler({
    authConfig,
    store,
    staticDir,
    pushDispatcher,
    calendarClient,
    port,
  });

  // Ticker interno cada 60s (sin Redis ni servicios extra; con guarda anti-solapamiento)
  let reconciling = false;
  const ticker = setInterval(() => {
    if (reconciling) return;
    reconciling = true;
    runReconciliationPass({ store, pushDispatcher, calendarClient, authConfig })
      .catch((err) => {
        console.error('[washy-api:ticker]', err instanceof Error ? err.message : err);
      })
      .finally(() => {
        reconciling = false;
      });
  }, RECONCILE_INTERVAL_MS);
  ticker.unref?.();

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('[washy-api:unhandled]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'INTERNAL_SERVER_ERROR' });
      } else {
        res.end();
      }
    });
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(
      `[washy-api] Escuchando en http://localhost:${port} (authRequired=${authConfig.authRequired}, googleConfigured=${authConfig.googleConfigured}, pushConfigured=${pushDispatcher.isConfigured()})`
    );
  });
}

const isDirectRun =
  typeof process.argv[1] === 'string' && path.basename(process.argv[1]).startsWith('server');

if (isDirectRun) {
  start().catch((err) => {
    console.error('[washy-api:boot-error]', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
