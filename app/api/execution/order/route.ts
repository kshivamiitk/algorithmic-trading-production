import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections, strategies, tradeOrders } from "@/db/schema";
import { writeAuditEvent } from "@/lib/audit";
import { decryptSecret } from "@/lib/crypto";
import { demoPortfolio, defaultRiskLimits } from "@/lib/domain";
import { verifyInternalSignature } from "@/lib/internal-auth";
import { evaluateOrderRisk } from "@/lib/risk";
import { isDemoMode, requiredEnv, runtimeEnv } from "@/lib/runtime";
import { ZerodhaClient } from "@/lib/zerodha";

type ExecutionIntent = {
  clientOrderId: string;
  userId: string;
  strategyId: string;
  symbol: string;
  exchange: string;
  side: "BUY" | "SELL";
  quantity: number;
  estimatedPrice: number;
  orderType?: "MARKET" | "LIMIT";
  mode: "paper" | "live";
};

function invalidIntent(payload: Partial<ExecutionIntent>) {
  return !payload.clientOrderId || !payload.userId || !payload.strategyId || !payload.symbol
    || !["BUY", "SELL"].includes(payload.side ?? "") || !["paper", "live"].includes(payload.mode ?? "")
    || !Number.isInteger(payload.quantity) || Number(payload.quantity) <= 0 || Number(payload.estimatedPrice) <= 0;
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!await verifyInternalSignature(rawBody, request)) {
    return Response.json({ error: "Invalid service signature" }, { status: 401 });
  }
  const intent = JSON.parse(rawBody) as ExecutionIntent;
  if (invalidIntent(intent)) return Response.json({ error: "Invalid order intent" }, { status: 400 });
  const db = getDb();
  const [duplicate] = await db.select().from(tradeOrders).where(eq(tradeOrders.clientOrderId, intent.clientOrderId)).limit(1);
  if (duplicate) return Response.json({ order: duplicate, duplicate: true });
  const [strategy] = await db.select().from(strategies).where(and(eq(strategies.id, intent.strategyId), eq(strategies.userId, intent.userId))).limit(1);
  if (!strategy || strategy.status !== "running" || strategy.mode !== intent.mode) {
    return Response.json({ error: "Strategy is not running in the requested mode" }, { status: 409 });
  }

  let portfolio = demoPortfolio;
  let brokerToken = "";
  let client: ZerodhaClient | null = null;
  if (intent.mode === "live") {
    if (runtimeEnv().LIVE_TRADING_ENABLED !== "true") return Response.json({ error: "Live trading is disabled" }, { status: 503 });
    const [connection] = await db.select().from(brokerConnections).where(and(
      eq(brokerConnections.userId, intent.userId), eq(brokerConnections.status, "connected"),
    )).limit(1);
    if (!connection?.encryptedAccessToken || !connection.tokenIv || (connection.accessTokenExpiresAt && connection.accessTokenExpiresAt <= new Date())) {
      return Response.json({ error: "A valid broker session is required" }, { status: 409 });
    }
    brokerToken = await decryptSecret(connection.encryptedAccessToken, connection.tokenIv, requiredEnv("TOKEN_ENCRYPTION_KEY"));
    client = new ZerodhaClient(requiredEnv("KITE_API_KEY"), requiredEnv("KITE_API_SECRET"), runtimeEnv().KITE_API_ROOT);
    portfolio = await client.getPortfolio(brokerToken);
  } else if (!isDemoMode()) {
    portfolio = { ...demoPortfolio, source: "demo" };
  }

  const oneMinuteAgo = new Date(Date.now() - 60_000);
  const [{ value: ordersLastMinute }] = await db.select({ value: count() }).from(tradeOrders).where(and(
    eq(tradeOrders.userId, intent.userId), gte(tradeOrders.createdAt, oneMinuteAgo),
  ));
  const currentExposure = portfolio.positions.filter((position) => position.symbol === intent.symbol)
    .reduce((total, position) => total + position.lastPrice * position.quantity, 0);
  const decision = evaluateOrderRisk(intent, {
    portfolioValue: portfolio.totalValue, dayPnl: portfolio.dayPnl, currentSymbolExposure: currentExposure,
    ordersLastMinute, marketOpen: true,
  }, {
    ...defaultRiskLimits,
    maxDailyLossPct: strategy.maxDailyLossPct,
    maxPositionPct: strategy.maxPositionPct,
    maxOrdersPerMinute: strategy.maxOrdersPerMinute,
    killSwitch: false,
  });
  if (!decision.allowed) {
    await writeAuditEvent({ userId: intent.userId, action: "order.submit", subjectType: "strategy", subjectId: intent.strategyId, outcome: "blocked", metadata: { clientOrderId: intent.clientOrderId, code: decision.code } });
    return Response.json({ error: decision.reason, code: decision.code }, { status: 409 });
  }

  const id = crypto.randomUUID();
  await db.insert(tradeOrders).values({
    id, userId: intent.userId, strategyId: intent.strategyId, clientOrderId: intent.clientOrderId,
    symbol: intent.symbol, exchange: intent.exchange, side: intent.side, quantity: intent.quantity,
    orderType: intent.orderType ?? "MARKET", mode: intent.mode, status: "SUBMITTING",
  });
  try {
    if (intent.mode === "paper") {
      await db.update(tradeOrders).set({ status: "COMPLETE", averagePrice: intent.estimatedPrice, updatedAt: new Date() }).where(eq(tradeOrders.id, id));
    } else {
      const placed = await client!.placeOrder(brokerToken, {
        symbol: intent.symbol, exchange: intent.exchange, side: intent.side, quantity: intent.quantity,
        orderType: intent.orderType ?? "MARKET", price: intent.orderType === "LIMIT" ? intent.estimatedPrice : undefined,
        tag: `qf_${intent.strategyId.slice(-12)}`,
      });
      await db.update(tradeOrders).set({ brokerOrderId: placed.orderId, status: "OPEN", updatedAt: new Date() }).where(eq(tradeOrders.id, id));
    }
    await writeAuditEvent({ userId: intent.userId, action: "order.submit", subjectType: "order", subjectId: id, outcome: "allowed", metadata: { clientOrderId: intent.clientOrderId, mode: intent.mode } });
    const [order] = await db.select().from(tradeOrders).where(eq(tradeOrders.id, id)).limit(1);
    return Response.json({ order }, { status: 201 });
  } catch (error) {
    await db.update(tradeOrders).set({ status: "REJECTED", errorCode: "BROKER_ERROR", updatedAt: new Date() }).where(eq(tradeOrders.id, id));
    await writeAuditEvent({ userId: intent.userId, action: "order.submit", subjectType: "order", subjectId: id, outcome: "failed", metadata: { error: error instanceof Error ? error.message : "Unknown broker error" } });
    return Response.json({ error: "Broker rejected or could not confirm the order", orderId: id }, { status: 502 });
  }
}
