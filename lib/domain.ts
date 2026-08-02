export type ThemeId = "terminal" | "wealth" | "midnight";
export type StrategyMode = "paper" | "live";
export type StrategyStatus = "running" | "paused" | "stopped";

export type Position = {
  symbol: string;
  exchange: string;
  quantity: number;
  averagePrice: number;
  lastPrice: number;
  pnl: number;
  dayPnl: number;
  pnlPercent: number;
};

export type PortfolioSnapshot = {
  source: "demo" | "zerodha";
  asOf: string;
  totalValue: number;
  dayPnl: number;
  dayPnlPercent: number;
  buyingPower: number;
  investedValue: number;
  positions: Position[];
  curve: number[];
};

export type RiskLimits = {
  maxDailyLossPct: number;
  maxPositionPct: number;
  maxOrdersPerMinute: number;
  maxOrderValueRupees: number;
  maxSignalAgeSeconds: number;
  allowedExchanges: string[];
  killSwitch: boolean;
};

export const demoPortfolio: PortfolioSnapshot = {
  source: "demo",
  asOf: "2026-08-01T09:42:18+05:30",
  totalValue: 1_248_320,
  dayPnl: 18_640,
  dayPnlPercent: 1.52,
  buyingPower: 342_100,
  investedValue: 906_220,
  curve: [1184000,1191000,1187000,1202000,1211000,1204000,1222000,1216000,1237000,1231000,1248320],
  positions: [
    { symbol: "NIFTYBEES", exchange: "NSE", quantity: 150, averagePrice: 236.45, lastPrice: 241.2, pnl: 713.25, dayPnl: 310, pnlPercent: 2.01 },
    { symbol: "HDFCBANK", exchange: "NSE", quantity: 25, averagePrice: 1634.2, lastPrice: 1598.6, pnl: -890, dayPnl: -240, pnlPercent: -2.18 },
    { symbol: "RELIANCE", exchange: "NSE", quantity: 40, averagePrice: 2845.5, lastPrice: 2912.3, pnl: 2668, dayPnl: 950, pnlPercent: 2.35 },
  ],
};

export const defaultRiskLimits: RiskLimits = {
  maxDailyLossPct: 2,
  maxPositionPct: 20,
  maxOrdersPerMinute: 5,
  maxOrderValueRupees: 10_000,
  maxSignalAgeSeconds: 1_200,
  allowedExchanges: ["NSE", "NFO"],
  killSwitch: false,
};

export const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function stableUserId(email: string) {
  return `usr_${email.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;
}
