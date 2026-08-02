import { hmacSha256Hex } from "@/lib/crypto";

type RelayEnvelope<T> = { ok: true; data: T } | { ok: false; error: string };

export class KiteRelayClient {
  constructor(private readonly baseUrl: string, private readonly sharedSecret: string) {}

  async call<T>(path: string, payload: Record<string, unknown>): Promise<T> {
    const raw = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const requestId = crypto.randomUUID();
    const signature = await hmacSha256Hex(`${timestamp}.${requestId}.${raw}`, this.sharedSecret);
    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-QF-Timestamp": timestamp,
        "X-QF-Request-Id": requestId,
        "X-QF-Signature": signature,
      },
      body: raw,
    });
    const envelope = await response.json() as RelayEnvelope<T>;
    if (!response.ok || !envelope.ok) {
      throw new Error(envelope.ok ? `Kite relay failed with ${response.status}` : envelope.error);
    }
    return envelope.data;
  }
}
