---
status: accepted
---

# NATS JetStream over Kafka for V1 Messaging

V1 uses NATS JetStream as the message broker for asynchronous reservation events, expiration dispatch, payment webhook processing, and notifications.

## Considered Options

- **Apache Kafka**: industry standard for massive multi-consumer event streaming and long-term replay, but brings heavier JVM/KRaft operational footprint for local Docker, CI, and solo/small-team chaos tests.
- **Redis Streams only**: fewer moving parts, but couples messaging availability and persistence directly to the cache/queue Redis instance we deliberately chaos-restart.
- **NATS JetStream (chosen)**: lightweight single Go binary, built-in `WorkQueue` retention (messages deleted after explicit ack), `AckWait` automatic redelivery on worker crash, and server-side deduplication via `Nats-Msg-Id` within a configurable duplicate window.

## Consequences

- Worker handlers must still be idempotent in PostgreSQL because JetStream delivers *at-least-once*.
- A broker interface (`internal/platform/broker`) isolates JetStream specifics in case a future benchmark justifies evaluating Kafka.
