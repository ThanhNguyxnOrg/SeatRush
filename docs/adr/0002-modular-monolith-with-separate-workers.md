---
status: accepted
---

# Modular Monolith with Separate Worker Processes

We are starting SeatRush as a single Go modular monolith with strict internal package boundaries (`gateway`, `waitingroom`, `event`, `inventory`, `booking`, `payment`, `worker`), deployed as two separate binaries (`cmd/api` and `cmd/worker`) backed by the same repository and schema.

## Considered Options

- **Microservices from day one**: multiplies network hops, deployment manifests, distributed tracing overhead, and schema coordination cost before any measured bottleneck justifies the split.
- **Single-process monolith with embedded background goroutines**: blurs failure domains; crashing or scaling HTTP handlers disrupts expiration and reconciliation workers.
- **Modular monolith + separate worker binary (chosen)**: keeps ACID transactions possible between `inventory`, `booking`, and the outbox table while allowing independent horizontal scaling and chaos-testing of workers.

## Consequences

- Cross-module calls happen in-process via Go interfaces, not HTTP/gRPC.
- Each module owns its own tables by convention so a future service extraction stays bounded.
