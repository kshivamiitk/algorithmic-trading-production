import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { getLiveReadiness } from "@/lib/live-readiness";
import { nseCashMarketState, parseHolidayDates } from "@/lib/market-hours";
import { getStrategyPosition } from "@/lib/order-ledger";
import { runtimeEnv } from "@/lib/runtime";
import { ensurePrimaryStrategy } from "@/lib/strategy";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const strategy = await ensurePrimaryStrategy(user.id);
    const readiness = await getLiveReadiness(user.id, strategy.id, { requireConfirmation: false });
    const [broker] = await getDb().select({
      status: brokerConnections.status,
      brokerUserId: brokerConnections.brokerUserId,
      expiresAt: brokerConnections.accessTokenExpiresAt,
      lastSyncedAt: brokerConnections.lastSyncedAt,
    }).from(brokerConnections).where(eq(brokerConnections.userId, user.id)).limit(1);
    const position = await getStrategyPosition(strategy.id, strategy.mode, strategy.symbol);
    const market = nseCashMarketState(new Date(), parseHolidayDates(runtimeEnv().NSE_HOLIDAYS));
    return Response.json({ user: { id: user.id, email: user.email }, strategy, readiness, broker: broker ?? null, position, market }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
