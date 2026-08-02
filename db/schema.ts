import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
};

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  ...timestamps,
}, (table) => [uniqueIndex("users_email_unique").on(table.email)]);

export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme", { enum: ["terminal", "wealth", "midnight"] }).notNull().default("terminal"),
  currency: text("currency").notNull().default("INR"),
  orderNotifications: integer("order_notifications", { mode: "boolean" }).notNull().default(true),
  riskNotifications: integer("risk_notifications", { mode: "boolean" }).notNull().default(true),
  weeklyDigest: integer("weekly_digest", { mode: "boolean" }).notNull().default(true),
  paperModeDefault: integer("paper_mode_default", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const brokerConnections = sqliteTable("broker_connections", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  broker: text("broker").notNull().default("zerodha"),
  brokerUserId: text("broker_user_id"),
  encryptedAccessToken: text("encrypted_access_token"),
  tokenIv: text("token_iv"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  status: text("status", { enum: ["pending", "connected", "expired", "revoked"] }).notNull().default("pending"),
  lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }),
  ...timestamps,
}, (table) => [
  uniqueIndex("broker_user_unique").on(table.userId, table.broker),
  index("broker_status_idx").on(table.status),
]);

export const strategies = sqliteTable("strategies", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  symbol: text("symbol").notNull(),
  mode: text("mode", { enum: ["paper", "live"] }).notNull().default("paper"),
  status: text("status", { enum: ["draft", "running", "paused", "stopped"] }).notNull().default("draft"),
  allocatedCapital: real("allocated_capital").notNull().default(0),
  maxDailyLossPct: real("max_daily_loss_pct").notNull().default(2),
  maxPositionPct: real("max_position_pct").notNull().default(20),
  maxOrdersPerMinute: integer("max_orders_per_minute").notNull().default(5),
  killSwitch: integer("kill_switch", { mode: "boolean" }).notNull().default(false),
  paperTrades: integer("paper_trades").notNull().default(0),
  paperWinRate: real("paper_win_rate").notNull().default(0),
  paperPnl: real("paper_pnl").notNull().default(0),
  approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
  ...timestamps,
}, (table) => [index("strategies_user_idx").on(table.userId)]);

export const tradeOrders = sqliteTable("trade_orders", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  strategyId: text("strategy_id").notNull().references(() => strategies.id, { onDelete: "restrict" }),
  clientOrderId: text("client_order_id").notNull(),
  brokerOrderId: text("broker_order_id"),
  symbol: text("symbol").notNull(),
  exchange: text("exchange").notNull().default("NSE"),
  side: text("side", { enum: ["BUY", "SELL"] }).notNull(),
  quantity: integer("quantity").notNull(),
  orderType: text("order_type").notNull(),
  mode: text("mode", { enum: ["paper", "live"] }).notNull(),
  status: text("status").notNull(),
  averagePrice: real("average_price"),
  filledQuantity: integer("filled_quantity").notNull().default(0),
  realisedPnl: real("realised_pnl"),
  errorCode: text("error_code"),
  statusMessage: text("status_message"),
  ...timestamps,
}, (table) => [
  uniqueIndex("client_order_unique").on(table.clientOrderId),
  index("orders_user_created_idx").on(table.userId, table.createdAt),
]);

export const subscriptions = sqliteTable("subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("razorpay"),
  providerSubscriptionId: text("provider_subscription_id").notNull(),
  plan: text("plan").notNull(),
  status: text("status").notNull(),
  currentPeriodEnd: integer("current_period_end", { mode: "timestamp_ms" }),
  ...timestamps,
}, (table) => [
  uniqueIndex("provider_subscription_unique").on(table.providerSubscriptionId),
  index("subscriptions_user_idx").on(table.userId),
]);

export const webhookEvents = sqliteTable("webhook_events", {
  eventId: text("event_id").primaryKey(),
  provider: text("provider").notNull(),
  eventType: text("event_type").notNull(),
  payloadHash: text("payload_hash").notNull(),
  processedAt: integer("processed_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const auditEvents = sqliteTable("audit_events", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  subjectType: text("subject_type").notNull(),
  subjectId: text("subject_id"),
  outcome: text("outcome", { enum: ["allowed", "blocked", "failed"] }).notNull(),
  metadata: text("metadata", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  ipHash: text("ip_hash"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [index("audit_user_created_idx").on(table.userId, table.createdAt)]);
