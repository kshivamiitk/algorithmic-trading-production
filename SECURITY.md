# Security policy

## Non-negotiable controls

- Never put Kite secrets, access tokens, Razorpay secrets, encryption keys, or the execution shared secret in client bundles, logs, URLs, screenshots, or support tickets.
- Use a managed secret store in production. Rotate `TOKEN_ENCRYPTION_KEY` with a versioned re-encryption job; do not overwrite the old key before every token is migrated.
- Keep `DEMO_MODE=false` and `LIVE_TRADING_ENABLED=false` in every new environment. Enable live trading only through reviewed production configuration.
- Restrict `/api/execution/order` at the network layer in addition to its HMAC signature. Give the strategy runner no database credentials.
- Retain raw Razorpay webhook bodies only long enough to verify them. The database stores an event ID and body hash, not payment credentials.
- Hash client IPs with a rotating privacy key before audit storage. Never store bank details; Zerodha owns withdrawals.
- Add rate limiting at the edge for login, callback, billing, and strategy-control endpoints.
- Alert on repeated signature failures, broker rejections, token decryption failures, kill-switch activation, and any live-mode transition.

## Order safety

An HTTP timeout after submitting a live order is an unknown outcome, not a safe retry signal. Reconcile using the unique client order record and broker order book before another submission. Do not add generic automatic retries around `placeOrder`.

Every mutable action should write an append-only audit event. Production retention should use a write-once sink in addition to the operational database.

## Reporting

For a real deployment, publish a private security contact and an incident process. Revoke affected broker sessions immediately, disable the live environment switch, activate the kill switch, preserve audit evidence, and notify the broker when order integrity may be affected.
