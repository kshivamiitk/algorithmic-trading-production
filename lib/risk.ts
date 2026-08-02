import type { RiskLimits, StrategyMode } from "@/lib/domain";

export type OrderIntent = {
  symbol: string;
  exchange: string;
  quantity: number;
  estimatedPrice: number;
  side: "BUY" | "SELL";
  mode: StrategyMode;
  orderType: "MARKET" | "LIMIT";
  signalTimestamp: string;
};

export type RiskContext = {
  riskCapital: number;
  dayPnl: number;
  currentSymbolExposure: number;
  currentSymbolQuantity: number;
  ordersLastMinute: number;
  marketOpen: boolean;
  now?: Date;
};

export type RiskDecision = { allowed: true } | { allowed: false; code: string; reason: string };

export function evaluateOrderRisk(intent: OrderIntent, context: RiskContext, limits: RiskLimits): RiskDecision {
  if (limits.killSwitch) return { allowed: false, code: "KILL_SWITCH", reason: "Trading is disabled by the global kill switch" };
  if (!context.marketOpen) return { allowed: false, code: "MARKET_CLOSED", reason: "The exchange is closed" };
  if (!limits.allowedExchanges.includes(intent.exchange)) return { allowed: false, code: "EXCHANGE_BLOCKED", reason: "Exchange is not allowlisted" };
  if (!Number.isInteger(intent.quantity) || intent.quantity <= 0) return { allowed: false, code: "INVALID_QUANTITY", reason: "Quantity must be a positive integer" };
  if (!Number.isFinite(intent.estimatedPrice) || intent.estimatedPrice <= 0) return { allowed: false, code: "INVALID_PRICE", reason: "Estimated price must be positive" };
  if (intent.mode === "live" && intent.orderType !== "LIMIT") return { allowed: false, code: "LIMIT_ORDER_REQUIRED", reason: "The live pilot accepts limit orders only" };
  const signalTime = Date.parse(intent.signalTimestamp);
  const signalAgeSeconds = ((context.now ?? new Date()).getTime() - signalTime) / 1000;
  if (!Number.isFinite(signalTime) || signalAgeSeconds < -30 || signalAgeSeconds > limits.maxSignalAgeSeconds) {
    return { allowed: false, code: "STALE_SIGNAL", reason: "The strategy signal is stale or has an invalid timestamp" };
  }
  if (context.riskCapital <= 0) return { allowed: false, code: "NO_RISK_CAPITAL", reason: "Strategy risk capital is unavailable" };
  const lossPct = Math.abs(Math.min(context.dayPnl, 0)) / context.riskCapital * 100;
  if (lossPct >= limits.maxDailyLossPct) return { allowed: false, code: "DAILY_LOSS_LIMIT", reason: "Daily loss limit has been reached" };
  if (context.ordersLastMinute >= limits.maxOrdersPerMinute) return { allowed: false, code: "RATE_LIMIT", reason: "Order frequency limit has been reached" };
  const orderValue = intent.quantity * intent.estimatedPrice;
  if (orderValue > limits.maxOrderValueRupees) return { allowed: false, code: "ORDER_VALUE_LIMIT", reason: "Order exceeds the live pilot notional limit" };
  if (intent.side === "SELL" && intent.quantity > context.currentSymbolQuantity) {
    return { allowed: false, code: "LONG_ONLY", reason: "Sell quantity exceeds the strategy-owned long position" };
  }
  const resultingExposure = Math.max(0, context.currentSymbolExposure + (intent.side === "BUY" ? orderValue : -orderValue));
  if (resultingExposure / context.riskCapital * 100 > limits.maxPositionPct) {
    return { allowed: false, code: "POSITION_LIMIT", reason: "Order would exceed the per-position exposure limit" };
  }
  return { allowed: true };
}

export function canEnableLiveTrading(input: {
  environmentEnabled: boolean;
  demoDisabled: boolean;
  brokerConnected: boolean;
  subscriptionActive: boolean;
  relayConfigured: boolean;
  staticIpConfirmed: boolean;
  retailAlgoApproved: boolean;
  pilotAcknowledged: boolean;
  paperSoakConfirmed: boolean;
  capitalWithinCeiling: boolean;
  marketDataConfigured: boolean;
  holidayCalendarConfigured: boolean;
  confirmation: string;
  confirmationPhrase?: string;
}) {
  const blockers: string[] = [];
  if (!input.environmentEnabled) blockers.push("The server live-trading switch is disabled");
  if (!input.demoDisabled) blockers.push("Disable demo mode before live activation");
  if (!input.brokerConnected) blockers.push("Connect and refresh the broker session");
  if (!input.subscriptionActive) blockers.push("An active subscription is required");
  if (!input.relayConfigured) blockers.push("Configure the static-IP Kite relay");
  if (!input.staticIpConfirmed) blockers.push("Confirm the relay static IP is mapped by the broker");
  if (!input.retailAlgoApproved) blockers.push("Complete the broker retail-algo/API enablement");
  if (!input.pilotAcknowledged) blockers.push("Acknowledge the controlled live pilot in server configuration");
  if (!input.paperSoakConfirmed) blockers.push("Complete and acknowledge the paper-trading soak test");
  if (!input.capitalWithinCeiling) blockers.push("Strategy allocation exceeds the server capital ceiling");
  if (!input.marketDataConfigured) blockers.push("Configure the Kite instrument token for market data");
  if (!input.holidayCalendarConfigured) blockers.push("Configure the current NSE holiday calendar");
  const phrase = input.confirmationPhrase ?? "ENABLE LIVE 10000";
  if (input.confirmation !== phrase) blockers.push(`Type ${phrase} to confirm`);
  return { allowed: blockers.length === 0, blockers };
}
