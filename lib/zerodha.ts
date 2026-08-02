import type { PortfolioSnapshot, Position } from "@/lib/domain";
import { sha256Hex } from "@/lib/crypto";
import { KiteRelayClient } from "@/lib/kite-relay";

type KiteEnvelope<T> = { status: "success"; data: T } | { status: "error"; message: string; error_type?: string };

export type KiteSession = {
  user_id: string;
  user_name: string;
  access_token: string;
  login_time: string;
};

export type KiteOrder = { orderId: string };

export type KiteOrderUpdate = {
  order_id: string;
  status: string;
  average_price: number;
  filled_quantity: number;
  pending_quantity: number;
  status_message?: string | null;
};

export type KiteCandle = {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type KiteInstrument = {
  instrumentToken: string;
  tradingSymbol: string;
  exchange: string;
  name: string;
};

type ZerodhaClientOptions = {
  apiRoot?: string;
  relayUrl?: string;
  relayToken?: string;
};

export class ZerodhaClient {
  private readonly apiRoot: string;
  private readonly relay: KiteRelayClient | null;

  constructor(
    private readonly apiKey: string,
    private readonly apiSecret = "",
    options: ZerodhaClientOptions = {},
  ) {
    this.apiRoot = options.apiRoot ?? "https://api.kite.trade";
    this.relay = options.relayUrl && options.relayToken ? new KiteRelayClient(options.relayUrl, options.relayToken) : null;
  }

  loginUrl(redirectParams: Record<string, string> = {}) {
    const params = new URLSearchParams({ v: "3", api_key: this.apiKey });
    const redirect = new URLSearchParams(redirectParams).toString();
    if (redirect) params.set("redirect_params", redirect);
    return `https://kite.zerodha.com/connect/login?${params}`;
  }

  async relayHealth() {
    if (!this.relay) return null;
    return this.relay.call<{ service: string; liveTradingEnabled: boolean; staticIpConfirmed: boolean }>("/v1/health", {});
  }

  async exchangeRequestToken(requestToken: string): Promise<KiteSession> {
    if (this.relay) return this.relay.call<KiteSession>("/v1/session", { requestToken });
    if (!this.apiSecret) throw new Error("KITE_API_SECRET is required when the Kite relay is not configured");
    const checksum = await sha256Hex(`${this.apiKey}${requestToken}${this.apiSecret}`);
    const body = new URLSearchParams({ api_key: this.apiKey, request_token: requestToken, checksum });
    const response = await fetch(`${this.apiRoot}/session/token`, {
      method: "POST",
      headers: { "X-Kite-Version": "3", "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    return this.unwrap<KiteSession>(response);
  }

  async getPortfolio(accessToken: string): Promise<PortfolioSnapshot> {
    const payload = this.relay
      ? await this.relay.call<{
          holdings: Array<Record<string, unknown>>;
          positions: { net: Array<Record<string, unknown>> };
          margins: { equity?: { net?: number; available?: { cash?: number } } };
        }>("/v1/portfolio", { accessToken })
      : {
          holdings: await this.request<Array<Record<string, unknown>>>("/portfolio/holdings", accessToken),
          positions: await this.request<{ net: Array<Record<string, unknown>> }>("/portfolio/positions", accessToken),
          margins: await this.request<{ equity?: { net?: number; available?: { cash?: number } } }>("/user/margins", accessToken),
        };
    const source = [...payload.holdings, ...(payload.positions.net ?? [])];
    const mapped: Position[] = source.map((row) => {
      const quantity = Number(row.quantity ?? 0);
      const averagePrice = Number(row.average_price ?? 0);
      const lastPrice = Number(row.last_price ?? averagePrice);
      const pnl = Number(row.pnl ?? (lastPrice - averagePrice) * quantity);
      const dayPnl = row.day_change !== undefined
        ? Number(row.day_change) * quantity
        : Number(row.m2m ?? 0);
      return {
        symbol: String(row.tradingsymbol ?? "UNKNOWN"),
        exchange: String(row.exchange ?? "NSE"),
        quantity,
        averagePrice,
        lastPrice,
        pnl,
        dayPnl,
        pnlPercent: averagePrice ? ((lastPrice - averagePrice) / averagePrice) * 100 : 0,
      };
    });
    const investedValue = mapped.reduce((total, item) => total + item.averagePrice * item.quantity, 0);
    const marketValue = mapped.reduce((total, item) => total + item.lastPrice * item.quantity, 0);
    const dayPnl = mapped.reduce((total, item) => total + item.dayPnl, 0);
    const buyingPower = Number(payload.margins.equity?.available?.cash ?? payload.margins.equity?.net ?? 0);
    const totalValue = marketValue + buyingPower;
    return {
      source: "zerodha",
      asOf: new Date().toISOString(),
      totalValue,
      dayPnl,
      dayPnlPercent: totalValue ? dayPnl / totalValue * 100 : 0,
      buyingPower,
      investedValue,
      positions: mapped,
      curve: [],
    };
  }

  async placeOrder(accessToken: string, order: {
    symbol: string;
    exchange: string;
    side: "BUY" | "SELL";
    quantity: number;
    orderType: "MARKET" | "LIMIT";
    product?: "CNC" | "MIS" | "NRML";
    price?: number;
    tag: string;
  }): Promise<KiteOrder> {
    if (this.relay) {
      const data = await this.relay.call<{ order_id: string }>("/v1/order", { accessToken, order });
      return { orderId: data.order_id };
    }
    const body = this.orderBody(order);
    const response = await fetch(`${this.apiRoot}/orders/regular`, {
      method: "POST",
      headers: this.headers(accessToken, true),
      body,
    });
    const data = await this.unwrap<{ order_id: string }>(response);
    return { orderId: data.order_id };
  }

  async getOrderHistory(accessToken: string, orderId: string): Promise<KiteOrderUpdate[]> {
    if (this.relay) return this.relay.call<KiteOrderUpdate[]>("/v1/order-history", { accessToken, orderId });
    return this.request<KiteOrderUpdate[]>(`/orders/${encodeURIComponent(orderId)}`, accessToken);
  }

  async cancelOrder(accessToken: string, orderId: string): Promise<void> {
    if (this.relay) {
      await this.relay.call("/v1/cancel-order", { accessToken, orderId });
      return;
    }
    const response = await fetch(`${this.apiRoot}/orders/regular/${encodeURIComponent(orderId)}`, {
      method: "DELETE",
      headers: this.headers(accessToken),
    });
    await this.unwrap(response);
  }

  async getHistoricalCandles(accessToken: string, input: {
    instrumentToken: string;
    interval: string;
    from: string;
    to: string;
  }): Promise<KiteCandle[]> {
    const data = this.relay
      ? await this.relay.call<{ candles: Array<[string, number, number, number, number, number]> }>("/v1/historical", { accessToken, ...input })
      : await this.request<{ candles: Array<[string, number, number, number, number, number]> }>(
          `/instruments/historical/${encodeURIComponent(input.instrumentToken)}/${encodeURIComponent(input.interval)}?from=${encodeURIComponent(input.from)}&to=${encodeURIComponent(input.to)}`,
          accessToken,
        );
    return data.candles.map(([timestamp, open, high, low, close, volume]) => ({ timestamp, open, high, low, close, volume }));
  }

  async findInstrument(accessToken: string, exchange: string, symbol: string): Promise<KiteInstrument> {
    if (this.relay) return this.relay.call<KiteInstrument>("/v1/instrument", { accessToken, exchange, symbol });
    const response = await fetch(`${this.apiRoot}/instruments/${encodeURIComponent(exchange)}`, { headers: this.headers(accessToken) });
    if (!response.ok) throw new Error(`Kite instrument request failed with ${response.status}`);
    const rows = parseCsv(await response.text());
    const match = rows.find((row) => row.tradingsymbol === symbol && row.exchange === exchange);
    if (!match) throw new Error(`${exchange}:${symbol} was not found in the Kite instrument dump`);
    return { instrumentToken: match.instrument_token, tradingSymbol: match.tradingsymbol, exchange: match.exchange, name: match.name ?? "" };
  }

  private orderBody(order: {
    symbol: string; exchange: string; side: "BUY" | "SELL"; quantity: number;
    orderType: "MARKET" | "LIMIT"; product?: "CNC" | "MIS" | "NRML"; price?: number; tag: string;
  }) {
    const body = new URLSearchParams({
      tradingsymbol: order.symbol,
      exchange: order.exchange,
      transaction_type: order.side,
      order_type: order.orderType,
      quantity: String(order.quantity),
      product: order.product ?? "CNC",
      validity: "DAY",
      tag: order.tag.slice(0, 20),
    });
    if (order.orderType === "LIMIT" && order.price !== undefined) body.set("price", String(order.price));
    return body;
  }

  private headers(accessToken: string, form = false) {
    return {
      "X-Kite-Version": "3",
      Authorization: `token ${this.apiKey}:${accessToken}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    };
  }

  private async request<T>(path: string, accessToken: string) {
    const response = await fetch(`${this.apiRoot}${path}`, { headers: this.headers(accessToken) });
    return this.unwrap<T>(response);
  }

  private async unwrap<T>(response: Response): Promise<T> {
    const payload = await response.json() as KiteEnvelope<T>;
    if (!response.ok || payload.status !== "success") {
      const message = payload.status === "error" ? payload.message : `Kite request failed with ${response.status}`;
      throw new Error(message);
    }
    return payload.data;
  }
}

function parseCsv(input: string) {
  const lines = input.trim().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift() ?? "");
  return lines.map((line) => {
    const values = parseCsvLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])) as Record<string, string>;
  });
}

function parseCsvLine(line: string) {
  const values: string[] = [];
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
