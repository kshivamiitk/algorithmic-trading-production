import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { strategies, tradeOrders } from "@/db/schema";
import { writeAuditEvent } from "@/lib/audit";
import { getValidBrokerSession } from "@/lib/broker-session";
import { defaultRiskLimits } from "@/lib/domain";
import { verifyInternalSignature } from "@/lib/internal-auth";
import { nseCashMarketState, parseHolidayDates } from "@/lib/market-hours";
import { getStrategyPosition, hasPendingStrategyOrder, reconcileOpenOrders } from "@/lib/order-ledger";
import { evaluateOrderRisk } from "@/lib/risk";
import { envNumber, isDemoMode, runtimeEnv } from "@/lib/runtime";

type ExecutionIntent = {
  clientOrderId: string;
  userId: string;
  strategyId: string;
  symbol: string;
  exchange: string;
  side: "BUY" | "SELL";
  quantity: number;
  estimatedPrice: number;
  orderType: "MARKET" | "LIMIT";
  signalTimestamp: string;
  mode: "paper" | "live";
};

function invalidIntent(payload: Partial<ExecutionIntent>) {
  return !payload.clientOrderId || !payload.userId || !payload.strategyId || !payload.symbol
    || !["BUY", "SELL"].includes(payload.side ?? "") || !["paper", "live"].includes(payload.mode ?? "")
    || !["MARKET", "LIMIT"].includes(payload.orderType ?? "") || !payload.signalTimestamp
    || !Number.isInteger(payload.quantity) || Number(payload.quantity) <= 0 || Number(payload.estimatedPrice) <= 0;
}

function liveRuntimeReady() {
  const env = runtimeEnv();
  return env.LIVE_TRADING_ENABLED === "true"
    && env.LIVE_TRADING_PILOT_ACKNOWLEDGED === "true"
    && env.PAPER_SOAK_CONFIRMED === "true"
    && env.KITE_STATIC_IP_CONFIRMED === "true"
    && env.KITE_RETAIL_ALGO_APPROVED === "true"
    && Boolean(env.KITE_RELAY_URL && env.KITE_RELAY_TOKEN)
    && !isDemoMode();
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!await verifyInternalSignature(rawBody, request)) {
    return Response.json({ error: "Invalid service signature" }, { status: 401 });
  }
  let intent: ExecutionIntent;
  try {
    intent = JSON.parse(rawBody) as ExecutionIntent;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (invalidIntent(intent)) return Response.json({ error: "Invalid order intent" }, { status: 400 });
  const db = getDb();
  const [duplicate] = await db.select().from(tradeOrders).where(eq(tradeOrders.clientOrderId, intent.clientOrderId)).limit(1);
  if (duplicate) return Response.json({ order: duplicate, duplicate: true });
  const [strategy] = await db.select().from(strategies).where(and(eq(strategies.id, intent.strategyId), eq(strategies.userId, intent.userId))).limit(1);
  if (!strategy || strategy.status !== "running" || strategy.mode !== intent.mode || strategy.killSwitch) {
    return Response.json({ error: "Strategy is not running in the requested mode" }, { status: 409 });
  }

  const env = runtimeEnv();
  let portfolio = null;
  let brokerSession = null;
  if (intent.mode === "live") {
    if (!liveRuntimeReady()) return Response.json({ error: "Live execution runtime checks failed" }, { status: 503 });
    brokerSession = await getValidBrokerSession(intent.userId);
    if (!brokerSession) return Response.json({ error: "A valid broker session is required" }, { status: 409 });
    await reconcileOpenOrders({ userId: intent.userId, strategyId: intent.strategyId, client: brokerSession.client, accessToken: brokerSession.accessToken });
    if (await hasPendingStrategyOrder(intent.strategyId)) {
      return Response.json({ error: "The previous strategy order is still unresolved", code: "PENDING_ORDER" }, { status: 409 });
    }
    portfolio = await brokerSession.client.getPortfolio(brokerSession.accessToken);
  }

  const position = await getStrategyPosition(intent.strategyId, intent.mode, intent.symbol);
  const brokerPosition = portfolio?.positions.find((item) => item.symbol === intent.symbol && item.exchange === intent.exchange);
  const lastPrice = brokerPosition?.lastPrice ?? intent.estimatedPrice;
  const strategyDayPnl = brokerPosition && brokerPosition.quantity !== 0
    ? brokerPosition.dayPnl * Math.min(1, position.quantity / Math.abs(brokerPosition.quantity))
    : 0;
  const oneMinuteAgo = new Date(Date.now() - 60_000);
  const [{ value: ordersLastMinute }] = await db.select({ value: count() }).from(tradeOrders).where(and(
    eq(tradeOrders.userId, intent.userId), gte(tradeOrders.createdAt, oneMinuteAgo),
  ));
  const market = nseCashMarketState(new Date(), parseHolidayDates(env.NSE_HOLIDAYS));
  const capitalCeiling = envNumber("LIVE_TRADING_MAX_CAPITAL_RUPEES", 10_000);
  const riskCapital = Math.min(strategy.allocatedCapital, capitalCeiling);
  const decision = evaluateOrderRisk(intent, {
    riskCapital,
    dayPnl: strategyDayPnl,
    currentSymbolExposure: position.quantity * lastPrice,
    currentSymbolQuantity: position.quantity,
    ordersLastMinute,
    marketOpen: market.open,
  }, {
    ...defaultRiskLimits,
    maxDailyLossPct: strategy.maxDailyLossPct,
    maxPositionPct: strategy.maxPositionPct,
    maxOrdersPerMinute: strategy.maxOrdersPerMinute,
    maxOrderValueRupees: Math.min(envNumber("LIVE_TRADING_MAX_ORDER_RUPEES", 10_000), riskCapital),
    maxSignalAgeSeconds: envNumber("MAX_SIGNAL_AGE_SECONDS", 1_200),
    allowedExchanges: ["NSE"],
    killSwitch: strategy.killSwitch,
  });
  if (!decision.allowed) {
    await writeAuditEvent({ userId: intent.userId, action: "order.submit", subjectType: "strategy", subjectId: intent.strategyId, outcome: "blocked", metadata: { clientOrderId: intent.clientOrderId, code: decision.code } });
    return Response.json({ error: decision.reason, code: decision.code }, { status: 409 });
  }

  const id = crypto.randomUUID();
  await db.insert(tradeOrders).values({
    id,
    userId: intent.userId,
    strategyId: intent.strategyId,
    clientOrderId: intent.clientOrderId,
    symbol: intent.symbol,
    exchange: intent.exchange,
    side: intent.side,
    quantity: intent.quantity,
    orderType: intent.orderType,
    mode: intent.mode,
    status: "SUBMITTING",
  });
  try {
    if (intent.mode === "paper") {
      await db.update(tradeOrders).set({
        status: "COMPLETE",
        averagePrice: intent.estimatedPrice,
        filledQuantity: intent.quantity,
        updatedAt: new Date(),
      }).where(eq(tradeOrders.id, id));
    } else {
      const placed = await brokerSession!.client.placeOrder(brokerSession!.accessToken, {
        symbol: intent.symbol,
        exchange: intent.exchange,
        side: intent.side,
        quantity: intent.quantity,
        orderType: "LIMIT",
        product: "CNC",
        price: intent.estimatedPrice,
        tag: `qf_${intent.strategyId.slice(-12)}`,
      });
      await db.update(tradeOrders).set({ brokerOrderId: placed.orderId, status: "OPEN", updatedAt: new Date() }).where(eq(tradeOrders.id, id));
    }
    await writeAuditEvent({ userId: intent.userId, action: "order.submit", subjectType: "order", subjectId: id, outcome: "allowed", metadata: { clientOrderId: intent.clientOrderId, mode: intent.mode } });
    const [order] = await db.select().from(tradeOrders).where(eq(tradeOrders.id, id)).limit(1);
    return Response.json({ order }, { status: 201 });
  } catch (error) {
    await db.update(tradeOrders).set({ status: "REJECTED", errorCode: "BROKER_ERROR", statusMessage: error instanceof Error ? error.message : "Unknown broker error", updatedAt: new Date() }).where(eq(tradeOrders.id, id));
    await writeAuditEvent({ userId: intent.userId, action: "order.submit", subjectType: "order", subjectId: id, outcome: "failed", metadata: { error: error instanceof Error ? error.message : "Unknown broker error" } });
    return Response.json({ error: "Broker rejected or could not confirm the order", orderId: id }, { status: 502 });
  }
}
