import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { tradeOrders } from "@/db/schema";
import type { ZerodhaClient } from "@/lib/zerodha";

const PENDING_STATUSES = ["SUBMITTING", "OPEN", "UPDATE", "TRIGGER PENDING", "VALIDATION PENDING", "PUT ORDER REQ RECEIVED", "CANCEL_REQUESTED"];

function normaliseStatus(status: string) {
  if (status === "COMPLETE" || status === "REJECTED" || status === "CANCELLED") return status;
  return "OPEN";
}

export async function reconcileOpenOrders(input: {
  userId: string;
  client: ZerodhaClient;
  accessToken: string;
  strategyId?: string;
}) {
  const db = getDb();
  const clauses = [eq(tradeOrders.userId, input.userId), eq(tradeOrders.mode, "live"), inArray(tradeOrders.status, PENDING_STATUSES)];
  if (input.strategyId) clauses.push(eq(tradeOrders.strategyId, input.strategyId));
  const pending = await db.select().from(tradeOrders).where(and(...clauses));
  for (const order of pending) {
    if (!order.brokerOrderId) continue;
    const history = await input.client.getOrderHistory(input.accessToken, order.brokerOrderId);
    const latest = history.at(-1);
    if (!latest) continue;
    await db.update(tradeOrders).set({
      status: normaliseStatus(latest.status),
      averagePrice: Number(latest.average_price || order.averagePrice || 0) || null,
      filledQuantity: Number(latest.filled_quantity || 0),
      statusMessage: latest.status_message ?? null,
      errorCode: latest.status === "REJECTED" ? "BROKER_REJECTED" : null,
      updatedAt: new Date(),
    }).where(eq(tradeOrders.id, order.id));
  }
  return pending.length;
}

export async function getStrategyPosition(strategyId: string, mode: "paper" | "live", symbol: string) {
  const rows = await getDb().select().from(tradeOrders).where(and(
    eq(tradeOrders.strategyId, strategyId),
    eq(tradeOrders.mode, mode),
    eq(tradeOrders.symbol, symbol),
  )).orderBy(asc(tradeOrders.createdAt));
  let quantity = 0;
  let cost = 0;
  for (const order of rows) {
    const filled = order.mode === "paper" && order.status === "COMPLETE" ? order.quantity : order.filledQuantity;
    if (filled <= 0) continue;
    const price = order.averagePrice ?? 0;
    if (order.side === "BUY") {
      quantity += filled;
      cost += filled * price;
    } else {
      const sold = Math.min(quantity, filled);
      const averageCost = quantity > 0 ? cost / quantity : 0;
      quantity -= sold;
      cost = Math.max(0, cost - sold * averageCost);
    }
  }
  return { quantity, averagePrice: quantity > 0 ? cost / quantity : 0 };
}

export async function hasPendingStrategyOrder(strategyId: string) {
  const [pending] = await getDb().select({ id: tradeOrders.id }).from(tradeOrders).where(and(
    eq(tradeOrders.strategyId, strategyId),
    inArray(tradeOrders.status, PENDING_STATUSES),
  )).limit(1);
  return Boolean(pending);
}

export { PENDING_STATUSES };
