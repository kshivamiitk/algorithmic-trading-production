import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { strategies, subscriptions } from "@/db/schema";
import { getValidBrokerSession } from "@/lib/broker-session";
import { canEnableLiveTrading } from "@/lib/risk";
import { envNumber, isDemoMode, runtimeEnv } from "@/lib/runtime";

export async function getLiveReadiness(userId: string, strategyId: string, options: { confirmation?: string; requireConfirmation?: boolean } = {}) {
  const env = runtimeEnv();
  const db = getDb();
  const [strategy] = await db.select().from(strategies).where(eq(strategies.id, strategyId)).limit(1);
  if (!strategy || strategy.userId !== userId) throw new Error("Strategy not found");
  const broker = await getValidBrokerSession(userId);
  const billingRequired = env.BILLING_REQUIRED === "true";
  const [subscription] = billingRequired
    ? await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt)).limit(1)
    : [null];
  let relayHealthy = false;
  let relayStaticIpConfirmed = false;
  if (broker && env.KITE_RELAY_URL && env.KITE_RELAY_TOKEN) {
    try {
      const health = await broker.client.relayHealth();
      relayHealthy = Boolean(health);
      relayStaticIpConfirmed = health?.staticIpConfirmed === true;
    } catch {
      relayHealthy = false;
    }
  }
  const capitalCeiling = envNumber("LIVE_TRADING_MAX_CAPITAL_RUPEES", 10_000);
  const confirmationPhrase = `ENABLE LIVE ${Math.trunc(capitalCeiling)}`;
  const confirmation = options.requireConfirmation === false ? confirmationPhrase : options.confirmation ?? "";
  const decision = canEnableLiveTrading({
    environmentEnabled: env.LIVE_TRADING_ENABLED === "true",
    demoDisabled: !isDemoMode(),
    brokerConnected: Boolean(broker),
    subscriptionActive: !billingRequired || subscription?.status === "active",
    relayConfigured: Boolean(env.KITE_RELAY_URL && env.KITE_RELAY_TOKEN && relayHealthy),
    staticIpConfirmed: env.KITE_STATIC_IP_CONFIRMED === "true" && relayStaticIpConfirmed,
    retailAlgoApproved: env.KITE_RETAIL_ALGO_APPROVED === "true",
    pilotAcknowledged: env.LIVE_TRADING_PILOT_ACKNOWLEDGED === "true",
    paperSoakConfirmed: env.PAPER_SOAK_CONFIRMED === "true",
    capitalWithinCeiling: strategy.allocatedCapital > 0 && strategy.allocatedCapital <= capitalCeiling,
    marketDataConfigured: Boolean(env.KITE_INSTRUMENT_TOKEN),
    holidayCalendarConfigured: Boolean(env.NSE_HOLIDAYS?.trim()),
    confirmation,
    confirmationPhrase,
  });
  return {
    ...decision,
    confirmationPhrase,
    capitalCeiling,
    checks: {
      environmentEnabled: env.LIVE_TRADING_ENABLED === "true",
      demoDisabled: !isDemoMode(),
      brokerConnected: Boolean(broker),
      billingSatisfied: !billingRequired || subscription?.status === "active",
      relayHealthy,
      staticIpConfirmed: env.KITE_STATIC_IP_CONFIRMED === "true" && relayStaticIpConfirmed,
      retailAlgoApproved: env.KITE_RETAIL_ALGO_APPROVED === "true",
      pilotAcknowledged: env.LIVE_TRADING_PILOT_ACKNOWLEDGED === "true",
      paperSoakConfirmed: env.PAPER_SOAK_CONFIRMED === "true",
      capitalWithinCeiling: strategy.allocatedCapital > 0 && strategy.allocatedCapital <= capitalCeiling,
      marketDataConfigured: Boolean(env.KITE_INSTRUMENT_TOKEN),
      holidayCalendarConfigured: Boolean(env.NSE_HOLIDAYS?.trim()),
    },
  };
}
