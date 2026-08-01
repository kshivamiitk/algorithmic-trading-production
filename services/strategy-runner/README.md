# QuantFlow strategy runner

This process is intentionally separate from the dashboard. It consumes a normalised candle feed, evaluates the reference SMA crossover, and sends signed order intents to `/api/execution/order`. The dashboard remains the only execution boundary and repeats all pre-trade checks.

The feed must return either an array or `{ "candles": [...] }`, where each candle contains `timestamp` and `close`. The runner starts in `paper` mode. Set `STRATEGY_MODE=live` only after the dashboard live-readiness flow succeeds and the server live-trading switch is enabled.

The local SQLite file is an emission ledger, not the source of truth for orders. The dashboard database enforces the same `clientOrderId` uniqueness again.
