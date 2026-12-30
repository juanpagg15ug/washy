const CANONICAL_RULES = [
  { id: 'rule-express', name: 'Rápido tibio', waterTemp: 'WARM', cycleType: 'EXPRESS', baseDurationMins: 30 },
  { id: 'rule-delicate', name: 'Delicado frío', waterTemp: 'COLD', cycleType: 'DELICATE', baseDurationMins: 20 },
  { id: 'rule-heavy', name: 'Pesado tibio', waterTemp: 'WARM', cycleType: 'HEAVY', baseDurationMins: 45 },
];

const CANONICAL_CATEGORIES = [
  { id: 'cat-tech', name: 'Ropa deportiva (Gym / Sintético)', colorHex: '#1F6E68', defaultWashRuleId: 'rule-express' },
  { id: 'cat-soft', name: 'Ropa suave (Algodón / Playeras / Ropa interior)', colorHex: '#2B7A62', defaultWashRuleId: 'rule-delicate' },
  { id: 'cat-armor', name: 'Ropa resistente (Jeans / Toallas / Sábanas)', colorHex: '#5C554C', defaultWashRuleId: 'rule-heavy' },
];

const ACTIVE_WIP_STATUSES = new Set(['SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD']);

function formatBatchNumber(seq) {
  return `T-${String(Math.max(1, Math.floor(seq))).padStart(3, '0')}`;
}

function nextBatchSeq(batches) {
  let maxSeq = batches.length;
  for (const b of batches) {
    const seq = b?.metadata?.batchSeq;
    if (typeof seq === 'number' && Number.isFinite(seq)) {
      maxSeq = Math.max(maxSeq, Math.floor(seq));
    }
  }
  return maxSeq + 1;
}

/**
 * Intercepta /api/* con estado en memoria aislado por test para no tocar Railway Postgres.
 */
async function installAuditApi(page, options = {}) {
  const authRequired = Boolean(options.authRequired);
  let authenticated = options.authenticated ?? !authRequired;
  const user = () =>
    authenticated
      ? { id: 'qa-user', email: authRequired ? 'qa@example.com' : null, name: 'Usuario QA' }
      : null;

  const failOncePaths = new Set(Array.isArray(options.failOncePaths) ? options.failOncePaths : []);
  const initialBatches = Array.isArray(options.initialBatches)
    ? options.initialBatches.map((b) => ({
        ...b,
        metadata: b.metadata ? { ...b.metadata } : {},
      }))
    : [];

  const state = {
    batches: initialBatches,
    batchCategories: [],
    pushDevices: Array.isArray(options.initialPushDevices)
      ? options.initialPushDevices.map((d) => ({ ...d }))
      : [],
    settings: {
      userId: 'qa-user',
      defaultWasherMins: 30,
      autoDoneDaysThreshold: 3,
      naggingProfile: 'MEDIUM',
      ...(options.initialSettings ?? {}),
    },
    seq: initialBatches.length,
  };

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method().toUpperCase();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (failOncePaths.has(pathname)) {
      failOncePaths.delete(pathname);
      await route.fulfill({ status: 500, json: { error: 'SIMULATED_ERROR' } });
      return;
    }

    if (method === 'GET' && pathname === '/api/health') {
      await route.fulfill({
        status: 200,
        json: { ok: true, db: 'connected', authRequired, timestamp: new Date().toISOString() },
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      await route.fulfill({
        status: 200,
        json: { authRequired, authenticated, user: user() },
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      authenticated = false;
      await route.fulfill({ status: 200, json: { ok: true } });
      return;
    }

    if (authRequired && !authenticated) {
      await route.fulfill({ status: 401, json: { error: 'UNAUTHENTICATED' } });
      return;
    }

    if (method === 'GET' && pathname === '/api/bootstrap') {
      await route.fulfill({
        status: 200,
        json: {
          batches: state.batches,
          batchCategories: state.batchCategories,
          categories: CANONICAL_CATEGORIES,
          washRules: CANONICAL_RULES,
          settings: state.settings,
        },
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/batches') {
      const body = req.postDataJSON() ?? {};
      if (body.enforceWipGuard === true) {
        const activeCount = state.batches.filter((b) => ACTIVE_WIP_STATUSES.has(b.status)).length;
        const washerBusy = state.batches.some((b) => {
          if (b.status === 'WASHING') return true;
          if (b.status === 'SOAKING') return b?.metadata?.soakingLocation !== 'BUCKET';
          return false;
        });
        if (activeCount >= 2 || washerBusy) {
          await route.fulfill({
            status: 409,
            json: { error: 'WIP_LIMIT_REACHED', washerBusy, activeCount },
          });
          return;
        }
      }

      const incomingMeta = body.metadata && typeof body.metadata === 'object' ? { ...body.metadata } : {};
      if (typeof incomingMeta.batchNumber !== 'string' || typeof incomingMeta.batchSeq !== 'number') {
        const batchSeq = nextBatchSeq(state.batches);
        incomingMeta.batchSeq = batchSeq;
        incomingMeta.batchNumber = formatBatchNumber(batchSeq);
      }

      const id = `qa-batch-${++state.seq}`;
      const batch = {
        id,
        status: body.status ?? 'BACKLOG',
        priorityScore: typeof body.priorityScore === 'number' ? body.priorityScore : 0,
        ownerId: 'qa-user',
        handlerId: null,
        createdAt: new Date().toISOString(),
        metadata: incomingMeta,
      };
      state.batches.push(batch);
      if (typeof body.categoryId === 'string' && body.categoryId.trim()) {
        state.batchCategories.push({ batchId: id, categoryId: body.categoryId.trim() });
      }
      await route.fulfill({ status: 201, json: { batch } });
      return;
    }

    const match = pathname.match(/^\/api\/batches\/([^/]+)$/);
    if (match && match[1]) {
      const batchId = decodeURIComponent(match[1]);
      const batch = state.batches.find((b) => b.id === batchId);
      if (!batch) {
        await route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } });
        return;
      }

      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          json: {
            batch,
            allBatches: state.batches,
            categories: CANONICAL_CATEGORIES,
            washRules: CANONICAL_RULES,
            settings: state.settings,
          },
        });
        return;
      }

      if (method === 'PATCH') {
        const body = req.postDataJSON() ?? {};
        const nextMeta = { ...(batch.metadata ?? {}) };
        if (body.metadata && typeof body.metadata === 'object') {
          for (const [k, v] of Object.entries(body.metadata)) {
            if (v === undefined) delete nextMeta[k];
            else nextMeta[k] = v;
          }
        }
        if (Array.isArray(body.unsetMetadataKeys)) {
          for (const key of body.unsetMetadataKeys) {
            delete nextMeta[key];
          }
        }
        if (typeof body.status === 'string') batch.status = body.status;
        batch.metadata = nextMeta;
        if (typeof body.categoryId === 'string' && body.categoryId.trim()) {
          const exists = state.batchCategories.some(
            (l) => l.batchId === batchId && l.categoryId === body.categoryId.trim()
          );
          if (!exists) {
            state.batchCategories.push({ batchId, categoryId: body.categoryId.trim() });
          }
        }
        await route.fulfill({ status: 200, json: { batch } });
        return;
      }
    }

    if (method === 'POST' && pathname === '/api/reconcile') {
      await route.fulfill({ status: 200, json: { reconciledCount: 0, notifications: [] } });
      return;
    }

    if (method === 'GET' && pathname === '/api/push/public-key') {
      await route.fulfill({
        status: 200,
        json: { configured: false, publicKey: null, subscribedCount: 0 },
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/push/subscribe') {
      await route.fulfill({ status: 200, json: { ok: true, subscribedCount: 1 } });
      return;
    }

    if (method === 'DELETE' && pathname === '/api/push/subscribe') {
      await route.fulfill({ status: 200, json: { ok: true, subscribedCount: 0 } });
      return;
    }

    if (method === 'POST' && pathname === '/api/push/test') {
      await route.fulfill({ status: 200, json: { sent: 1, failed: 0, pruned: 0 } });
      return;
    }

    if (method === 'GET' && pathname === '/api/push/devices') {
      await route.fulfill({
        status: 200,
        json: { configured: Boolean(options.pushConfigured), devices: state.pushDevices },
      });
      return;
    }

    const pushDeviceTestMatch = pathname.match(/^\/api\/push\/devices\/([^/]+)\/test$/);
    if (method === 'POST' && pushDeviceTestMatch && pushDeviceTestMatch[1]) {
      const id = decodeURIComponent(pushDeviceTestMatch[1]);
      const found = state.pushDevices.find((d) => d.id === id);
      if (!found) {
        await route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } });
        return;
      }
      await route.fulfill({ status: 200, json: { ok: true, sent: 1, failed: 0, pruned: 0 } });
      return;
    }

    const pushDeviceMatch = pathname.match(/^\/api\/push\/devices\/([^/]+)$/);
    if (pushDeviceMatch && pushDeviceMatch[1]) {
      const id = decodeURIComponent(pushDeviceMatch[1]);
      const found = state.pushDevices.find((d) => d.id === id);
      if (!found) {
        await route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } });
        return;
      }
      if (method === 'PATCH') {
        const body = req.postDataJSON() ?? {};
        if (body.deviceLabel === null) found.deviceLabel = null;
        else if (typeof body.deviceLabel === 'string') {
          const trimmed = body.deviceLabel.trim().slice(0, 60);
          found.deviceLabel = trimmed || null;
        }
        if (typeof body.enabled === 'boolean') found.enabled = body.enabled;
        await route.fulfill({ status: 200, json: { device: found } });
        return;
      }
      if (method === 'DELETE') {
        state.pushDevices = state.pushDevices.filter((d) => d.id !== id);
        await route.fulfill({ status: 200, json: { ok: true } });
        return;
      }
    }

    if (method === 'GET' && pathname === '/api/calendar/status') {
      await route.fulfill({
        status: 200,
        json: {
          oauthConfigured: false,
          connected: false,
          enabled: false,
          hasCalendarScope: false,
          lastSyncedAt: null,
          lastError: null,
          upcomingSyncedCount: 0,
        },
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/calendar/busy') {
      await route.fulfill({
        status: 200,
        json: {
          ok: Boolean(options.calendarBusyIntervals?.length),
          busy: Array.isArray(options.calendarBusyIntervals) ? options.calendarBusyIntervals : [],
        },
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/settings') {
      await route.fulfill({ status: 200, json: { settings: state.settings } });
      return;
    }

    if (method === 'PUT' && pathname === '/api/settings') {
      const body = req.postDataJSON() ?? {};
      state.settings = {
        ...state.settings,
        naggingProfile: body.naggingProfile ?? state.settings.naggingProfile,
        autoDoneDaysThreshold: body.autoDoneDaysThreshold ?? state.settings.autoDoneDaysThreshold,
        defaultWasherMins: body.defaultWasherMins ?? state.settings.defaultWasherMins,
      };
      await route.fulfill({ status: 200, json: { settings: state.settings } });
      return;
    }

    await route.fulfill({ status: 404, json: { error: 'API_NOT_FOUND' } });
  });
}

module.exports = { installAuditApi };
