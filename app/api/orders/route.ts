import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { tradeOrders } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { getValidBrokerSession } from "@/lib/broker-session";
import { reconcileOpenOrders } from "@/lib/order-ledger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const session = await getValidBrokerSession(user.id);
    if (session) {
      await reconcileOpenOrders({ userId: user.id, client: session.client, accessToken: session.accessToken });
    }
    const orders = await getDb().select().from(tradeOrders).where(eq(tradeOrders.userId, user.id)).orderBy(desc(tradeOrders.createdAt)).limit(100);
    return Response.json({ orders }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
