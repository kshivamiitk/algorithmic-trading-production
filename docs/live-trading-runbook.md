# QuantFlow live trading runbook

This runbook is the operating interface for the codebase. The first live pilot is fixed at a server-side ceiling of Rs 10,000. The value of the rest of the Zerodha account is deliberately excluded from strategy risk calculations.

## What is built

- A Cloudflare control plane for identity, D1 state, live readiness, risk checks, audit events, broker-token encryption, order idempotency, reconciliation, and the dashboard.
- A stateless Kite relay for a VPS with a static public IP. Live Kite orders cannot be sent directly from Cloudflare.
- A separate SMA 20/50 strategy runner. It receives no Kite API secret or access token.
- CNC limit orders only, NSE only, long-only ownership checks, stale-signal rejection, one unresolved order at a time, a persistent kill switch, and a Rs 10,000 hard capital ceiling.

The free Kite Personal API can place orders but does not provide historical candles or live market data. This SMA runner therefore needs the paid Kite Connect plan, currently listed by Zerodha at Rs 500/month per API key: [Kite API plan comparison](https://support.zerodha.com/category/trading-and-markets/general-kite/kite-api/articles/historical-data-and-live-market-data-payment-plan).

## System flow

```mermaid
flowchart LR
    O[Owner browser] -->|daily Kite login| C[QuantFlow control plane]
    C --> D[(Cloudflare D1)]
    R[Strategy runner] -->|signed candle request| C
    C -->|signed HTTPS| X[Static-IP Kite relay]
    X -->|historical candles, portfolio, orders| K[Zerodha Kite API]
    R -->|signed order intent| C
    C -->|risk + idempotency + kill switch| D
    C -->|approved CNC LIMIT order| X
    X -->|whitelisted egress IP| K
    K -->|order history| X
    X --> C
    C -->|reconciled status| D
```

Zerodha states that a static IP is required for API order placement from April 1, 2026, and that it can be added under the developer console's IP whitelist: [Zerodha static-IP instructions](https://support.zerodha.com/category/trading-and-markets/general-kite/kite-api/articles/static-ip). The broader SEBI retail-algo framework became applicable to all brokers on April 1, 2026: [SEBI timeline circular](https://www.sebi.gov.in/sebi_data/attachdocs/sep-2025/1759232056254.pdf). Complete whatever current declaration or enablement Zerodha presents in the developer console; configuration flags in this repository are acknowledgements, not regulatory approval.

## One-time setup

### 1. Rotate exposed credentials

Real-looking values were previously placed in `.env.example`. Rotate the Kite API secret, Razorpay live keys/webhook secret if those keys were real, `TOKEN_ENCRYPTION_KEY`, and `EXECUTION_ENGINE_TOKEN`. Reconnect Zerodha after changing the token-encryption key because existing encrypted sessions will no longer decrypt.

Never put replacements in `.env.example`, Git, screenshots, shell history, or chat. Use `.env.local` only for local work and managed deployment secrets for production.

### 2. Create the correct Kite app

1. Choose **Connect**, not Personal, because the strategy requests historical candles.
2. Set the production redirect URL to `https://YOUR_APP/api/broker/zerodha/callback`.
3. Keep the postback URL blank for this personal app; QuantFlow reconciles order history through the relay.
4. Copy the new API key and secret into the secret stores described below.

Kite access tokens expire at 6 AM the next day, so broker login is a daily operation: [Kite login/session documentation](https://kite.trade/docs/connect/v3/user/).

### 3. Provision the static-IP VPS

Use a small Linux VPS with a reserved public IPv4 address. Add that exact egress IPv4 address to the Kite developer console IP whitelist. Confirm outbound traffic does not prefer an unlisted IPv6 address.

On the VPS:

```bash
sudo useradd --system --home /opt/quantflow --shell /usr/sbin/nologin quantflow
sudo mkdir -p /opt/quantflow/kite-relay /opt/quantflow/strategy-runner /etc/quantflow /var/lib/quantflow
sudo chown -R quantflow:quantflow /opt/quantflow /var/lib/quantflow
```

Place `services/kite-relay/server.mjs` and `services/strategy-runner/runner.py` in the matching directories. Install the supplied systemd units in `/etc/systemd/system/`.

Create `/etc/quantflow/kite-relay.env` with mode `600`:

```dotenv
RELAY_HOST=127.0.0.1
RELAY_PORT=8788
RELAY_SHARED_SECRET=GENERATE_WITH_OPENSSL_RAND_HEX_32
KITE_API_KEY=YOUR_NEW_KEY
KITE_API_SECRET=YOUR_NEW_SECRET
KITE_API_ROOT=https://api.kite.trade
KITE_STATIC_IP_CONFIRMED=true
RELAY_MAX_ORDER_RUPEES=10000
RELAY_ALLOWED_SYMBOLS=NIFTYBEES
LIVE_TRADING_ENABLED=false
```

Terminate HTTPS in front of the relay. A minimal Caddy site is:

```caddyfile
relay.example.com {
    reverse_proxy 127.0.0.1:8788
}
```

Allow inbound TCP 80/443 only. Do not expose port 8788. Then start the relay with live execution still disabled:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now quantflow-kite-relay
sudo systemctl status quantflow-kite-relay
```

### 4. Configure the Cloudflare/Sites control plane

Set these as managed production environment variables or secrets. Use lowercase `true`; the code intentionally does not accept `True`.

```dotenv
DEMO_MODE=false
APP_ORIGIN=https://YOUR_APP
KITE_API_KEY=YOUR_NEW_KEY
KITE_API_SECRET=
KITE_API_ROOT=https://api.kite.trade
KITE_RELAY_URL=https://relay.example.com
KITE_RELAY_TOKEN=SAME_VALUE_AS_RELAY_SHARED_SECRET
KITE_STATIC_IP_CONFIRMED=true
KITE_RETAIL_ALGO_APPROVED=true
KITE_INSTRUMENT_TOKEN=RESOLVE_AFTER_FIRST_BROKER_LOGIN
TOKEN_ENCRYPTION_KEY=GENERATE_32_BYTES_BASE64
EXECUTION_ENGINE_TOKEN=GENERATE_WITH_OPENSSL_RAND_HEX_32
LIVE_TRADING_MAX_CAPITAL_RUPEES=10000
LIVE_TRADING_MAX_ORDER_RUPEES=10000
MAX_SIGNAL_AGE_SECONDS=1200
BILLING_REQUIRED=false
NSE_HOLIDAYS=2026-01-26,2026-03-03,2026-03-26,2026-03-31,2026-04-03,2026-04-14,2026-05-01,2026-05-28,2026-06-26,2026-09-14,2026-10-02,2026-10-20,2026-11-10,2026-11-24,2026-12-25
PAPER_SOAK_CONFIRMED=false
LIVE_TRADING_PILOT_ACKNOWLEDGED=false
LIVE_TRADING_ENABLED=false
```

Generate secrets locally without printing them into shared logs:

```bash
openssl rand -base64 32
openssl rand -hex 32
```

Refresh `NSE_HOLIDAYS` every January from the [official NSE holiday page](https://www.nseindia.com/resources/exchange-communication-holidays). The 2026 capital-market dates above come from [NSE circular CMTR71775](https://nsearchives.nseindia.com/content/circulars/CMTR71775.pdf).

Apply the additive D1 migration:

```bash
npx wrangler d1 execute quantflow-production --remote --file=drizzle/0001_crazy_la_nuit.sql
```

### 5. Connect Zerodha and resolve NIFTYBEES

1. Deploy with every live switch still `false`.
2. Open **Settings -> Zerodha -> Connect** and complete Kite login.
3. Click **Resolve token** beside NIFTYBEES.
4. Put the displayed token into `KITE_INSTRUMENT_TOKEN` in the control-plane environment and redeploy.
5. Obtain the current owner ID with `curl -s https://YOUR_APP/api/live/status | jq -r .user.id` while authenticated.

### 6. Configure the strategy runner

Create `/etc/quantflow/strategy-runner.env`:

```dotenv
QUANTFLOW_EXECUTION_URL=https://YOUR_APP/api/execution/order
QUANTFLOW_MARKET_DATA_URL=https://YOUR_APP/api/market/candles
EXECUTION_ENGINE_TOKEN=SAME_VALUE_AS_CONTROL_PLANE
QUANTFLOW_USER_ID=VALUE_FROM_LIVE_STATUS
QUANTFLOW_STRATEGY_ID=strat_nifty_momentum_v2
STRATEGY_MODE=paper
STRATEGY_SYMBOL=NIFTYBEES
STRATEGY_EXCHANGE=NSE
STRATEGY_PRODUCT=CNC
STRATEGY_ORDER_TYPE=LIMIT
STRATEGY_ALLOCATION_RUPEES=10000
STRATEGY_FAST_WINDOW=20
STRATEGY_SLOW_WINDOW=50
STRATEGY_INTERVAL=15minute
STRATEGY_LOOKBACK_DAYS=30
STRATEGY_POLL_SECONDS=30
STRATEGY_STATE_PATH=/var/lib/quantflow/runner.sqlite3
```

Start in paper mode:

```bash
sudo systemctl enable --now quantflow-strategy-runner
sudo journalctl -u quantflow-strategy-runner -f
```

## Paper soak

Keep the dashboard and runner in paper mode. Verify at least these cases before acknowledging the soak:

- One buy crossover creates exactly one paper order.
- Repeated polling of the same candle creates no duplicate.
- A sell signal with no strategy-owned quantity is ignored.
- A stale signal, closed market, oversized order, second pending order, and active kill switch are all rejected.
- Relay downtime and broker-session expiry fail closed.
- Restarting the runner preserves its emission ledger.

After recording the results, set `PAPER_SOAK_CONFIRMED=true`. Do not infer this flag from backtest returns; it acknowledges an operational test of the deployed pipeline.

## Live activation

```mermaid
sequenceDiagram
    participant Owner
    participant UI as QuantFlow UI
    participant API as Control plane
    participant Relay as Static-IP relay
    participant Kite
    Owner->>UI: Daily Zerodha login
    UI->>Kite: OAuth login redirect
    Kite-->>API: One-time request token
    API->>Relay: Signed token exchange
    Relay->>Kite: Session API from static IP
    Kite-->>Relay: Access token
    Relay-->>API: Session
    API->>API: Encrypt token in D1
    Owner->>UI: Review 100% readiness
    Owner->>UI: Type ENABLE LIVE 10000
    UI->>API: Enable strategy
    API->>API: Recheck every gate
    API-->>UI: Live and running
```

For the first live day:

1. Keep the strategy runner stopped.
2. Set control-plane `LIVE_TRADING_PILOT_ACKNOWLEDGED=true` and `LIVE_TRADING_ENABLED=true`.
3. Set relay `LIVE_TRADING_ENABLED=true`, then restart the relay.
4. Log into Zerodha for the day.
5. Confirm **Live readiness = 100%** and strategy allocation = Rs 10,000.
6. In `/etc/quantflow/strategy-runner.env`, set `STRATEGY_MODE=live`.
7. In QuantFlow, type `ENABLE LIVE 10000` and enable live execution.
8. Start the runner and watch both service logs and the **Orders** screen.

```bash
sudo systemctl restart quantflow-kite-relay
sudo systemctl restart quantflow-strategy-runner
sudo journalctl -u quantflow-kite-relay -u quantflow-strategy-runner -f
```

Successful Kite order placement only returns an order ID; it does not prove execution. QuantFlow keeps the order unresolved until order-history reconciliation reports a fill, rejection, or cancellation. This matches [Kite's order-status guidance](https://kite.trade/docs/connect/v3/orders/).

## Signal-to-order flow

```mermaid
flowchart TD
    A[Completed 15-minute candle] --> B[SMA 20/50 crossover]
    B -->|Hold| Z[No intent]
    B -->|Buy or sell| C[Deterministic client order ID]
    C --> D[Signed intent to control plane]
    D --> E{Strategy live and running?}
    E -->|No| X[Reject]
    E -->|Yes| F{Kill switch off and no pending order?}
    F -->|No| X
    F -->|Yes| G{Market open and signal fresh?}
    G -->|No| X
    G -->|Yes| H{Within Rs 10k, loss, position and rate limits?}
    H -->|No| X
    H -->|Yes| I{Sell within strategy-owned quantity?}
    I -->|No| X
    I -->|Yes| J[Persist SUBMITTING order]
    J --> K[Static-IP relay]
    K --> L[Zerodha CNC LIMIT order]
    L --> M[Poll order history]
    M --> N[(Update D1 and dashboard)]
```

## Stop, exit, and withdraw

The kill switch is deliberately not a panic liquidation button.

```mermaid
flowchart LR
    A[Stop strategy runner] --> B[Activate kill switch]
    B --> C[Cancel unresolved orders]
    C --> D[Verify Orders screen and Kite orderbook]
    D --> E{Filled NIFTYBEES holding remains?}
    E -->|Yes| F[Sell manually in Kite when desired]
    E -->|No| G[No market position]
    F --> H[Wait for broker settlement/withdrawable balance]
    G --> H
    H --> I[Withdraw through Zerodha]
```

Normal shutdown order:

1. `sudo systemctl stop quantflow-strategy-runner`
2. Activate the QuantFlow kill switch.
3. Verify no unresolved order remains in both QuantFlow and Kite.
4. If you want cash instead of the ETF holding, sell the filled NIFTYBEES quantity manually in Kite.
5. Request withdrawal from Zerodha after the balance becomes withdrawable.
6. Set both live environment switches back to `false` when the pilot is over.

## Daily checklist

- [ ] VPS public IPv4 equals the Kite whitelist entry.
- [ ] Relay and runner service status are healthy.
- [ ] Current Zerodha session is connected.
- [ ] NSE calendar and market state are correct.
- [ ] Rs 10,000 allocation and Rs 200 daily loss stop are visible.
- [ ] No unresolved order from an earlier run.
- [ ] Kill switch is reset and the strategy is intentionally running.
- [ ] Orders are monitored in both QuantFlow and Kite.
