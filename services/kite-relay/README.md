# Kite static-IP relay

This service is the only QuantFlow process allowed to call Kite APIs in a live deployment. Run it on a small VPS with a fixed public IPv4 address, map that address to the Kite app through Zerodha's current API-algo onboarding, and expose it only through HTTPS.

The Cloudflare dashboard signs every relay call with `RELAY_SHARED_SECRET`. The relay is stateless: broker access tokens are encrypted in D1 and are included only in signed HTTPS requests. Keep `LIVE_TRADING_ENABLED=false` here until the daily readiness checks pass.

Use the matching values:

- Dashboard `KITE_RELAY_TOKEN` = relay `RELAY_SHARED_SECRET`
- Dashboard `KITE_RELAY_URL` = public HTTPS relay origin
- Relay and dashboard `KITE_API_KEY` = the same Kite app key

Terminate TLS with Caddy, nginx, or a load balancer. Keep the Node listener on `127.0.0.1:8788`; do not expose the raw port publicly.
