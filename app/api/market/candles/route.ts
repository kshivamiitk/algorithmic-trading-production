import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { strategies } from "@/db/schema";
import { getValidBrokerSession } from "@/lib/broker-session";
import { verifyInternalSignature } from "@/lib/internal-auth";
import { formatIstDateTime } from "@/lib/market-hours";
import { getStrategyPosition, reconcileOpenOrders } from "@/lib/order-ledger";
import { requiredEnv } from "@/lib/runtime";

const ALLOWED_INTERVALS = new Set(["minute", "3minute", "5minute", "10minute", "15minute", "30minute", "60minute", "day"]);

type MarketRequest = {
  userId: string;
  strategyId: string;
  mode: "paper" | "live";
  interval?: string;
  lookbackDays?: number;
};

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!await verifyInternalSignature(rawBody, request)) return Response.json({ error: "Invalid service signature" }, { status: 401 });
  let payload: MarketRequest;
  try {
    payload = JSON.parse(rawBody) as MarketRequest;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const interval = payload.interval ?? "15minute";
  const lookbackDays = Number(payload.lookbackDays ?? 30);
  if (!payload.userId || !payload.strategyId || !["paper", "live"].includes(payload.mode) || !ALLOWED_INTERVALS.has(interval)
    || !Number.isInteger(lookbackDays) || lookbackDays < 1 || lookbackDays > 90) {
    return Response.json({ error: "Invalid market-data request" }, { status: 400 });
  }
  const [strategy] = await getDb().select().from(strategies).where(and(
    eq(strategies.id, payload.strategyId),
    eq(strategies.userId, payload.userId),
  )).limit(1);
  if (!strategy || strategy.status !== "running" || strategy.mode !== payload.mode || strategy.killSwitch) {
    return Response.json({ error: "Strategy is not running in the requested mode" }, { status: 409 });
  }
  const session = await getValidBrokerSession(payload.userId);
  if (!session) return Response.json({ error: "A valid broker session is required for Kite market data" }, { status: 409 });
  if (payload.mode === "live") {
    await reconcileOpenOrders({ userId: payload.userId, strategyId: payload.strategyId, client: session.client, accessToken: session.accessToken });
  }
  const to = new Date();
  const from = new Date(to.getTime() - lookbackDays * 86_400_000);
  const candles = await session.client.getHistoricalCandles(session.accessToken, {
    instrumentToken: requiredEnv("KITE_INSTRUMENT_TOKEN"),
    interval,
    from: formatIstDateTime(from),
    to: formatIstDateTime(to),
  });
  const position = await getStrategyPosition(strategy.id, strategy.mode, strategy.symbol);
  return Response.json({ candles, positionQuantity: position.quantity, strategy: { symbol: strategy.symbol, allocationRupees: strategy.allocatedCapital } }, { headers: { "Cache-Control": "private, no-store" } });
}
