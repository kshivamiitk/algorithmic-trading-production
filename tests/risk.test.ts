import assert from "node:assert/strict";
import test from "node:test";
import { canEnableLiveTrading, evaluateOrderRisk } from "../lib/risk.ts";
import { defaultRiskLimits } from "../lib/domain.ts";

const intent = { symbol: "NIFTYBEES", exchange: "NSE", quantity: 5, estimatedPrice: 240, side: "BUY" as const, mode: "paper" as const, orderType: "LIMIT" as const, signalTimestamp: new Date().toISOString() };
const context = { riskCapital: 10_000, dayPnl: -100, currentSymbolExposure: 0, currentSymbolQuantity: 0, ordersLastMinute: 0, marketOpen: true };

test("allows a bounded paper order", () => {
  assert.deepEqual(evaluateOrderRisk(intent, context, defaultRiskLimits), { allowed: true });
});

test("kill switch blocks before other checks", () => {
  const result = evaluateOrderRisk(intent, context, { ...defaultRiskLimits, killSwitch: true });
  assert.equal(result.allowed, false);
  if (!result.allowed) assert.equal(result.code, "KILL_SWITCH");
});

test("position exposure is enforced", () => {
  const result = evaluateOrderRisk({ ...intent, quantity: 20 }, context, { ...defaultRiskLimits, maxPositionPct: 20 });
  assert.equal(result.allowed, false);
  if (!result.allowed) assert.equal(result.code, "POSITION_LIMIT");
});

test("live activation requires every gate", () => {
  const ready = { environmentEnabled: true, demoDisabled: true, brokerConnected: true, subscriptionActive: true, relayConfigured: true, staticIpConfirmed: true, retailAlgoApproved: true, pilotAcknowledged: true, paperSoakConfirmed: true, capitalWithinCeiling: true, marketDataConfigured: true, holidayCalendarConfigured: true, confirmation: "ENABLE LIVE 10000" };
  const result = canEnableLiveTrading(ready);
  assert.deepEqual(result, { allowed: true, blockers: [] });
  assert.equal(canEnableLiveTrading({ ...ready, environmentEnabled: false }).allowed, false);
});

test("live pilot blocks market orders and oversells", () => {
  const live = { ...intent, mode: "live" as const, orderType: "MARKET" as const };
  const marketResult = evaluateOrderRisk(live, context, defaultRiskLimits);
  assert.equal(marketResult.allowed, false);
  if (!marketResult.allowed) assert.equal(marketResult.code, "LIMIT_ORDER_REQUIRED");
  const sellResult = evaluateOrderRisk({ ...intent, side: "SELL" as const }, context, defaultRiskLimits);
  assert.equal(sellResult.allowed, false);
  if (!sellResult.allowed) assert.equal(sellResult.code, "LONG_ONLY");
});
