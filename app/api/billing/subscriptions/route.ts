import { getDb } from "@/db";
import { subscriptions } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { createRazorpaySubscription } from "@/lib/razorpay";
import { requiredEnv } from "@/lib/runtime";

export async function POST() {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const created = await createRazorpaySubscription({
      keyId: requiredEnv("RAZORPAY_KEY_ID"), keySecret: requiredEnv("RAZORPAY_KEY_SECRET"),
      planId: requiredEnv("RAZORPAY_PLAN_ID"), userId: user.id, email: user.email,
    });
    const providerSubscriptionId = String(created.id);
    await getDb().insert(subscriptions).values({
      id: crypto.randomUUID(), userId: user.id, providerSubscriptionId,
      plan: "pro-monthly", status: String(created.status ?? "created"),
    });
    return Response.json({ subscription: { id: providerSubscriptionId, status: created.status, keyId: requiredEnv("RAZORPAY_KEY_ID") } }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
