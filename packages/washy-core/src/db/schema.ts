import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// ==========================================
// CONSTANTES Y ENUMS (PostgreSQL text + TS union)
// ==========================================
export const batchStatusEnum = ['BACKLOG', 'SOAKING', 'WASHING', 'DRYING', 'READY_TO_FOLD', 'DONE'] as const;
export const eventTypeEnum = ['STATE_CHANGE', 'HANDOFF', 'WEATHER_DELAY', 'ABORT', 'SYSTEM_AUTO_DONE'] as const;
export const waterTempEnum = ['COLD', 'WARM', 'HOT'] as const;
export const cycleTypeEnum = ['EXPRESS', 'DELICATE', 'NORMAL', 'HEAVY'] as const;
export const naggingProfileEnum = ['SOFT', 'MEDIUM', 'HARD'] as const;
export const notificationStatusEnum = ['PENDING', 'DELIVERED', 'DISMISSED', 'ERROR'] as const;
export const notificationTypeEnum = ['REMINDER', 'NAGGING', 'CRITICAL'] as const;

// ==========================================
// DOMINIO DE MULTIUSUARIO & CONFIGURACIÓN
// ==========================================
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').unique(),
  googleSub: text('google_sub').unique(),
  householdId: text('household_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  defaultWasherMins: integer('default_washer_mins').default(30).notNull(),
  autoDoneDaysThreshold: integer('auto_done_days_threshold').default(3).notNull(),
  naggingProfile: text('nagging_profile', { enum: naggingProfileEnum }).default('MEDIUM').notNull(),
});

// ==========================================
// DOMINIO DE INVENTARIO (El Diccionario)
// ==========================================
export const washRules = pgTable('wash_rules', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  waterTemp: text('water_temp', { enum: waterTempEnum }).default('WARM').notNull(),
  cycleType: text('cycle_type', { enum: cycleTypeEnum }).default('EXPRESS').notNull(),
  baseDurationMins: integer('base_duration_mins').default(30).notNull(),
});

export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  colorHex: text('color_hex'),
  defaultWashRuleId: text('default_wash_rule_id').references(() => washRules.id),
});

export const garments = pgTable('garments', {
  id: text('id').primaryKey(),
  categoryId: text('category_id').references(() => categories.id),
  photoUri: text('photo_uri'),
  hasPrint: boolean('has_print').default(false).notNull(),
  isDelicateBlend: boolean('is_delicate_blend').default(false).notNull(),
  customWashRuleId: text('custom_wash_rule_id').references(() => washRules.id),
  metadata: jsonb('metadata'),
});

// ==========================================
// DOMINIO DE FLUJO (Espacios / Tandas)
// ==========================================
export const batches = pgTable('batches', {
  id: text('id').primaryKey(),
  status: text('status', { enum: batchStatusEnum }).default('BACKLOG').notNull(),
  priorityScore: integer('priority_score').default(0).notNull(),
  ownerId: text('owner_id').references(() => users.id),
  handlerId: text('handler_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  metadata: jsonb('metadata'),
});

export const batchCategories = pgTable(
  'batch_categories',
  {
    batchId: text('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.batchId, table.categoryId] }),
  })
);

export const batchEvents = pgTable('batch_events', {
  id: text('id').primaryKey(),
  batchId: text('batch_id')
    .notNull()
    .references(() => batches.id, { onDelete: 'cascade' }),
  eventType: text('event_type', { enum: eventTypeEnum }).notNull(),
  fromStatus: text('from_status', { enum: batchStatusEnum }),
  toStatus: text('to_status', { enum: batchStatusEnum }),
  actorId: text('actor_id').references(() => users.id),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ==========================================
// DOMINIO DE CONTEXTO & MOTOR EJECUCIÓN
// ==========================================
export const activityLogs = pgTable('activity_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  activityName: text('activity_name').notNull(),
  weight: integer('weight').notNull(),
  loggedAt: timestamp('logged_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notificationLogs = pgTable('notification_logs', {
  id: text('id').primaryKey(),
  batchId: text('batch_id')
    .notNull()
    .references(() => batches.id, { onDelete: 'cascade' }),
  type: text('type', { enum: notificationTypeEnum }).notNull(),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  status: text('status', { enum: notificationStatusEnum }).default('PENDING').notNull(),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
  deviceLabel: text('device_label'),
  enabled: boolean('enabled').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});

export const googleCalendarConnections = pgTable('google_calendar_connections', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  refreshToken: text('refresh_token').notNull(),
  accessToken: text('access_token'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  scope: text('scope'),
  calendarId: text('calendar_id').default('primary').notNull(),
  eventTag: text('event_tag'),
  enabled: boolean('enabled').default(true).notNull(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  lastError: text('last_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
