# QuantFlow strategy runner

The runner is the signal process. It never receives Kite credentials and cannot call the broker directly. In live mode it retrieves signed, normalised candles from `/api/market/candles` and submits signed order intents to `/api/execution/order`.

Live mode is deliberately redundant: `STRATEGY_MODE=live`, dashboard `LIVE_TRADING_ENABLED=true`, relay `LIVE_TRADING_ENABLED=true`, a running live strategy, a current broker session, and every readiness check must all agree before an order can reach Kite.

For paper development, `QUANTFLOW_FEED_URL` may point to a JSON array or `{ "candles": [...] }`. For live mode, use `QUANTFLOW_MARKET_DATA_URL`; QuantFlow obtains Kite candles through the static-IP relay.

The local SQLite file prevents the same candle/signal from being emitted twice. D1 independently enforces `clientOrderId` uniqueness.
