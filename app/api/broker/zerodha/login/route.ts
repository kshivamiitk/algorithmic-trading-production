import { apiError, requireAppUser } from "@/lib/auth";
import { requiredEnv, runtimeEnv } from "@/lib/runtime";
import { ZerodhaClient } from "@/lib/zerodha";

export async function GET() {
  try {
    await requireAppUser();
    const state = crypto.randomUUID().replaceAll("-", "");
    const env = runtimeEnv();
    const client = new ZerodhaClient(requiredEnv("KITE_API_KEY"), requiredEnv("KITE_API_SECRET"), env.KITE_API_ROOT);
    const response = Response.redirect(client.loginUrl({ state }), 302);
    response.headers.append("Set-Cookie", `qf_kite_state=${state}; Path=/api/broker/zerodha; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiError(error);
  }
}
