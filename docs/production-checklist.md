# Production launch checklist

## Legal and provider approval

- [ ] Obtain Indian securities counsel’s written classification of the product and business model.
- [ ] Complete the broker/exchange onboarding and algo/strategy registration required under the applicable SEBI and exchange framework.
- [ ] Confirm customer agreements, risk disclosures, privacy notice, grievance process, and record-retention rules.
- [ ] Confirm that Razorpay accepts the software-subscription use case and that no trading capital passes through QuantFlow.

## Identity and tenancy

- [ ] Replace demo identity with the approved public authentication path and MFA.
- [ ] Enforce server-side tenant ownership on every query and mutation.
- [ ] Add account recovery, session revocation, suspicious-login detection, and administrator separation of duties.

## Secrets and data

- [ ] Store keys in a managed KMS/secret manager; use envelope encryption and key versions for broker tokens.
- [ ] Keep production, sandbox, and developer credentials in separate accounts.
- [ ] Add encrypted backups, restore drills, retention/deletion jobs, and immutable audit export.
- [ ] Complete threat modelling, dependency scanning, SAST, DAST, penetration testing, and third-party review.

## Trading controls

- [ ] Validate exchange hours and holidays from an authoritative calendar rather than a hard-coded boolean.
- [ ] Reconcile broker orders, trades, positions, and funds before market open, continuously, and after close.
- [ ] Implement broker postbacks plus polling reconciliation; do not rely on one channel.
- [ ] Add global, tenant, strategy, symbol, and broker kill switches with tested runbooks.
- [ ] Add price bands, circuit limits, fat-finger notional limits, slippage limits, stale-price rejection, and duplicate-signal detection.
- [ ] Run at least four weeks of sandbox/paper soak tests, broker outage drills, clock-skew tests, and partial-fill tests.

## Operations

- [ ] Deploy the strategy runner independently across fault domains with a single-leader lease per strategy.
- [ ] Add metrics for signal lag, quote age, order latency, rejection rate, reconciliation drift, P&L, exposure, and queue depth.
- [ ] Page an on-call engineer for live execution failures; maintain 24×7 security contacts and market-hours trading coverage.
- [ ] Define RTO/RPO, fail-closed behaviour, maintenance windows, status communication, and customer support escalation.
- [ ] Conduct a controlled canary with tiny notional limits and named approvers before increasing exposure.
