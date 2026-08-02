# QuantFlow

QuantFlow is a production-oriented, non-custodial algorithmic-trading control plane for Indian retail accounts. Customers pay for the software through Razorpay, connect their own Zerodha account, monitor broker-held portfolios, run strategies in paper mode, and graduate to live execution only after server-side safety checks.

> This repository does **not** pool client money or implement a QuantFlow wallet. Deposits, custody, and withdrawals remain with Zerodha. The withdrawal button sends the customer to Zerodha, where bank and payout verification remain broker-controlled.

## What is included

- Responsive dashboard with overview, strategies, portfolio, orders, risk, billing, and settings.
- Three user-selectable themes: Institutional Dark, Premium Light, and Midnight Glass. The preference is saved locally for instant startup and to D1 for cross-device persistence.
- Optional ChatGPT workspace identity for the hosted Site, with a safe demo identity for local paper-mode development.
- D1/Drizzle schema for users, settings, encrypted broker connections, strategies, orders, subscriptions, webhook receipts, and audit events.
- Zerodha login/token exchange, holdings, positions, margins, historical candles, instrument lookup, order placement, cancellation, and reconciliation adapters.
- AES-256-GCM encryption for broker access tokens. Tokens are never returned to browser code.
- Razorpay subscription creation plus raw-body HMAC-SHA256 webhook verification and duplicate-event handling.
- Signed internal execution endpoint with timestamp bounds, idempotent client order IDs, persistent kill switch, stale-signal checks, long-only ownership checks, paper fills, and live-order reconciliation.
- Static-IP Kite relay that is the only process allowed to send broker orders in a live deployment.
- Separate container-ready SMA strategy runner. It starts in paper mode and submits only signed order intents.
- Unit tests, database migration, health endpoint, security guidance, and a production launch checklist.

## Architecture

```mermaid
flowchart LR
  U[Owner dashboard] --> A[Cloudflare control plane]
  A --> D[(D1 state and audit)]
  S[Strategy runner] -->|signed candles and intents| A
  A -->|signed HTTPS| R[Static-IP Kite relay]
  R --> K[Zerodha Kite API]
  K --> C[Owner broker account]
```

The dashboard is a control plane, not a long-running trading process. `services/strategy-runner` calculates signals, while `services/kite-relay` keeps live broker order traffic on the IP whitelisted with Zerodha.

## Local start

Prerequisites: Node.js 22.13 or newer, npm, and Python 3.13 only if you want the strategy runner.

1. Copy `.env.example` to `.env.local`.
2. Keep `DEMO_MODE=true`, `STRATEGY_MODE=paper`, and `LIVE_TRADING_ENABLED=false`.
3. Install the exact lockfile with `npm ci`.
4. Generate or inspect migrations with `npm run db:generate`.
5. Start the dashboard with `npm run dev`.
6. Run validation with `npm test`.

The local D1 binding is declared as `DB` in `.openai/hosting.json`. Apply `drizzle/0000_flat_rhino.sql` and then `drizzle/0001_crazy_la_nuit.sql` to the target D1 database before using account writes.

## Provider setup

### Zerodha

Create a Kite Connect app and register this callback:

```text
https://YOUR_DOMAIN/api/broker/zerodha/callback
```

Use the paid Connect plan when running the reference SMA strategy because the free Personal plan does not include historical candles. Put `KITE_API_SECRET` only on the static-IP relay, set a random 32-byte base64 `TOKEN_ENCRYPTION_KEY` on the control plane, and map the relay's egress IP in the Kite developer console. The login route stores a short-lived CSRF state in an HttpOnly cookie. Kite access tokens are encrypted and treated as expired at 6:00 AM IST the following day.

### Razorpay

Create a monthly plan and set `RAZORPAY_PLAN_ID`. Configure this webhook URL:

```text
https://YOUR_DOMAIN/api/webhooks/razorpay
```

Subscribe to subscription lifecycle events and set a dedicated `RAZORPAY_WEBHOOK_SECRET`. The handler verifies the signature against the unparsed request body and deduplicates `x-razorpay-event-id`.

## Live-mode invariant

Live execution remains blocked unless all of the following hold at request time:

1. `LIVE_TRADING_ENABLED=true` on the server.
2. Demo mode is disabled and the owner has a connected, unexpired Zerodha session.
3. The signed Kite relay is healthy and its static IP is confirmed in both the relay and control-plane configuration.
4. Retail-algo enablement, the paper soak, and the controlled pilot have been explicitly acknowledged.
5. Strategy capital is positive and at or below the server's Rs 10,000 ceiling.
6. Kite market data and the current NSE holiday calendar are configured.
7. Optional billing policy is satisfied.
8. The owner types `ENABLE LIVE 10000`.
9. The strategy is stored as live and running, with its kill switch off.
10. The order is a fresh NSE CNC limit intent that passes daily-loss, frequency, value, quantity, ownership, pending-order, and position-exposure checks.
11. The internal request has a valid HMAC signature no older than 60 seconds and the `clientOrderId` has never been submitted before.

Do not weaken these checks in browser code. UI controls are explanatory; the server is authoritative.

## Strategy runner

In paper development the reference runner can consume `[{"timestamp":"...","close":241.2}]` or `{ "candles": [...] }`. In live mode it requests Kite candles through the control plane and static-IP relay. It evaluates a 20/50 SMA crossover, persists an emission ledger in SQLite WAL mode, constructs deterministic order IDs, and calls the execution endpoint with a signed request.

```bash
python -m unittest services/strategy-runner/test_runner.py
```

Build it with the included Dockerfile and mount `/data` on durable storage. Use different secrets and deployment identities for test and production.

## Production boundary

This is deployable application code, but a real-money launch also requires broker/exchange onboarding, security review, incident response, observability, regulatory approval, and a legal decision on whether your product is an algo provider, adviser, or regulated portfolio service. The current SEBI retail-algo framework applies to brokers from 1 April 2026; do not enable live onboarding until your broker and counsel confirm the exact registration and approval path for each strategy.

Use the step-by-step [live trading runbook](docs/live-trading-runbook.md), then review [SECURITY.md](SECURITY.md) and [docs/production-checklist.md](docs/production-checklist.md) before connecting real funds.
