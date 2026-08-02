import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { getValidBrokerSession } from "@/lib/broker-session";
import { demoPortfolio } from "@/lib/domain";
import { isDemoMode } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAppUser();
    if (isDemoMode()) return Response.json({ portfolio: demoPortfolio }, { headers: { "Cache-Control": "no-store" } });
    await ensureUser(user);
    const session = await getValidBrokerSession(user.id);
    if (!session) {
      return Response.json({ error: "Connect Zerodha to load the portfolio" }, { status: 409 });
    }
    const portfolio = await session.client.getPortfolio(session.accessToken);
    await getDb().update(brokerConnections).set({ lastSyncedAt: new Date(), updatedAt: new Date() }).where(eq(brokerConnections.id, session.connection.id));
    return Response.json({ portfolio }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
