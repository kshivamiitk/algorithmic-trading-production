import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscriptions } from "@/db/schema";
import { apiError, requireAppUser } from "@/lib/auth";
import { verifyRazorpaySubscriptionPayment } from "@/lib/razorpay";
import { requiredEnv } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    const payload = await request.json() as { paymentId?: string; subscriptionId?: string; signature?: string };
    if (!payload.paymentId || !payload.subscriptionId || !payload.signature) {
      return Response.json({ error: "Incomplete payment result" }, { status: 400 });
    }
    const [subscription] = await getDb().select().from(subscriptions).where(and(
      eq(subscriptions.userId, user.id), eq(subscriptions.providerSubscriptionId, payload.subscriptionId),
    )).limit(1);
    if (!subscription) return Response.json({ error: "Subscription not found" }, { status: 404 });
    const verified = await verifyRazorpaySubscriptionPayment({
      paymentId: payload.paymentId, subscriptionId: payload.subscriptionId,
      signature: payload.signature, keySecret: requiredEnv("RAZORPAY_KEY_SECRET"),
    });
    if (!verified) return Response.json({ error: "Invalid checkout signature" }, { status: 401 });
    await getDb().update(subscriptions).set({ status: "authenticated", updatedAt: new Date() }).where(eq(subscriptions.id, subscription.id));
    return Response.json({ verified: true, message: "Payment authenticated; awaiting subscription webhook" });
  } catch (error) {
    return apiError(error);
  }
}
