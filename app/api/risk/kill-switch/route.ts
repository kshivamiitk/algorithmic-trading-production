import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { strategies, tradeOrders } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { getValidBrokerSession } from "@/lib/broker-session";
import { PENDING_STATUSES } from "@/lib/order-ledger";
import { PRIMARY_STRATEGY_ID } from "@/lib/strategy";

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const payload = await request.json() as { action?: "activate" | "reset"; confirmation?: string };
    if (payload.action === "reset") {
      if (payload.confirmation !== "RESET KILL SWITCH") return Response.json({ error: "Type RESET KILL SWITCH to confirm" }, { status: 400 });
      await getDb().update(strategies).set({ killSwitch: false, status: "paused", updatedAt: new Date() }).where(eq(strategies.userId, user.id));
      await writeAuditEvent({ userId: user.id, action: "risk.kill_switch.reset", subjectType: "strategy", subjectId: PRIMARY_STRATEGY_ID, outcome: "allowed" });
      return Response.json({ active: false, strategyStatus: "paused" });
    }
    if (payload.action !== "activate") return Response.json({ error: "Unsupported kill-switch action" }, { status: 400 });

    await getDb().update(strategies).set({ killSwitch: true, status: "paused", updatedAt: new Date() }).where(eq(strategies.userId, user.id));
    const pending = await getDb().select().from(tradeOrders).where(and(
      eq(tradeOrders.userId, user.id),
      eq(tradeOrders.mode, "live"),
      inArray(tradeOrders.status, PENDING_STATUSES),
    ));
    const session = await getValidBrokerSession(user.id);
    let cancellationRequests = 0;
    if (session) {
      for (const order of pending) {
        if (!order.brokerOrderId) continue;
        try {
          await session.client.cancelOrder(session.accessToken, order.brokerOrderId);
          await getDb().update(tradeOrders).set({ status: "CANCEL_REQUESTED", updatedAt: new Date() }).where(eq(tradeOrders.id, order.id));
          cancellationRequests += 1;
        } catch {
          // The order may already be terminal; reconciliation will resolve it.
        }
      }
    }
    await writeAuditEvent({ userId: user.id, action: "risk.kill_switch.activate", subjectType: "strategy", subjectId: PRIMARY_STRATEGY_ID, outcome: "allowed", metadata: { pendingOrders: pending.length, cancellationRequests } });
    return Response.json({ active: true, strategyStatus: "paused", pendingOrders: pending.length, cancellationRequests });
  } catch (error) {
    return apiError(error);
  }
}
