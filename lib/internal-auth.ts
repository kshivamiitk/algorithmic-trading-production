import { hmacSha256Hex, timingSafeEqualHex } from "@/lib/crypto";
import { requiredEnv } from "@/lib/runtime";

export async function verifyInternalSignature(rawBody: string, request: Request) {
  const timestamp = request.headers.get("x-qf-timestamp") ?? "";
  const signature = request.headers.get("x-qf-signature") ?? "";
  const timestampMs = Number(timestamp) * 1000;
  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > 60_000) return false;
  const expected = await hmacSha256Hex(`${timestamp}.${rawBody}`, requiredEnv("EXECUTION_ENGINE_TOKEN"));
  return timingSafeEqualHex(expected, signature);
}
