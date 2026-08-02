import assert from "node:assert/strict";
import test from "node:test";
import { nseCashMarketState, parseHolidayDates } from "../lib/market-hours.ts";

test("opens only inside the NSE cash session", () => {
  assert.equal(nseCashMarketState(new Date("2026-07-31T03:30:00.000Z")).reason, "BEFORE_OPEN");
  assert.equal(nseCashMarketState(new Date("2026-07-31T04:30:00.000Z")).open, true);
  assert.equal(nseCashMarketState(new Date("2026-07-31T10:00:00.000Z")).reason, "AFTER_CLOSE");
});

test("blocks weekends and configured holidays", () => {
  assert.equal(nseCashMarketState(new Date("2026-08-01T05:00:00.000Z")).reason, "WEEKEND");
  const holidays = parseHolidayDates("2026-07-31");
  assert.equal(nseCashMarketState(new Date("2026-07-31T05:00:00.000Z"), holidays).reason, "HOLIDAY");
});
