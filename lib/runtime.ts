import { getRequestExecutionContext } from "vinext/shims/request-context";

export type RuntimeEnv = {
  DB?: D1Database;
  APP_ORIGIN?: string;
  DEMO_MODE?: string;
  DEMO_USER_EMAIL?: string;
  KITE_API_KEY?: string;
  KITE_API_SECRET?: string;
  KITE_API_ROOT?: string;
  KITE_LOGIN_ROOT?: string;
  KITE_RELAY_URL?: string;
  KITE_RELAY_TOKEN?: string;
  KITE_STATIC_IP_CONFIRMED?: string;
  KITE_RETAIL_ALGO_APPROVED?: string;
  KITE_INSTRUMENT_TOKEN?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_PLAN_ID?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  BILLING_REQUIRED?: string;
  LIVE_TRADING_ENABLED?: string;
  LIVE_TRADING_PILOT_ACKNOWLEDGED?: string;
  PAPER_SOAK_CONFIRMED?: string;
  LIVE_TRADING_MAX_CAPITAL_RUPEES?: string;
  LIVE_TRADING_MAX_ORDER_RUPEES?: string;
  MAX_SIGNAL_AGE_SECONDS?: string;
  NSE_HOLIDAYS?: string;
  EXECUTION_ENGINE_URL?: string;
  EXECUTION_ENGINE_TOKEN?: string;
};

export function runtimeEnv(): RuntimeEnv {
  const context = getRequestExecutionContext() as ({ env?: RuntimeEnv } | null);
  return context?.env ?? {};
}

export function isDemoMode() {
  return runtimeEnv().DEMO_MODE !== "false";
}

export function requiredEnv<K extends keyof RuntimeEnv>(key: K): NonNullable<RuntimeEnv[K]> {
  const value = runtimeEnv()[key];
  if (!value) throw new Error(`Missing required environment variable: ${String(key)}`);
  return value as NonNullable<RuntimeEnv[K]>;
}

export function envNumber(key: keyof RuntimeEnv, fallback: number) {
  const raw = runtimeEnv()[key];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}
