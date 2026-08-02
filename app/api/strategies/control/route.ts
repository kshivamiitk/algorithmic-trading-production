import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { strategies } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { getLiveReadiness } from "@/lib/live-readiness";
import { envNumber } from "@/lib/runtime";
import { ensurePrimaryStrategy } from "@/lib/strategy";

type Action = "pause" | "resume" | "enable_live" | "return_to_paper";

export async function GET() {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    return Response.json({ strategy: await ensurePrimaryStrategy(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const strategy = await ensurePrimaryStrategy(user.id);
    if (strategy.mode === "live") return Response.json({ error: "Return the strategy to paper mode before editing limits" }, { status: 409 });
    const payload = await request.json() as {
      allocatedCapital?: number;
      maxDailyLossPct?: number;
      maxPositionPct?: number;
      maxOrdersPerMinute?: number;
    };
    const ceiling = envNumber("LIVE_TRADING_MAX_CAPITAL_RUPEES", 10_000);
    const allocatedCapital = Number(payload.allocatedCapital);
    const maxDailyLossPct = Number(payload.maxDailyLossPct);
    const maxPositionPct = Number(payload.maxPositionPct);
    const maxOrdersPerMinute = Number(payload.maxOrdersPerMinute);
    if (!Number.isFinite(allocatedCapital) || allocatedCapital < 1 || allocatedCapital > ceiling) {
      return Response.json({ error: `Allocation must be between ₹1 and ₹${ceiling}` }, { status: 400 });
    }
    if (!Number.isFinite(maxDailyLossPct) || maxDailyLossPct < 0.1 || maxDailyLossPct > 5) {
      return Response.json({ error: "Maximum daily loss must be between 0.1% and 5%" }, { status: 400 });
    }
    if (!Number.isFinite(maxPositionPct) || maxPositionPct < 1 || maxPositionPct > 100) {
      return Response.json({ error: "Maximum position must be between 1% and 100%" }, { status: 400 });
    }
    if (!Number.isInteger(maxOrdersPerMinute) || maxOrdersPerMinute < 1 || maxOrdersPerMinute > 5) {
      return Response.json({ error: "Orders per minute must be an integer between 1 and 5" }, { status: 400 });
    }
    await getDb().update(strategies).set({
      allocatedCapital,
      maxDailyLossPct,
      maxPositionPct,
      maxOrdersPerMinute,
      updatedAt: new Date(),
    }).where(eq(strategies.id, strategy.id));
    await writeAuditEvent({ userId: user.id, action: "strategy.configure", subjectType: "strategy", subjectId: strategy.id, outcome: "allowed", metadata: { allocatedCapital, maxDailyLossPct, maxPositionPct, maxOrdersPerMinute } });
    return Response.json({ strategy: { ...strategy, allocatedCapital, maxDailyLossPct, maxPositionPct, maxOrdersPerMinute } });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const payload = await request.json() as { strategyId?: string; action?: Action; confirmation?: string };
    if (!payload.action || !["pause", "resume", "enable_live", "return_to_paper"].includes(payload.action)) {
      return Response.json({ error: "Unsupported action" }, { status: 400 });
    }
    const strategy = await ensurePrimaryStrategy(user.id);
    if (payload.strategyId && payload.strategyId !== strategy.id) return Response.json({ error: "Strategy not found" }, { status: 404 });
    const db = getDb();

    if (payload.action === "enable_live") {
      const readiness = await getLiveReadiness(user.id, strategy.id, { confirmation: payload.confirmation });
      if (!readiness.allowed) {
        await writeAuditEvent({ userId: user.id, action: "strategy.enable_live", subjectType: "strategy", subjectId: strategy.id, outcome: "blocked", metadata: { blockers: readiness.blockers } });
        return Response.json({ error: "Live trading requirements are not satisfied", blockers: readiness.blockers }, { status: 409 });
      }
      await db.update(strategies).set({ mode: "live", status: "running", approvedAt: new Date(), updatedAt: new Date() }).where(eq(strategies.id, strategy.id));
    } else if (payload.action === "resume") {
      if (strategy.killSwitch) return Response.json({ error: "Reset the kill switch before resuming" }, { status: 409 });
      if (strategy.mode === "live") {
        const readiness = await getLiveReadiness(user.id, strategy.id, { requireConfirmation: false });
        if (!readiness.allowed) return Response.json({ error: "Live readiness has changed", blockers: readiness.blockers }, { status: 409 });
      }
      await db.update(strategies).set({ status: "running", updatedAt: new Date() }).where(eq(strategies.id, strategy.id));
    } else {
      const updates = payload.action === "pause"
        ? { status: "paused" as const }
        : { mode: "paper" as const, status: "paused" as const, approvedAt: null };
      await db.update(strategies).set({ ...updates, updatedAt: new Date() }).where(eq(strategies.id, strategy.id));
    }

    await writeAuditEvent({ userId: user.id, action: `strategy.${payload.action}`, subjectType: "strategy", subjectId: strategy.id, outcome: "allowed" });
    return Response.json({ strategy: { id: strategy.id, action: payload.action, updated: true } });
  } catch (error) {
    return apiError(error);
  }
}
