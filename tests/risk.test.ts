import assert from "node:assert/strict";
import test from "node:test";
import { canEnableLiveTrading, evaluateOrderRisk } from "../lib/risk.ts";
import { defaultRiskLimits } from "../lib/domain.ts";

const intent = { symbol: "NIFTYBEES", exchange: "NSE", quantity: 10, estimatedPrice: 240, side: "BUY" as const, mode: "paper" as const };
const context = { portfolioValue: 1_000_000, dayPnl: -1_000, currentSymbolExposure: 10_000, ordersLastMinute: 0, marketOpen: true };

test("allows a bounded paper order", () => {
  assert.deepEqual(evaluateOrderRisk(intent, context, defaultRiskLimits), { allowed: true });
});

test("kill switch blocks before other checks", () => {
  const result = evaluateOrderRisk(intent, context, { ...defaultRiskLimits, killSwitch: true });
  assert.equal(result.allowed, false);
  if (!result.allowed) assert.equal(result.code, "KILL_SWITCH");
});

test("position exposure is enforced", () => {
  const result = evaluateOrderRisk({ ...intent, quantity: 1000 }, context, defaultRiskLimits);
  assert.equal(result.allowed, false);
  if (!result.allowed) assert.equal(result.code, "POSITION_LIMIT");
});

test("live activation requires every gate", () => {
  const result = canEnableLiveTrading({ environmentEnabled: true, brokerConnected: true, subscriptionActive: true, paperTrades: 48, paperWinRate: .625, confirmation: "ENABLE LIVE" });
  assert.deepEqual(result, { allowed: true, blockers: [] });
  assert.equal(canEnableLiveTrading({ environmentEnabled: false, brokerConnected: true, subscriptionActive: true, paperTrades: 48, paperWinRate: .625, confirmation: "ENABLE LIVE" }).allowed, false);
});
