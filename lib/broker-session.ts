import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { requiredEnv } from "@/lib/runtime";
import { createZerodhaClient } from "@/lib/zerodha-factory";

export async function getValidBrokerSession(userId: string) {
  const db = getDb();
  const [connection] = await db.select().from(brokerConnections).where(and(
    eq(brokerConnections.userId, userId),
    eq(brokerConnections.broker, "zerodha"),
  )).limit(1);
  if (!connection?.encryptedAccessToken || !connection.tokenIv || connection.status !== "connected") return null;
  if (connection.accessTokenExpiresAt && connection.accessTokenExpiresAt <= new Date()) {
    await db.update(brokerConnections).set({ status: "expired", updatedAt: new Date() }).where(eq(brokerConnections.id, connection.id));
    return null;
  }
  try {
    const accessToken = await decryptSecret(connection.encryptedAccessToken, connection.tokenIv, requiredEnv("TOKEN_ENCRYPTION_KEY"));
    return { connection, accessToken, client: createZerodhaClient() };
  } catch {
    await db.update(brokerConnections).set({ status: "expired", updatedAt: new Date() }).where(eq(brokerConnections.id, connection.id));
    return null;
  }
}
