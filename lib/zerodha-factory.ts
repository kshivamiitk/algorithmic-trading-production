import { requiredEnv, runtimeEnv } from "@/lib/runtime";
import { ZerodhaClient } from "@/lib/zerodha";

export function createZerodhaClient() {
  const env = runtimeEnv();
  return new ZerodhaClient(requiredEnv("KITE_API_KEY"), env.KITE_API_SECRET ?? "", {
    apiRoot: env.KITE_API_ROOT,
    relayUrl: env.KITE_RELAY_URL,
    relayToken: env.KITE_RELAY_TOKEN,
  });
}
