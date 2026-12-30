import crypto from 'node:crypto';
import type http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { getNextBatchNumber, resolveBatchNumber } from 'washy-core/src/rules/batchNumber';
import { findCalendarConflict } from 'washy-core/src/rules/calendarConflict';
import {
  countActiveWip,
  isWasherOccupied,
  type ReconcilableBatchMetadata,
} from 'washy-core/src/rules/reconciliation';
import { checkSemaphore } from 'washy-core/src/rules/semaphore';
import { suggestWashWindows } from 'washy-core/src/rules/washWindows';
import type { CalendarSyncClient } from '../calendar';
import type { BatchRow, WashyStore } from '../store';
import { fetchServerDryingEstimate, type ServerDryingEstimate } from '../weather';

const MIN_API_KEY_LEN = 24;

const BATCH_STATUS_VALUES = [
  'BACKLOG',
  'SOAKING',
  'WASHING',
  'DRYING',
  'READY_TO_FOLD',
  'DONE',
] as const;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const ASK_FIRST_WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const WASHY_MCP_INSTRUCTIONS = `Washy OS — Sunny MCP Server v1.0 (ADHD Laundry Ritual OS).

ENTRYPOINTS:
- Start with get_washy_status to check active slots (Lavadora / Tendedero / Cubeta), WIP (max 2), solar semaphore, and any Google Calendar meeting overlap.
- Use suggest_best_wash_windows during Sunsama Daily Planning ("¿a qué hora hoy o mañana tengo tiempo de lavar?") to get top conflict-free solar windows.
- Use list_waiting_batches to inspect the waiting queue ("En espera") with batchNumber (T-NNN) and scheduled dates.
- Use get_batch_detail to inspect a specific batch by batchId or batchNumber (e.g. "T-001").
- Use list_categories_and_rules for the care dictionary (wash rules, temps, durations).

SAFETY & WRITE RULES (Ask first):
- Always confirm with the user before calling schedule_batch or update_batch_status.
- Respect physical constraints: max WIP = 2 active batches and Lavadora vs. Cubeta mutex (SOAKING in BUCKET does not occupy the washer).
- Never expose or request OAuth tokens, VAPID keys, or internal secrets.`;

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifySunnyMcpApiKey(
  req: http.IncomingMessage,
  env: NodeJS.ProcessEnv = process.env
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const configured = (env.SUNNY_MCP_API_KEY ?? '').trim();
  if (configured.length < MIN_API_KEY_LEN) {
    return {
      ok: false,
      status: 503,
      error: `SUNNY_MCP_API_KEY no está configurada (mínimo ${MIN_API_KEY_LEN} caracteres).`,
    };
  }

  const authHeader = typeof req.headers.authorization === 'string'
    ? req.headers.authorization.trim()
    : '';
  const bearerToken = /^Bearer\s+/i.test(authHeader)
    ? authHeader.replace(/^Bearer\s+/i, '').trim()
    : '';
  const apiKeyHeader = typeof req.headers['x-api-key'] === 'string'
    ? req.headers['x-api-key'].trim()
    : '';
  const provided = bearerToken || apiKeyHeader;

  if (!provided || !constantTimeEqual(provided, configured)) {
    return { ok: false, status: 401, error: 'Clave de API MCP inválida.' };
  }
  return { ok: true };
}

function toToolResult(payload: Record<string, unknown>, isError = false): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

export interface WashyMcpDeps {
  store: WashyStore;
  calendarClient: CalendarSyncClient;
  defaultUserId: string;
  syncBatchToCalendar: (userId: string, batch: BatchRow) => Promise<BatchRow>;
  getWeather?: () => Promise<ServerDryingEstimate>;
}

function serializeBatchSummary(batch: BatchRow, allBatches: BatchRow[]) {
  const meta = (batch.metadata ?? {}) as Record<string, unknown>;
  const batchNumber = resolveBatchNumber(
    { id: batch.id, createdAt: batch.createdAt, metadata: meta as any },
    allBatches.map((b) => ({
      id: b.id,
      createdAt: b.createdAt,
      metadata: (b.metadata ?? null) as any,
    }))
  );
  return {
    id: batch.id,
    batchNumber,
    status: batch.status,
    label: typeof meta.label === 'string' ? meta.label : null,
    categoryName: typeof meta.categoryName === 'string' ? meta.categoryName : null,
    soakingLocation: meta.soakingLocation === 'BUCKET' ? 'BUCKET' : meta.soakingLocation === 'WASHER' ? 'WASHER' : null,
    lastStep: typeof meta.lastStep === 'string' ? meta.lastStep : null,
    calendarScheduledAt: typeof meta.calendarScheduledAt === 'string' ? meta.calendarScheduledAt : null,
    syncedToGoogleCalendar: typeof meta.googleEventId === 'string' && meta.googleEventId.length > 0,
    expectedMachineFinishAt: typeof meta.expectedMachineFinishAt === 'number' ? new Date(meta.expectedMachineFinishAt).toISOString() : null,
    dryingStartedAt: typeof meta.dryingStartedAt === 'number' ? new Date(meta.dryingStartedAt).toISOString() : null,
    createdAt: batch.createdAt instanceof Date ? batch.createdAt.toISOString() : String(batch.createdAt),
  };
}

const WASHY_RITUAL_RULES_MARKDOWN = `# Washy OS — Reglas del Ritual (Grounding para Sunny)

- **Límite físico (WIP = 2):** máximo 2 tandas activas al mismo tiempo.
- **Mutex Lavadora vs. Cubeta:** \`SOAKING\` con \`soakingLocation: "BUCKET"\` NO ocupa la lavadora; \`WASHING\` y \`SOAKING\` en lavadora sí la ocupan.
- **Sin culpa y sin gamificación:** prohibido usar rachas, puntos o lenguaje punitivo. Si una tanda limpia lleva varios días en \`READY_TO_FOLD\`, \`AUTO_DONE_CHAIR_BUFFER\` la cierra automáticamente.
- **Opción segura (ante la duda):** agua fría + ciclo delicado.
- **Rescate anti-humedad (> 3 h):** en vez de repetir alertas, ofrecer **Ya colgué** o **Enjuague 15m**.
- **Sunsama / Google Calendar:** siempre preguntar antes de crear/mover eventos (*Ask first*). Usar la etiqueta \`#\` configurada en Washy (ej. \`#hogar\`).`;

export function createWashyMcpServer(deps: WashyMcpDeps): McpServer {
  const { store, calendarClient, defaultUserId, syncBatchToCalendar } = deps;
  const getWeather = deps.getWeather ?? (() => fetchServerDryingEstimate(process.env));
  const server = new McpServer(
    { name: 'washy', version: '1.2.0' },
    { instructions: WASHY_MCP_INSTRUCTIONS }
  );

  server.registerResource(
    'washy-ritual-rules',
    'washy://rules/ritual',
    {
      title: 'Reglas del Ritual Washy',
      description: 'Principios operativos (WIP=2, mutex lavadora/cubeta, opción segura, sin culpa y protocolo de rescate) para grounding de Sunny.',
      mimeType: 'text/markdown',
    },
    async () => ({
      contents: [
        {
          uri: 'washy://rules/ritual',
          mimeType: 'text/markdown',
          text: WASHY_RITUAL_RULES_MARKDOWN,
        },
      ],
    })
  );

  server.registerTool(
    'get_ritual_triage',
    {
      title: 'Get Ritual Triage',
      description:
        '[Morning / Sunsama Briefing] Combina estado activo, rescate anti-humedad pendiente, sugerencia de intercambio por clima (tanda pesada vs ligera), próxima ventana solar libre en Calendar y planificación en reversa opcional antes de un evento/viaje (targetDeadlineIso).',
      inputSchema: {
        sunsetHour: z.number().min(12).max(22).optional(),
        dryingHours: z.number().min(1).max(10).optional(),
        rainLikely: z.boolean().optional(),
        targetDeadlineIso: z.string().datetime().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      const bootstrap = await store.getBootstrapData(defaultUserId);
      const allBatches = bootstrap.batches;
      const active = allBatches.filter((b) =>
        ['SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD'].includes(b.status)
      );
      const waiting = allBatches.filter((b) => b.status === 'BACKLOG');
      const now = new Date();
      const nowMs = now.getTime();

      const rescueCandidates = active
        .filter((b) => {
          if (b.status !== 'WASHING') return false;
          const m = (b.metadata ?? {}) as Record<string, unknown>;
          return Boolean(
            m.needsHangingAlert ||
              typeof m.machineFinishedAt === 'number' ||
              (typeof m.expectedMachineFinishAt === 'number' && nowMs >= m.expectedMachineFinishAt)
          );
        })
        .map((b) => serializeBatchSummary(b, allBatches));

      const weather = await getWeather();
      const sunsetHour = args.sunsetHour ?? weather.sunsetHour;
      const dryingHours = args.dryingHours ?? weather.dryingHours;
      const rainLikely = args.rainLikely ?? weather.rainLikely;

      const semaphore = checkSemaphore(now, sunsetHour, dryingHours, rainLikely);

      let swapSuggestion: string | null = null;
      if (semaphore.color === 'RED' && waiting.length >= 2) {
        const heavy = waiting.find((b) =>
          /sábana|sabana|toalla|jean|pesad|resistente/i.test(
            JSON.stringify(b.metadata ?? '')
          )
        );
        const light = waiting.find((b) =>
          /deport|gym|sintét|sintet|suave|playera/i.test(
            JSON.stringify(b.metadata ?? '')
          )
        );
        if (heavy && light && heavy.id !== light.id) {
          swapSuggestion = `Clima desfavorable para secado exterior: conviene intercambiar la tanda pesada por la ligera (${serializeBatchSummary(light, allBatches).batchNumber}) y dejar la pesada para el próximo día seco.`;
        }
      }

      const calConn = await store.getGoogleCalendarConnection(defaultUserId);
      let busyIntervals: Array<{ start: string; end: string }> = [];
      let calendarChecked = false;
      if (calConn && calConn.enabled && calendarClient.listBusyIntervals) {
        try {
          const max = new Date(nowMs + 2 * 24 * 60 * 60 * 1000);
          const busyRes = await calendarClient.listBusyIntervals(
            calConn,
            now.toISOString(),
            max.toISOString()
          );
          busyIntervals = busyRes.busy;
          calendarChecked = true;
        } catch {
          calendarChecked = false;
        }
      }

      const windows = suggestWashWindows({
        nowMs,
        daysAhead: 2,
        washerMins: bootstrap.settings.defaultWasherMins ?? 30,
        dryingHours,
        sunsetHour,
        busyIntervals,
        maxResults: 3,
      });

      const deadlineMs = args.targetDeadlineIso ? Date.parse(args.targetDeadlineIso) : NaN;
      const windowsBeforeDeadline = Number.isFinite(deadlineMs)
        ? windows.filter((w) => Date.parse(w.dryFinishIso) <= deadlineMs)
        : windows;

      return toToolResult({
        ok: true,
        rescueNeeded: rescueCandidates.length > 0,
        rescueCandidates,
        weather,
        semaphore,
        swapSuggestion,
        sunsamaTag: calConn?.eventTag ?? null,
        recommendedActiveMinutes: 15,
        calendarChecked,
        bestWindow: windowsBeforeDeadline[0] ?? windows[0] ?? null,
        deadlineMet: Number.isFinite(deadlineMs) ? windowsBeforeDeadline.length > 0 : null,
        waitingCount: waiting.length,
        wipCount: countActiveWip(active),
        maxWip: 2,
      });
    }
  );

  server.registerTool(
    'get_washy_status',
    {
      title: 'Get Washy Status',
      description:
        '[START HERE] Estado operativo de Washy: espacios activos (Lavadora / Tendedero / Cubeta), WIP (máx. 2), cola En espera, semáforo solar base y cruce con Google Calendar si está conectado.',
      inputSchema: {
        sunsetHour: z.number().min(12).max(22).optional(),
        dryingHours: z.number().min(1).max(10).optional(),
        rainLikely: z.boolean().optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      const bootstrap = await store.getBootstrapData(defaultUserId);
      const allBatches = bootstrap.batches;
      const active = allBatches.filter((b) =>
        ['SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD'].includes(b.status)
      );
      const waiting = allBatches.filter((b) => b.status === 'BACKLOG');
      const wipCount = countActiveWip(active);
      const washerBusy = isWasherOccupied(
        active.map((b) => ({
          status: b.status,
          metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
        }))
      );
      const weather = await getWeather();
      const semaphore = checkSemaphore(
        new Date(),
        args.sunsetHour ?? weather.sunsetHour,
        args.dryingHours ?? weather.dryingHours,
        args.rainLikely ?? weather.rainLikely
      );

      let calendarConflict: Record<string, unknown> | null = null;
      const calConn = await store.getGoogleCalendarConnection(defaultUserId);
      if (calConn && calConn.enabled && calendarClient.listBusyIntervals) {
        try {
          const now = new Date();
          const max = new Date(now.getTime() + 8 * 60 * 60 * 1000);
          const busyRes = await calendarClient.listBusyIntervals(
            calConn,
            now.toISOString(),
            max.toISOString()
          );
          const conflict = findCalendarConflict({
            nowMs: now.getTime(),
            washerMins: bootstrap.settings.defaultWasherMins ?? 30,
            busyIntervals: busyRes.busy,
          });
          if (conflict.hasConflict) {
            calendarConflict = {
              hasConflict: true,
              conflictStart: conflict.conflictStartMs
                ? new Date(conflict.conflictStartMs).toISOString()
                : null,
              conflictEnd: conflict.conflictEndMs
                ? new Date(conflict.conflictEndMs).toISOString()
                : null,
            };
          }
        } catch {
          calendarConflict = null;
        }
      }

      return toToolResult({
        ok: true,
        wipCount,
        maxWip: 2,
        washerBusy,
        waitingCount: waiting.length,
        activeBatches: active.map((b) => serializeBatchSummary(b, allBatches)),
        weather,
        semaphore,
        sunsamaTag: calConn?.eventTag ?? null,
        recommendedActiveMinutes: 15,
        calendarConnected: Boolean(calConn && calConn.enabled),
        calendarConflict,
        settings: {
          naggingProfile: bootstrap.settings.naggingProfile,
          defaultWasherMins: bootstrap.settings.defaultWasherMins,
          autoDoneDaysThreshold: bootstrap.settings.autoDoneDaysThreshold,
        },
      });
    }
  );

  server.registerTool(
    'suggest_best_wash_windows',
    {
      title: 'Suggest Best Wash Windows',
      description:
        '[Sunsama Daily Planning] Sugiere las mejores horas hoy o mañana para lavar cruzando ventana solar, duración de lavadora y bloques ocupados de Google Calendar (inicio y momento de colgar libres).',
      inputSchema: {
        daysAhead: z.number().int().min(1).max(3).optional(),
        sunsetHour: z.number().min(12).max(22).optional(),
        dryingHours: z.number().min(1).max(10).optional(),
        washerMins: z.number().int().min(15).max(180).optional(),
        maxResults: z.number().int().min(1).max(6).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      const settings = await store.getEffectiveSettings(defaultUserId);
      const calConn = await store.getGoogleCalendarConnection(defaultUserId);
      const now = new Date();
      const daysAhead = args.daysAhead ?? 2;
      let busyIntervals: Array<{ start: string; end: string }> = [];
      let calendarChecked = false;

      if (calConn && calConn.enabled && calendarClient.listBusyIntervals) {
        try {
          const max = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
          const res = await calendarClient.listBusyIntervals(
            calConn,
            now.toISOString(),
            max.toISOString()
          );
          busyIntervals = res.busy;
          calendarChecked = true;
        } catch {
          calendarChecked = false;
        }
      }

      const weather = await getWeather();
      const windows = suggestWashWindows({
        nowMs: now.getTime(),
        daysAhead,
        washerMins: args.washerMins ?? settings.defaultWasherMins ?? 30,
        dryingHours: args.dryingHours ?? weather.dryingHours,
        sunsetHour: args.sunsetHour ?? weather.sunsetHour,
        busyIntervals,
        maxResults: args.maxResults ?? 3,
      });

      return toToolResult({
        ok: true,
        weather,
        sunsamaTag: calConn?.eventTag ?? null,
        recommendedActiveMinutes: 15,
        calendarChecked,
        windows,
      });
    }
  );

  server.registerTool(
    'list_waiting_batches',
    {
      title: 'List Waiting Batches',
      description: 'Lista las tandas en espera (BACKLOG) con su folio T-NNN, etiqueta y fecha agendada.',
      inputSchema: {
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      const allBatches = await store.listBatches();
      const waiting = allBatches
        .filter((b) => b.status === 'BACKLOG')
        .sort((a, b) => {
          const pDiff = (b.priorityScore ?? 0) - (a.priorityScore ?? 0);
          if (pDiff !== 0) return pDiff;
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        })
        .slice(0, args.limit ?? 25);

      return toToolResult({
        ok: true,
        count: waiting.length,
        batches: waiting.map((b) => serializeBatchSummary(b, allBatches)),
      });
    }
  );

  server.registerTool(
    'get_batch_detail',
    {
      title: 'Get Batch Detail',
      description: 'Obtiene el detalle de una tanda por batchId o folio batchNumber (ej. "T-001").',
      inputSchema: {
        batchId: z.string().min(1).optional(),
        batchNumber: z.string().min(2).max(20).optional(),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      const allBatches = await store.listBatches();
      let found: BatchRow | undefined;
      if (args.batchId) {
        found = allBatches.find((b) => b.id === args.batchId);
      } else if (args.batchNumber) {
        const needle = args.batchNumber.trim().toUpperCase();
        found = allBatches.find((b) => {
          const num = resolveBatchNumber(
            { id: b.id, createdAt: b.createdAt, metadata: (b.metadata ?? null) as any },
            allBatches.map((row) => ({
              id: row.id,
              createdAt: row.createdAt,
              metadata: (row.metadata ?? null) as any,
            }))
          );
          return num.toUpperCase() === needle;
        });
      }
      if (!found) {
        return toToolResult({ ok: false, error: 'Tanda no encontrada.' }, true);
      }
      return toToolResult({
        ok: true,
        batch: serializeBatchSummary(found, allBatches),
      });
    }
  );

  server.registerTool(
    'list_categories_and_rules',
    {
      title: 'List Categories and Wash Rules',
      description: 'Consulta el diccionario de categorías de ropa y reglas de lavado en Washy.',
      inputSchema: {},
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async () => {
      const bootstrap = await store.getBootstrapData(defaultUserId);
      return toToolResult({
        ok: true,
        categories: bootstrap.categories,
        washRules: bootstrap.washRules,
      });
    }
  );

  server.registerTool(
    'schedule_batch',
    {
      title: 'Schedule Batch',
      description:
        '[Ask first] Agenda una nueva tanda en BACKLOG con folio secuencial T-NNN y la sincroniza con Google Calendar si está conectado.',
      inputSchema: {
        label: z.string().min(1).max(80).optional(),
        categoryId: z.string().min(1).max(60).optional(),
        categoryName: z.string().min(1).max(40).optional(),
        scheduledAtIso: z.string().datetime().optional(),
      },
      annotations: ASK_FIRST_WRITE_ANNOTATIONS,
    },
    async (args) => {
      const allBatches = await store.listBatches();
      const { batchSeq, batchNumber } = getNextBatchNumber(
        allBatches.map((b) => ({
          metadata: (b.metadata ?? null) as { batchSeq?: number; batchNumber?: string } | null,
        }))
      );
      const id = crypto.randomUUID();
      const metadata: Record<string, unknown> = {
        batchSeq,
        batchNumber,
        intentionType: 'DEFERRED',
        calendarScheduledAt: args.scheduledAtIso ?? null,
        lastStep: 'TIME_CHECK',
        ...(args.label ? { label: args.label.trim() } : {}),
        ...(args.categoryName ? { categoryName: args.categoryName.trim() } : {}),
      };
      const inserted = await store.insertBatch({
        id,
        status: 'BACKLOG',
        priorityScore: 0,
        ownerId: defaultUserId,
        metadata,
        categoryId: args.categoryId,
      });
      await store.insertBatchEvent({
        batchId: id,
        eventType: 'STATE_CHANGE',
        toStatus: 'BACKLOG',
        actorId: defaultUserId,
        metadata: { source: 'sunny-mcp' },
      });
      const synced = await syncBatchToCalendar(defaultUserId, inserted);
      return toToolResult({
        ok: true,
        batch: serializeBatchSummary(synced, [...allBatches, synced]),
      });
    }
  );

  server.registerTool(
    'reschedule_batch',
    {
      title: 'Reschedule Batch',
      description:
        '[Ask first] Reprograma una tanda en espera (BACKLOG) a una nueva fecha/hora ISO y actualiza su evento en Google Calendar sin duplicarlo.',
      inputSchema: {
        batchId: z.string().min(1),
        scheduledAtIso: z.string().datetime(),
        label: z.string().min(1).max(80).optional(),
      },
      annotations: ASK_FIRST_WRITE_ANNOTATIONS,
    },
    async (args) => {
      const current = await store.getBatchById(args.batchId);
      if (!current) {
        return toToolResult({ ok: false, error: 'Tanda no encontrada.' }, true);
      }
      const meta: Record<string, unknown> = {
        ...((current.metadata ?? {}) as Record<string, unknown>),
        calendarScheduledAt: args.scheduledAtIso,
        ...(args.label ? { label: args.label.trim() } : {}),
      };
      delete meta.scheduledReminderSentAt;

      const updated = await store.updateBatch({
        batchId: current.id,
        status: current.status,
        metadata: meta,
      });
      await store.insertBatchEvent({
        batchId: current.id,
        eventType: 'STATE_CHANGE',
        fromStatus: current.status,
        toStatus: current.status,
        actorId: defaultUserId,
        metadata: { source: 'sunny-mcp', action: 'RESCHEDULE', scheduledAtIso: args.scheduledAtIso },
      });
      const synced = await syncBatchToCalendar(defaultUserId, updated);
      const allBatches = await store.listBatches();
      return toToolResult({
        ok: true,
        batch: serializeBatchSummary(synced, allBatches),
      });
    }
  );

  server.registerTool(
    'update_batch_status',
    {
      title: 'Update Batch Status',
      description:
        '[Ask first] Avanza o actualiza el estado de una tanda respetando WIP=2 y mutex Lavadora vs. Cubeta. Sincroniza Google Calendar al cerrar (DONE).',
      inputSchema: {
        batchId: z.string().min(1),
        status: z.enum(BATCH_STATUS_VALUES),
        soakingLocation: z.enum(['WASHER', 'BUCKET']).optional(),
        label: z.string().min(1).max(80).optional(),
      },
      annotations: ASK_FIRST_WRITE_ANNOTATIONS,
    },
    async (args) => {
      const current = await store.getBatchById(args.batchId);
      if (!current) {
        return toToolResult({ ok: false, error: 'Tanda no encontrada.' }, true);
      }

      const allBatches = await store.listBatches();
      const others = allBatches.filter((b) => b.id !== current.id);
      const isEnteringActive = ['SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD'].includes(
        args.status
      );
      if (isEnteringActive) {
        const nextActiveCount = countActiveWip(others) + 1;
        const washerBusy = isWasherOccupied(
          others.map((b) => ({
            status: b.status,
            metadata: (b.metadata ?? null) as ReconcilableBatchMetadata | null,
          }))
        );
        const wantsWasher =
          args.status === 'WASHING' ||
          (args.status === 'SOAKING' && args.soakingLocation !== 'BUCKET');
        if (nextActiveCount > 2) {
          return toToolResult(
            { ok: false, error: 'Límite WIP alcanzado (máximo 2 tandas activas).' },
            true
          );
        }
        if (wantsWasher && washerBusy) {
          return toToolResult(
            { ok: false, error: 'La lavadora ya está ocupada por otra tanda.' },
            true
          );
        }
      }

      const meta: Record<string, unknown> = {
        ...((current.metadata ?? {}) as Record<string, unknown>),
      };
      if (args.soakingLocation) meta.soakingLocation = args.soakingLocation;
      if (args.label) meta.label = args.label.trim();

      const previousStatus = current.status;
      const updated = await store.updateBatch({
        batchId: current.id,
        status: args.status,
        metadata: meta,
      });
      if (previousStatus !== args.status) {
        await store.insertBatchEvent({
          batchId: current.id,
          eventType: 'STATE_CHANGE',
          fromStatus: previousStatus,
          toStatus: args.status,
          actorId: defaultUserId,
          metadata: { source: 'sunny-mcp' },
        });
      }
      const synced = await syncBatchToCalendar(defaultUserId, updated);
      return toToolResult({
        ok: true,
        batch: serializeBatchSummary(synced, [...others, synced]),
      });
    }
  );

  return server;
}
