import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const host = process.env.RELAY_HOST ?? "127.0.0.1";
const port = Number(process.env.RELAY_PORT ?? "8788");
const apiRoot = (process.env.KITE_API_ROOT ?? "https://api.kite.trade").replace(/\/$/, "");
const apiKey = required("KITE_API_KEY");
const apiSecret = required("KITE_API_SECRET");
const sharedSecret = required("RELAY_SHARED_SECRET");
const liveTradingEnabled = process.env.LIVE_TRADING_ENABLED === "true";
const staticIpConfirmed = process.env.KITE_STATIC_IP_CONFIRMED === "true";
const maxOrderRupees = Number(process.env.RELAY_MAX_ORDER_RUPEES ?? "10000");
const allowedSymbols = new Set((process.env.RELAY_ALLOWED_SYMBOLS ?? "NIFTYBEES").split(",").map((value) => value.trim()).filter(Boolean));
const seenRequestIds = new Map();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function json(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) throw new HttpError(413, "Request body is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function verifySignature(request, rawBody) {
  const timestamp = request.headers["x-qf-timestamp"] ?? "";
  const requestId = request.headers["x-qf-request-id"] ?? "";
  const received = request.headers["x-qf-signature"] ?? "";
  const timestampMs = Number(timestamp) * 1000;
  if (!requestId || !Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > 60_000) return false;
  if (seenRequestIds.has(requestId)) return false;
  const expected = createHmac("sha256", sharedSecret).update(`${timestamp}.${requestId}.${rawBody}`).digest("hex");
  const left = Buffer.from(String(received), "hex");
  const right = Buffer.from(expected, "hex");
  if (left.length !== right.length || !timingSafeEqual(left, right)) return false;
  seenRequestIds.set(requestId, Date.now());
  for (const [id, time] of seenRequestIds) if (Date.now() - time > 120_000) seenRequestIds.delete(id);
  return true;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function kite(path, { accessToken, method = "GET", form } = {}) {
  const headers = { "X-Kite-Version": "3" };
  if (accessToken) headers.Authorization = `token ${apiKey}:${accessToken}`;
  if (form) headers["Content-Type"] = "application/x-www-form-urlencoded";
  const response = await fetch(`${apiRoot}${path}`, {
    method,
    headers,
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  const envelope = await response.json();
  if (!response.ok || envelope.status !== "success") {
    throw new HttpError(response.status >= 400 && response.status < 500 ? response.status : 502, envelope.message ?? `Kite request failed with ${response.status}`);
  }
  return envelope.data;
}

async function kiteText(path, accessToken) {
  const response = await fetch(`${apiRoot}${path}`, {
    headers: { "X-Kite-Version": "3", Authorization: `token ${apiKey}:${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new HttpError(response.status >= 400 && response.status < 500 ? response.status : 502, `Kite request failed with ${response.status}`);
  return response.text();
}

function parseCsvLine(line) {
  const values = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else value += character;
  }
  values.push(value);
  return values;
}

function token(payload) {
  if (typeof payload.accessToken !== "string" || !payload.accessToken) throw new HttpError(400, "accessToken is required");
  return payload.accessToken;
}

async function route(path, payload) {
  if (path === "/v1/health") {
    return { service: "quantflow-kite-relay", liveTradingEnabled, staticIpConfirmed };
  }
  if (path === "/v1/session") {
    if (typeof payload.requestToken !== "string" || !payload.requestToken) throw new HttpError(400, "requestToken is required");
    const checksum = createHash("sha256").update(`${apiKey}${payload.requestToken}${apiSecret}`).digest("hex");
    const form = new URLSearchParams({ api_key: apiKey, request_token: payload.requestToken, checksum });
    return kite("/session/token", { method: "POST", form });
  }
  if (path === "/v1/portfolio") {
    const accessToken = token(payload);
    const [holdings, positions, margins] = await Promise.all([
      kite("/portfolio/holdings", { accessToken }),
      kite("/portfolio/positions", { accessToken }),
      kite("/user/margins", { accessToken }),
    ]);
    return { holdings, positions, margins };
  }
  if (path === "/v1/order") {
    if (!liveTradingEnabled) throw new HttpError(503, "Live trading is disabled on the relay");
    const accessToken = token(payload);
    const order = payload.order;
    const quantity = Number(order?.quantity);
    const price = Number(order?.price);
    if (!order || order.orderType !== "LIMIT" || order.product !== "CNC" || order.exchange !== "NSE"
      || !allowedSymbols.has(order.symbol) || !["BUY", "SELL"].includes(order.side)
      || !Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(price) || price <= 0
      || quantity * price > maxOrderRupees) {
      throw new HttpError(400, "The live pilot accepts CNC limit orders only");
    }
    const form = new URLSearchParams({
      tradingsymbol: String(order.symbol),
      exchange: String(order.exchange),
      transaction_type: String(order.side),
      order_type: "LIMIT",
      quantity: String(quantity),
      product: "CNC",
      validity: "DAY",
      price: String(price),
      tag: String(order.tag).slice(0, 20),
    });
    return kite("/orders/regular", { accessToken, method: "POST", form });
  }
  if (path === "/v1/order-history") {
    const accessToken = token(payload);
    if (typeof payload.orderId !== "string" || !payload.orderId) throw new HttpError(400, "orderId is required");
    return kite(`/orders/${encodeURIComponent(payload.orderId)}`, { accessToken });
  }
  if (path === "/v1/cancel-order") {
    const accessToken = token(payload);
    if (typeof payload.orderId !== "string" || !payload.orderId) throw new HttpError(400, "orderId is required");
    return kite(`/orders/regular/${encodeURIComponent(payload.orderId)}`, { accessToken, method: "DELETE" });
  }
  if (path === "/v1/historical") {
    const accessToken = token(payload);
    for (const key of ["instrumentToken", "interval", "from", "to"]) {
      if (typeof payload[key] !== "string" || !payload[key]) throw new HttpError(400, `${key} is required`);
    }
    const query = new URLSearchParams({ from: payload.from, to: payload.to });
    return kite(`/instruments/historical/${encodeURIComponent(payload.instrumentToken)}/${encodeURIComponent(payload.interval)}?${query}`, { accessToken });
  }
  if (path === "/v1/instrument") {
    const accessToken = token(payload);
    if (typeof payload.exchange !== "string" || !/^[A-Z]+$/.test(payload.exchange)
      || typeof payload.symbol !== "string" || !/^[A-Z0-9-]+$/.test(payload.symbol)) {
      throw new HttpError(400, "Valid exchange and symbol are required");
    }
    const lines = (await kiteText(`/instruments/${encodeURIComponent(payload.exchange)}`, accessToken)).trim().split(/\r?\n/);
    const headers = parseCsvLine(lines.shift() ?? "");
    const instrumentTokenIndex = headers.indexOf("instrument_token");
    const symbolIndex = headers.indexOf("tradingsymbol");
    const nameIndex = headers.indexOf("name");
    const exchangeIndex = headers.indexOf("exchange");
    for (const line of lines) {
      const values = parseCsvLine(line);
      if (values[symbolIndex] === payload.symbol && values[exchangeIndex] === payload.exchange) {
        return { instrumentToken: values[instrumentTokenIndex], tradingSymbol: values[symbolIndex], exchange: values[exchangeIndex], name: values[nameIndex] ?? "" };
      }
    }
    throw new HttpError(404, `${payload.exchange}:${payload.symbol} was not found`);
  }
  throw new HttpError(404, "Unknown relay route");
}

const server = createServer(async (request, response) => {
  const startedAt = Date.now();
  const path = new URL(request.url ?? "/", "http://relay.local").pathname;
  try {
    if (request.method !== "POST") throw new HttpError(405, "POST is required");
    const rawBody = await readBody(request);
    if (!verifySignature(request, rawBody)) throw new HttpError(401, "Invalid relay signature");
    const payload = rawBody ? JSON.parse(rawBody) : {};
    const data = await route(path, payload);
    json(response, 200, { ok: true, data });
    console.log(JSON.stringify({ event: "relay_request", path, outcome: "allowed", durationMs: Date.now() - startedAt }));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof SyntaxError ? "Invalid JSON" : error instanceof Error ? error.message : "Unexpected relay error";
    json(response, status, { ok: false, error: status >= 500 ? "Broker relay request failed" : message });
    console.error(JSON.stringify({ event: "relay_request", path, outcome: "failed", status, detail: message, durationMs: Date.now() - startedAt }));
  }
});

server.listen(port, host, () => {
  console.log(JSON.stringify({ event: "relay_started", host, port, liveTradingEnabled, staticIpConfirmed }));
});
