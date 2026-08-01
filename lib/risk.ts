import type { RiskLimits, StrategyMode } from "@/lib/domain";

export type OrderIntent = {
  symbol: string;
  exchange: string;
  quantity: number;
  estimatedPrice: number;
  side: "BUY" | "SELL";
  mode: StrategyMode;
};

export type RiskContext = {
  portfolioValue: number;
  dayPnl: number;
  currentSymbolExposure: number;
  ordersLastMinute: number;
  marketOpen: boolean;
};

export type RiskDecision = { allowed: true } | { allowed: false; code: string; reason: string };

export function evaluateOrderRisk(intent: OrderIntent, context: RiskContext, limits: RiskLimits): RiskDecision {
  if (limits.killSwitch) return { allowed: false, code: "KILL_SWITCH", reason: "Trading is disabled by the global kill switch" };
  if (!context.marketOpen) return { allowed: false, code: "MARKET_CLOSED", reason: "The exchange is closed" };
  if (!limits.allowedExchanges.includes(intent.exchange)) return { allowed: false, code: "EXCHANGE_BLOCKED", reason: "Exchange is not allowlisted" };
  if (!Number.isInteger(intent.quantity) || intent.quantity <= 0) return { allowed: false, code: "INVALID_QUANTITY", reason: "Quantity must be a positive integer" };
  if (context.portfolioValue <= 0) return { allowed: false, code: "NO_EQUITY", reason: "Portfolio value is unavailable" };
  const lossPct = Math.abs(Math.min(context.dayPnl, 0)) / context.portfolioValue * 100;
  if (lossPct >= limits.maxDailyLossPct) return { allowed: false, code: "DAILY_LOSS_LIMIT", reason: "Daily loss limit has been reached" };
  if (context.ordersLastMinute >= limits.maxOrdersPerMinute) return { allowed: false, code: "RATE_LIMIT", reason: "Order frequency limit has been reached" };
  const resultingExposure = context.currentSymbolExposure + intent.quantity * intent.estimatedPrice;
  if (resultingExposure / context.portfolioValue * 100 > limits.maxPositionPct) {
    return { allowed: false, code: "POSITION_LIMIT", reason: "Order would exceed the per-position exposure limit" };
  }
  return { allowed: true };
}

export function canEnableLiveTrading(input: {
  environmentEnabled: boolean;
  brokerConnected: boolean;
  subscriptionActive: boolean;
  paperTrades: number;
  paperWinRate: number;
  confirmation: string;
}) {
  const blockers: string[] = [];
  if (!input.environmentEnabled) blockers.push("The server live-trading switch is disabled");
  if (!input.brokerConnected) blockers.push("Connect and refresh the broker session");
  if (!input.subscriptionActive) blockers.push("An active subscription is required");
  if (input.paperTrades < 30) blockers.push("At least 30 paper trades are required");
  if (input.paperWinRate < 0.5) blockers.push("Paper win rate must be at least 50%");
  if (input.confirmation !== "ENABLE LIVE") blockers.push("Type ENABLE LIVE to confirm");
  return { allowed: blockers.length === 0, blockers };
}
