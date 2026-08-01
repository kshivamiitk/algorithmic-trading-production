import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { brokerConnections } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { encryptSecret, timingSafeEqualHex } from "@/lib/crypto";
import { requiredEnv, runtimeEnv } from "@/lib/runtime";
import { ZerodhaClient } from "@/lib/zerodha";

function readCookie(request: Request, name: string) {
  return request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
}

function nextSixAmIst() {
  const now = new Date();
  const istNow = new Date(now.getTime() + 330 * 60_000);
  const expiryIst = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 6, 0, 0));
  if (expiryIst <= istNow) expiryIst.setUTCDate(expiryIst.getUTCDate() + 1);
  return new Date(expiryIst.getTime() - 330 * 60_000);
}

export async function GET(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const url = new URL(request.url);
    const requestToken = url.searchParams.get("request_token") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const expectedState = readCookie(request, "qf_kite_state");
    if (!requestToken || !state || !timingSafeEqualHex(state, expectedState)) {
      return Response.json({ error: "Invalid or expired broker connection attempt" }, { status: 400 });
    }
    const env = runtimeEnv();
    const client = new ZerodhaClient(requiredEnv("KITE_API_KEY"), requiredEnv("KITE_API_SECRET"), env.KITE_API_ROOT);
    const session = await client.exchangeRequestToken(requestToken);
    const encrypted = await encryptSecret(session.access_token, requiredEnv("TOKEN_ENCRYPTION_KEY"));
    const db = getDb();
    const [existing] = await db.select({ id: brokerConnections.id }).from(brokerConnections).where(and(
      eq(brokerConnections.userId, user.id), eq(brokerConnections.broker, "zerodha"),
    )).limit(1);
    const values = {
      userId: user.id, broker: "zerodha", brokerUserId: session.user_id,
      encryptedAccessToken: encrypted.ciphertext, tokenIv: encrypted.iv,
      accessTokenExpiresAt: nextSixAmIst(), status: "connected" as const,
      lastSyncedAt: new Date(), updatedAt: new Date(),
    };
    if (existing) await db.update(brokerConnections).set(values).where(eq(brokerConnections.id, existing.id));
    else await db.insert(brokerConnections).values({ id: crypto.randomUUID(), ...values });
    const response = Response.redirect(new URL("/?broker=connected", request.url), 302);
    response.headers.append("Set-Cookie", "qf_kite_state=; Path=/api/broker/zerodha; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
    return response;
  } catch (error) {
    return apiError(error);
  }
}
