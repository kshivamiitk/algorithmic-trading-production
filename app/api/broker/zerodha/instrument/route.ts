import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import { getValidBrokerSession } from "@/lib/broker-session";

export async function GET(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const url = new URL(request.url);
    const exchange = (url.searchParams.get("exchange") ?? "NSE").toUpperCase();
    const symbol = (url.searchParams.get("symbol") ?? "NIFTYBEES").toUpperCase();
    if (!/^[A-Z]+$/.test(exchange) || !/^[A-Z0-9-]+$/.test(symbol)) return Response.json({ error: "Invalid instrument" }, { status: 400 });
    const session = await getValidBrokerSession(user.id);
    if (!session) return Response.json({ error: "Connect Zerodha before resolving instruments" }, { status: 409 });
    const instrument = await session.client.findInstrument(session.accessToken, exchange, symbol);
    return Response.json({ instrument }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
