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
  TOKEN_ENCRYPTION_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_PLAN_ID?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  LIVE_TRADING_ENABLED?: string;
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
