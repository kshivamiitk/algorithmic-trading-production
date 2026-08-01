import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { demoPortfolio } from "@/lib/domain";
import { isDemoMode, requiredEnv, runtimeEnv } from "@/lib/runtime";
import { ZerodhaClient } from "@/lib/zerodha";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAppUser();
    if (isDemoMode()) return Response.json({ portfolio: demoPortfolio }, { headers: { "Cache-Control": "no-store" } });
    await ensureUser(user);
    const [connection] = await getDb().select().from(brokerConnections).where(and(
      eq(brokerConnections.userId, user.id), eq(brokerConnections.broker, "zerodha"),
    )).limit(1);
    if (!connection?.encryptedAccessToken || !connection.tokenIv || connection.status !== "connected") {
      return Response.json({ error: "Connect Zerodha to load the portfolio" }, { status: 409 });
    }
    if (connection.accessTokenExpiresAt && connection.accessTokenExpiresAt <= new Date()) {
      await getDb().update(brokerConnections).set({ status: "expired", updatedAt: new Date() }).where(eq(brokerConnections.id, connection.id));
      return Response.json({ error: "Your Zerodha session expired. Reconnect to continue." }, { status: 401 });
    }
    const token = await decryptSecret(connection.encryptedAccessToken, connection.tokenIv, requiredEnv("TOKEN_ENCRYPTION_KEY"));
    const env = runtimeEnv();
    const client = new ZerodhaClient(requiredEnv("KITE_API_KEY"), requiredEnv("KITE_API_SECRET"), env.KITE_API_ROOT);
    const portfolio = await client.getPortfolio(token);
    await getDb().update(brokerConnections).set({ lastSyncedAt: new Date(), updatedAt: new Date() }).where(eq(brokerConnections.id, connection.id));
    return Response.json({ portfolio }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
