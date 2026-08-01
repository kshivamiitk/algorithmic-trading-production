import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/crypto";

export async function verifyRazorpayWebhook(rawBody: string, signature: string, secret: string) {
  const expected = await hmacSha256Hex(rawBody, secret);
  return timingSafeEqualHex(expected, signature);
}

export async function verifyRazorpaySubscriptionPayment(input: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
  keySecret: string;
}) {
  const expected = await hmacSha256Hex(`${input.paymentId}|${input.subscriptionId}`, input.keySecret);
  return timingSafeEqualHex(expected, input.signature);
}

export async function createRazorpaySubscription(input: {
  keyId: string;
  keySecret: string;
  planId: string;
  totalCount?: number;
  userId: string;
  email: string;
}) {
  const credentials = btoa(`${input.keyId}:${input.keySecret}`);
  const response = await fetch("https://api.razorpay.com/v1/subscriptions", {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      plan_id: input.planId,
      total_count: input.totalCount ?? 12,
      quantity: 1,
      customer_notify: 1,
      notes: { quantflow_user_id: input.userId, email: input.email },
    }),
  });
  const payload = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(String(payload.error ?? "Razorpay subscription creation failed"));
  return payload;
}
