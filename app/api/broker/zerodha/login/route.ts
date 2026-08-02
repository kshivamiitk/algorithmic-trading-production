import { apiError, requireAppUser } from "@/lib/auth";
import { createZerodhaClient } from "@/lib/zerodha-factory";

export async function GET() {
  try {
    await requireAppUser();
    const state = crypto.randomUUID().replaceAll("-", "");
    const client = createZerodhaClient();
    const response = Response.redirect(client.loginUrl({ state }), 302);
    response.headers.append("Set-Cookie", `qf_kite_state=${state}; Path=/api/broker/zerodha; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiError(error);
  }
}
