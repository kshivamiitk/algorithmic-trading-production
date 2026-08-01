import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections, strategies, subscriptions } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canEnableLiveTrading } from "@/lib/risk";
import { runtimeEnv } from "@/lib/runtime";

type Action = "pause" | "resume" | "enable_live" | "return_to_paper";

async function ensureDemoStrategy(userId: string) {
  const db = getDb();
  const [existing] = await db.select().from(strategies).where(and(eq(strategies.userId, userId), eq(strategies.id, "strat_nifty_momentum_v2"))).limit(1);
  if (existing) return existing;
  await db.insert(strategies).values({
    id: "strat_nifty_momentum_v2", userId, name: "Nifty Momentum v2",
    description: "Long-only momentum with volatility targeting and fixed portfolio risk limits.",
    symbol: "NIFTYBEES", mode: "paper", status: "running", allocatedCapital: 300000,
    paperTrades: 48, paperWinRate: 0.625, paperPnl: 8420,
  });
  return (await db.select().from(strategies).where(eq(strategies.id, "strat_nifty_momentum_v2")).limit(1))[0];
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const payload = await request.json() as { strategyId?: string; action?: Action; confirmation?: string };
    if (!payload.action || !["pause", "resume", "enable_live", "return_to_paper"].includes(payload.action)) {
      return Response.json({ error: "Unsupported action" }, { status: 400 });
    }
    const strategy = await ensureDemoStrategy(user.id);
    if (!strategy || (payload.strategyId && payload.strategyId !== strategy.id)) return Response.json({ error: "Strategy not found" }, { status: 404 });
    const db = getDb();

    if (payload.action === "enable_live") {
      const [broker] = await db.select().from(brokerConnections).where(and(eq(brokerConnections.userId, user.id), eq(brokerConnections.status, "connected"))).limit(1);
      const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id)).orderBy(desc(subscriptions.createdAt)).limit(1);
      const decision = canEnableLiveTrading({
        environmentEnabled: runtimeEnv().LIVE_TRADING_ENABLED === "true",
        brokerConnected: Boolean(broker && (!broker.accessTokenExpiresAt || broker.accessTokenExpiresAt > new Date())),
        subscriptionActive: subscription?.status === "active",
        paperTrades: strategy.paperTrades,
        paperWinRate: strategy.paperWinRate,
        confirmation: payload.confirmation ?? "",
      });
      if (!decision.allowed) {
        await writeAuditEvent({ userId: user.id, action: "strategy.enable_live", subjectType: "strategy", subjectId: strategy.id, outcome: "blocked", metadata: { blockers: decision.blockers } });
        return Response.json({ error: "Live trading requirements are not satisfied", blockers: decision.blockers }, { status: 409 });
      }
      await db.update(strategies).set({ mode: "live", status: "running", approvedAt: new Date(), updatedAt: new Date() }).where(eq(strategies.id, strategy.id));
    } else {
      const updates = payload.action === "pause" ? { status: "paused" as const }
        : payload.action === "resume" ? { status: "running" as const }
        : { mode: "paper" as const, status: "running" as const, approvedAt: null };
      await db.update(strategies).set({ ...updates, updatedAt: new Date() }).where(eq(strategies.id, strategy.id));
    }

    await writeAuditEvent({ userId: user.id, action: `strategy.${payload.action}`, subjectType: "strategy", subjectId: strategy.id, outcome: "allowed" });
    return Response.json({ strategy: { id: strategy.id, action: payload.action, updated: true } });
  } catch (error) {
    return apiError(error);
  }
}
