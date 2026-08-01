import { runtimeEnv } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = runtimeEnv();
  return Response.json({
    status: "ok",
    service: "quantflow-dashboard",
    time: new Date().toISOString(),
    checks: {
      database: Boolean(env.DB),
      brokerConfigured: Boolean(env.KITE_API_KEY && env.KITE_API_SECRET),
      billingConfigured: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_PLAN_ID),
      liveTradingEnabled: env.LIVE_TRADING_ENABLED === "true",
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
