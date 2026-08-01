import type { PortfolioSnapshot, Position } from "@/lib/domain";
import { sha256Hex } from "@/lib/crypto";

type KiteEnvelope<T> = { status: "success"; data: T } | { status: "error"; message: string; error_type?: string };

export type KiteSession = {
  user_id: string;
  user_name: string;
  access_token: string;
  login_time: string;
};

export type KiteOrder = {
  orderId: string;
};

export class ZerodhaClient {
  constructor(
    private readonly apiKey: string,
    private readonly apiSecret: string,
    private readonly apiRoot = "https://api.kite.trade",
  ) {}

  loginUrl(redirectParams: Record<string, string> = {}) {
    const params = new URLSearchParams({ v: "3", api_key: this.apiKey });
    const redirect = new URLSearchParams(redirectParams).toString();
    if (redirect) params.set("redirect_params", redirect);
    return `https://kite.zerodha.com/connect/login?${params}`;
  }

  async exchangeRequestToken(requestToken: string): Promise<KiteSession> {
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
    const [holdings, positions, margins] = await Promise.all([
      this.request<Array<Record<string, unknown>>>("/portfolio/holdings", accessToken),
      this.request<{ net: Array<Record<string, unknown>> }>("/portfolio/positions", accessToken),
      this.request<{ equity?: { net?: number; available?: { cash?: number } } }>("/user/margins", accessToken),
    ]);
    const source = [...holdings, ...(positions.net ?? [])];
    const mapped: Position[] = source.map((row) => {
      const quantity = Number(row.quantity ?? 0);
      const averagePrice = Number(row.average_price ?? 0);
      const lastPrice = Number(row.last_price ?? averagePrice);
      const pnl = Number(row.pnl ?? (lastPrice - averagePrice) * quantity);
      return {
        symbol: String(row.tradingsymbol ?? "UNKNOWN"), exchange: String(row.exchange ?? "NSE"),
        quantity, averagePrice, lastPrice, pnl,
        pnlPercent: averagePrice ? ((lastPrice - averagePrice) / averagePrice) * 100 : 0,
      };
    });
    const investedValue = mapped.reduce((total, item) => total + item.averagePrice * item.quantity, 0);
    const marketValue = mapped.reduce((total, item) => total + item.lastPrice * item.quantity, 0);
    const dayPnl = mapped.reduce((total, item) => total + item.pnl, 0);
    const buyingPower = Number(margins.equity?.available?.cash ?? margins.equity?.net ?? 0);
    const totalValue = marketValue + buyingPower;
    return {
      source: "zerodha", asOf: new Date().toISOString(), totalValue, dayPnl,
      dayPnlPercent: totalValue ? dayPnl / totalValue * 100 : 0,
      buyingPower, investedValue, positions: mapped, curve: [],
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
    const response = await fetch(`${this.apiRoot}/orders/regular`, {
      method: "POST",
      headers: {
        "X-Kite-Version": "3",
        Authorization: `token ${this.apiKey}:${accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const data = await this.unwrap<{ order_id: string }>(response);
    return { orderId: data.order_id };
  }

  private async request<T>(path: string, accessToken: string) {
    const response = await fetch(`${this.apiRoot}${path}`, {
      headers: { "X-Kite-Version": "3", Authorization: `token ${this.apiKey}:${accessToken}` },
    });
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
