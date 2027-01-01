# SeatRush

An open-source, high-concurrency event ticketing and reservation engine built in Go to survive flash sales without overselling.

## Why SeatRush

Distributed locks expire at the worst possible time. SeatRush treats **PostgreSQL** as the authoritative source of truth for seat ownership while **Redis** absorbs traffic spikes, powers the FIFO waiting room, and accelerates reads. **NATS JetStream** and a separate worker binary handle transactional outbox relay, hold expiration, and payment reconciliation.

### Engineering Targets
- **0 oversold seats** — enforced by conditional atomic `UPDATE`s and a partial unique index (`WHERE active = true`).
- **1 winner per seat** — concurrent holds return strictly one `201 Created` and `409 Conflict` for all others.
- **10k+ concurrent users** — benchmark target with reproducible k6 scripts (scaled profiles included for local machines).
- **99.9% availability** — target SLO exercised with worker-kill and Redis-restart drills.

*(Targets are not claimed as measured results until committed with hardware specs in `PERF.md`.)*

## Architecture

- `cmd/api` — Go modular monolith HTTP server (`gateway`, `waitingroom`, `event`, `inventory`, `booking`, `payment`).
- `cmd/worker` — Separate background worker binary (outbox relay, expiration reaper, payment reconciliation).
- `PostgreSQL 16` — Authoritative state, reservation state machine, outbox table, idempotency keys.
- `Redis 7` — FIFO waiting room sorted sets, rate limiting, short-TTL cache-aside.
- `NATS JetStream` — Durable `WorkQueue` streams with `Nats-Msg-Id` publish deduplication.
- `Prometheus + Grafana` — Live metrics for queue depth, hold conflicts, expirations, reconciliations, and DB pool wait.

See [GLOSSARY.md](./GLOSSARY.md) for domain terminology and [docs/adr/](./docs/adr/) for key architectural decisions.

## Quick Start

```bash
# 1. Start core infrastructure
docker compose up -d postgres redis nats

# 2. Run database migrations
docker compose --profile tools run --rm migrate up

# 3. Seed sample event (3 sections, 500 seats)
go run ./cmd/seed

# 4. Run API and worker
go run ./cmd/api
go run ./cmd/worker
```

## Tests

```bash
go test -race ./...
go vet ./...
```
