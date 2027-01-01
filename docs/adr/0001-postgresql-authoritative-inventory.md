---
status: accepted
---

# PostgreSQL as the Authoritative Inventory Source of Truth

SeatRush must guarantee zero overselling and exactly one winner per seat even when Redis restarts, partitions, or loses ephemeral keys. Therefore, PostgreSQL owns all seat state transitions and enforces invariants directly via conditional atomic `UPDATE`s, row-level locks (`FOR UPDATE SKIP LOCKED` for worker batches), and a partial unique index on active holds (`WHERE status IN ('pending_payment', 'confirmed')`).

## Considered Options

- **Redis distributed lock (Redlock) as primary gate**: faster in the happy path, but lock expiry during GC pauses or Redis failover can allow double-holds and requires complex fencing tokens anyway.
- **PostgreSQL authoritative + Redis coordination/cache (chosen)**: Redis absorbs read traffic, serves the waiting room queue, and applies early rate limiting/backpressure, while PostgreSQL alone decides who owns a seat.

## Consequences

- Redis downtime degrades throughput and waiting-room UX, never inventory correctness.
- Every hold write touches PostgreSQL, so connection pool sizing (or PgBouncer) and short transactions are mandatory under 10k+ concurrent load.
