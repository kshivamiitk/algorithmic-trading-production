import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscriptions, webhookEvents } from "@/db/schema";
import { sha256Hex } from "@/lib/crypto";
import { verifyRazorpayWebhook } from "@/lib/razorpay";
import { requiredEnv } from "@/lib/runtime";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!await verifyRazorpayWebhook(rawBody, signature, requiredEnv("RAZORPAY_WEBHOOK_SECRET"))) {
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }
  const eventId = request.headers.get("x-razorpay-event-id") ?? await sha256Hex(rawBody);
  const payloadHash = await sha256Hex(rawBody);
  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const eventType = String(payload.event ?? "unknown");
  const db = getDb();
  const [duplicate] = await db.select({ eventId: webhookEvents.eventId }).from(webhookEvents).where(eq(webhookEvents.eventId, eventId)).limit(1);
  if (duplicate) return Response.json({ received: true, duplicate: true });
  await db.insert(webhookEvents).values({ eventId, provider: "razorpay", eventType, payloadHash });

  const nested = payload.payload as { subscription?: { entity?: Record<string, unknown> } } | undefined;
  const entity = nested?.subscription?.entity;
  const subscriptionId = entity?.id ? String(entity.id) : "";
  if (subscriptionId) {
    await db.update(subscriptions).set({
      status: String(entity?.status ?? eventType.replace("subscription.", "")),
      currentPeriodEnd: entity?.current_end ? new Date(Number(entity.current_end) * 1000) : null,
      updatedAt: new Date(),
    }).where(eq(subscriptions.providerSubscriptionId, subscriptionId));
  }
  return Response.json({ received: true });
}
