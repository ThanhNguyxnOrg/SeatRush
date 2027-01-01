---
status: accepted
---

# Transactional Outbox and Idempotent Payment Saga

Because SeatRush cannot span an atomic transaction across PostgreSQL, NATS JetStream, and an external payment provider, every state-changing booking or payment write records an outbox row in the same PostgreSQL transaction, and a relay worker publishes it to JetStream with `Nats-Msg-Id = outbox.id`.

## Consequences

- Eliminates dual-write drift where a database commit succeeds but the broker publish fails (or vice versa).
- Payment callbacks are processed strictly via an `idempotency_keys` table and monotonic reservation state transitions (`pending_payment -> confirmed | expired | cancelled | failed`).
- A periodic reconciliation worker checks reservations stuck in `payment_processing` or `expired` with an associated payment intent to catch "money deducted, callback lost" scenarios.
