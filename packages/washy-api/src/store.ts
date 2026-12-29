import crypto from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import * as schema from 'washy-core/src/db/schema';
import type { NaggingProfile } from 'washy-core/src/rules/nagging';
import type { PushSubscriptionRecord } from './push';

export type BatchRow = typeof schema.batches.$inferSelect;
export type BatchCategoryRow = typeof schema.batchCategories.$inferSelect;
export type CategoryRow = typeof schema.categories.$inferSelect;
export type WashRuleRow = typeof schema.washRules.$inferSelect;
export type SettingsRow = typeof schema.userSettings.$inferSelect;

export interface WashyStore {
  ping(): Promise<void>;
  upsertGoogleUser(input: { sub: string; email: string; name: string }): Promise<{ userId: string }>;
  getEffectiveSettings(userId: string): Promise<SettingsRow>;
  saveSettings(input: {
    userId: string;
    name: string;
    email: string | null;
    naggingProfile: NaggingProfile;
    autoDoneDaysThreshold: number;
    defaultWasherMins: number;
  }): Promise<SettingsRow>;
  getBootstrapData(userId: string): Promise<{
    batches: BatchRow[];
    batchCategories: BatchCategoryRow[];
    categories: CategoryRow[];
    washRules: WashRuleRow[];
    settings: SettingsRow;
  }>;
  listBatches(): Promise<BatchRow[]>;
  getBatchById(batchId: string): Promise<BatchRow | null>;
  insertBatch(input: {
    id: string;
    status: BatchRow['status'];
    priorityScore: number;
    ownerId: string;
    metadata: Record<string, unknown>;
    categoryId?: string;
  }): Promise<BatchRow>;
  updateBatch(input: {
    batchId: string;
    status: BatchRow['status'];
    metadata: Record<string, unknown>;
    categoryId?: string;
  }): Promise<BatchRow>;
  listCandidateBatchesForReconcile(): Promise<BatchRow[]>;
  getBatchWashDurationMins(batchId: string): Promise<number | null>;
  insertBatchEvent(input: {
    batchId: string;
    eventType: typeof schema.batchEvents.$inferInsert.eventType;
    fromStatus?: BatchRow['status'] | null;
    toStatus: BatchRow['status'];
    actorId: string | null;
    metadata?: Record<string, unknown> | null;
  }): Promise<void>;
  insertNotificationLog(input: {
    batchId: string;
    type: typeof schema.notificationLogs.$inferInsert.type;
    scheduledFor: Date;
    deliveredAt: Date | null;
    status: typeof schema.notificationLogs.$inferInsert.status;
  }): Promise<void>;
  listPushSubscriptions(userId?: string): Promise<PushSubscriptionRecord[]>;
  getPushSubscriptionById(id: string, userId?: string): Promise<PushSubscriptionRecord | null>;
  upsertPushSubscription(input: {
    userId: string;
    userName: string;
    userEmail: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent: string | null;
    deviceLabel?: string | null;
    enabled?: boolean;
  }): Promise<PushSubscriptionRecord>;
  updatePushSubscription(input: {
    id: string;
    userId?: string;
    deviceLabel?: string | null;
    enabled?: boolean;
  }): Promise<PushSubscriptionRecord | null>;
  deletePushSubscription(endpoint: string, userId?: string): Promise<void>;
  deletePushSubscriptionById(id: string, userId?: string): Promise<boolean>;
  touchPushSubscription(endpoint: string): Promise<void>;
}

export function defaultSettings(userId: string): SettingsRow {
  return {
    userId,
    defaultWasherMins: 30,
    autoDoneDaysThreshold: 3,
    naggingProfile: 'MEDIUM',
  };
}

export function createPgStore(
  pool: Pool,
  db: NodePgDatabase<typeof schema>
): WashyStore {
  const {
    batches,
    batchCategories,
    batchEvents,
    categories,
    notificationLogs,
    pushSubscriptions,
    users,
    userSettings,
    washRules,
  } = schema;

  async function getEffectiveSettings(userId: string): Promise<SettingsRow> {
    const own = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    if (own.length > 0) return own[0];
    const anyRow = await db.select().from(userSettings).limit(1);
    if (anyRow.length > 0) return anyRow[0];
    return defaultSettings(userId);
  }

  return {
    async ping() {
      await pool.query('SELECT 1');
    },
    async upsertGoogleUser({ sub, email, name }) {
      const normalizedEmail = email.trim().toLowerCase();
      const existing = await db
        .select()
        .from(users)
        .where(or(eq(users.googleSub, sub), eq(users.email, normalizedEmail)))
        .limit(1);

      if (existing.length > 0) {
        const userId = existing[0].id;
        await db
          .update(users)
          .set({ email: normalizedEmail, googleSub: sub, name })
          .where(eq(users.id, userId));
        return { userId };
      }

      const userId = `google-${sub}`;
      await db
        .insert(users)
        .values({ id: userId, email: normalizedEmail, googleSub: sub, name })
        .onConflictDoNothing({ target: users.id });
      return { userId };
    },
    getEffectiveSettings,
    async saveSettings({ userId, name, email, naggingProfile, autoDoneDaysThreshold, defaultWasherMins }) {
      await db
        .insert(users)
        .values({ id: userId, name, email })
        .onConflictDoNothing({ target: users.id });

      const existing = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
      if (existing.length > 0) {
        const [updated] = await db
          .update(userSettings)
          .set({ naggingProfile, autoDoneDaysThreshold, defaultWasherMins })
          .where(eq(userSettings.userId, userId))
          .returning();
        return updated;
      }
      const [inserted] = await db
        .insert(userSettings)
        .values({ userId, naggingProfile, autoDoneDaysThreshold, defaultWasherMins })
        .returning();
      return inserted;
    },
    async getBootstrapData(userId) {
      const [allBatches, allLinks, allCats, allRules, settings] = await Promise.all([
        db.select().from(batches),
        db.select().from(batchCategories),
        db.select().from(categories),
        db.select().from(washRules),
        getEffectiveSettings(userId),
      ]);
      return {
        batches: allBatches,
        batchCategories: allLinks,
        categories: allCats,
        washRules: allRules,
        settings,
      };
    },
    async listBatches() {
      return db.select().from(batches);
    },
    async getBatchById(batchId) {
      const rows = await db.select().from(batches).where(eq(batches.id, batchId));
      return rows[0] ?? null;
    },
    async insertBatch({ id, status, priorityScore, ownerId, metadata, categoryId }) {
      const [inserted] = await db
        .insert(batches)
        .values({
          id,
          status,
          priorityScore,
          ownerId,
          createdAt: new Date(),
          metadata,
        })
        .returning();
      if (categoryId && categoryId.trim().length > 0) {
        await db
          .insert(batchCategories)
          .values({ batchId: id, categoryId: categoryId.trim() })
          .onConflictDoNothing();
      }
      return inserted;
    },
    async updateBatch({ batchId, status, metadata, categoryId }) {
      const [updated] = await db
        .update(batches)
        .set({ status, metadata })
        .where(eq(batches.id, batchId))
        .returning();
      if (categoryId && categoryId.trim().length > 0) {
        await db
          .insert(batchCategories)
          .values({ batchId, categoryId: categoryId.trim() })
          .onConflictDoNothing();
      }
      return updated;
    },
    async listCandidateBatchesForReconcile() {
      return db
        .select()
        .from(batches)
        .where(inArray(batches.status, ['BACKLOG', 'SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD']));
    },
    async getBatchWashDurationMins(batchId) {
      const ruleResult = await db
        .select({ duration: washRules.baseDurationMins })
        .from(batchCategories)
        .innerJoin(categories, eq(batchCategories.categoryId, categories.id))
        .innerJoin(washRules, eq(categories.defaultWashRuleId, washRules.id))
        .where(eq(batchCategories.batchId, batchId))
        .limit(1);
      return ruleResult.length > 0 && ruleResult[0].duration ? ruleResult[0].duration : null;
    },
    async insertBatchEvent({ batchId, eventType, fromStatus, toStatus, actorId, metadata }) {
      await db.insert(batchEvents).values({
        id: crypto.randomUUID(),
        batchId,
        eventType,
        fromStatus: fromStatus ?? null,
        toStatus,
        actorId,
        metadata: metadata ?? null,
        createdAt: new Date(),
      });
    },
    async insertNotificationLog({ batchId, type, scheduledFor, deliveredAt, status }) {
      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        batchId,
        type,
        scheduledFor,
        deliveredAt,
        status,
      });
    },
    async listPushSubscriptions(userId) {
      const rows = userId
        ? await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId))
        : await db.select().from(pushSubscriptions);
      return rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        endpoint: r.endpoint,
        p256dh: r.p256dh,
        auth: r.auth,
        userAgent: r.userAgent ?? null,
        deviceLabel: r.deviceLabel ?? null,
        enabled: r.enabled ?? true,
        createdAt: r.createdAt ?? null,
        lastUsedAt: r.lastUsedAt ?? null,
      }));
    },
    async getPushSubscriptionById(id, userId) {
      const rows = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.id, id))
        .limit(1);
      const r = rows[0];
      if (!r) return null;
      if (userId && r.userId !== userId) return null;
      return {
        id: r.id,
        userId: r.userId,
        endpoint: r.endpoint,
        p256dh: r.p256dh,
        auth: r.auth,
        userAgent: r.userAgent ?? null,
        deviceLabel: r.deviceLabel ?? null,
        enabled: r.enabled ?? true,
        createdAt: r.createdAt ?? null,
        lastUsedAt: r.lastUsedAt ?? null,
      };
    },
    async upsertPushSubscription({
      userId,
      userName,
      userEmail,
      endpoint,
      p256dh,
      auth,
      userAgent,
      deviceLabel,
      enabled,
    }) {
      await db
        .insert(users)
        .values({ id: userId, name: userName, email: userEmail })
        .onConflictDoNothing({ target: users.id });

      const existing = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, endpoint))
        .limit(1);

      if (existing.length > 0) {
        const current = existing[0];
        const [updated] = await db
          .update(pushSubscriptions)
          .set({
            userId,
            p256dh,
            auth,
            userAgent,
            deviceLabel: deviceLabel !== undefined ? deviceLabel : current.deviceLabel,
            enabled: enabled !== undefined ? enabled : current.enabled,
          })
          .where(eq(pushSubscriptions.endpoint, endpoint))
          .returning();
        return {
          id: updated.id,
          userId: updated.userId,
          endpoint: updated.endpoint,
          p256dh: updated.p256dh,
          auth: updated.auth,
          userAgent: updated.userAgent ?? null,
          deviceLabel: updated.deviceLabel ?? null,
          enabled: updated.enabled ?? true,
          createdAt: updated.createdAt ?? null,
          lastUsedAt: updated.lastUsedAt ?? null,
        };
      }

      const [inserted] = await db
        .insert(pushSubscriptions)
        .values({
          id: crypto.randomUUID(),
          userId,
          endpoint,
          p256dh,
          auth,
          userAgent,
          deviceLabel: deviceLabel ?? null,
          enabled: enabled ?? true,
        })
        .returning();
      return {
        id: inserted.id,
        userId: inserted.userId,
        endpoint: inserted.endpoint,
        p256dh: inserted.p256dh,
        auth: inserted.auth,
        userAgent: inserted.userAgent ?? null,
        deviceLabel: inserted.deviceLabel ?? null,
        enabled: inserted.enabled ?? true,
        createdAt: inserted.createdAt ?? null,
        lastUsedAt: inserted.lastUsedAt ?? null,
      };
    },
    async updatePushSubscription({ id, userId, deviceLabel, enabled }) {
      const existingRows = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.id, id))
        .limit(1);
      const current = existingRows[0];
      if (!current) return null;
      if (userId && current.userId !== userId) return null;

      const [updated] = await db
        .update(pushSubscriptions)
        .set({
          deviceLabel: deviceLabel !== undefined ? deviceLabel : current.deviceLabel,
          enabled: enabled !== undefined ? enabled : current.enabled,
        })
        .where(eq(pushSubscriptions.id, id))
        .returning();
      return {
        id: updated.id,
        userId: updated.userId,
        endpoint: updated.endpoint,
        p256dh: updated.p256dh,
        auth: updated.auth,
        userAgent: updated.userAgent ?? null,
        deviceLabel: updated.deviceLabel ?? null,
        enabled: updated.enabled ?? true,
        createdAt: updated.createdAt ?? null,
        lastUsedAt: updated.lastUsedAt ?? null,
      };
    },
    async deletePushSubscription(endpoint, userId) {
      if (userId) {
        const existing = await db
          .select()
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.endpoint, endpoint))
          .limit(1);
        if (existing.length > 0 && existing[0].userId !== userId) {
          return;
        }
      }
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    },
    async deletePushSubscriptionById(id, userId) {
      const existingRows = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.id, id))
        .limit(1);
      const current = existingRows[0];
      if (!current) return false;
      if (userId && current.userId !== userId) return false;
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
      return true;
    },
    async touchPushSubscription(endpoint) {
      await db
        .update(pushSubscriptions)
        .set({ lastUsedAt: new Date() })
        .where(eq(pushSubscriptions.endpoint, endpoint));
    },
  };
}
