import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { strategies } from "@/db/schema";

export const PRIMARY_STRATEGY_ID = "strat_nifty_momentum_v2";

export async function ensurePrimaryStrategy(userId: string) {
  const db = getDb();
  const [existing] = await db.select().from(strategies).where(and(
    eq(strategies.userId, userId),
    eq(strategies.id, PRIMARY_STRATEGY_ID),
  )).limit(1);
  if (existing) return existing;
  await db.insert(strategies).values({
    id: PRIMARY_STRATEGY_ID,
    userId,
    name: "Nifty SMA 20/50",
    description: "Long-only NIFTYBEES moving-average crossover with a fixed live capital ceiling.",
    symbol: "NIFTYBEES",
    mode: "paper",
    status: "paused",
    allocatedCapital: 10_000,
    maxDailyLossPct: 2,
    maxPositionPct: 100,
    maxOrdersPerMinute: 1,
    paperTrades: 0,
    paperWinRate: 0,
    paperPnl: 0,
  });
  return (await db.select().from(strategies).where(eq(strategies.id, PRIMARY_STRATEGY_ID)).limit(1))[0];
}
