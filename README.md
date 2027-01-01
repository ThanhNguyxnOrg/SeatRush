<p align="center">
  <img src="./docs/assets/social-preview.png" alt="SeatRush — High-concurrency event ticketing engine" width="100%" />
</p>

# SeatRush

An open-source, high-concurrency event ticketing and reservation engine built in Go to survive flash sales without overselling.

![CI](https://github.com/ThanhNguyxnOrg/SeatRush/actions/workflows/ci.yml/badge.svg)

## Why SeatRush

Distributed locks expire at the worst possible time. SeatRush treats **PostgreSQL** as the authoritative source of truth for seat ownership while **Redis** absorbs traffic spikes, powers the fair FIFO waiting room, and accelerates reads. **NATS JetStream** and a separate worker binary handle transactional outbox relay, hold expiration, and payment reconciliation.

```mermaid
flowchart LR
    Client["Next.js / k6 Clients"] --> GW["Gateway (Rate Limit + HMAC Admission Token)"]
    GW --> WR["Virtual Waiting Room (Redis Sorted Set)"]
    GW --> API["Go API (Modular Monolith)"]
    API --> PG[("PostgreSQL 16 (Authoritative Source of Truth)")]
    API --> RD[("Redis 7 (Queue + Cache-Aside)")]
    Worker["Go Worker Binary"] --> PG
    Worker --> NATS["NATS JetStream (WorkQueue + Msg-Id Dedup)"]
    Worker --> WR
    API --> Prom["Prometheus + Grafana"]
    Worker --> Prom
```

### Engineering Targets
| Metric | Target | Enforcement / Verification |
|---|---|---|
| Oversold seats | **0** | Atomic conditional `UPDATE` + partial unique index `WHERE active = true` |
| Winners per seat | **1** | 200-goroutine concurrency test (`internal/inventory/concurrency_integration_test.go`) |
| Deadlock safety | **0 deadlocks** | Deterministic ascending `seat_id` ordering + overlapping pair test |
| Concurrent users | **10k+** | k6 benchmark target (`tests/load/flash-sale.js`, `local` & `flash-sale-10k` profiles) |
| Availability SLO | **99.9%** | Chaos scripts (`tests/chaos/kill-worker.ps1`, `tests/chaos/restart-redis.ps1`) |

*(Target SLOs and `10k+` VU numbers are goals, not claimed results until measured and recorded with hardware specs in [PERF.md](./PERF.md).)*

## Repository Layout

- `cmd/api` — HTTP server (`gateway`, `waitingroom`, `event`, `inventory`, `booking`, `payment`, `/metrics`)
- `cmd/worker` — Separate worker binary (outbox relay, expiration reaper, payment reconciliation, queue admitter)
- `cmd/seed` — Seeds a sample concert event with 3 sections (`VIP`, `Floor`, `Balcony`) and 500 seats
- `migrations/` — SQL migrations including the partial unique active-seat invariant
- `web/` — Next.js App Router interactive showcase (waiting room, live seat map, hold countdown, payment mode switcher)
- `deploy/docker/` — Prometheus config, SLO alert rules, and auto-provisioned Grafana dashboard
- `tests/load/` — k6 flash-sale scenarios
- `tests/chaos/` — Redis restart, worker kill, and SQL oversell audit query
- `docs/adr/` — Architecture Decision Records ([0001](./docs/adr/0001-postgresql-authoritative-inventory.md)–[0004](./docs/adr/0004-transactional-outbox-and-idempotent-payment-saga.md))

## Quick Start

```bash
# 1. Start PostgreSQL, Redis, NATS JetStream, Prometheus, and Grafana
make up

# 2. Apply migrations & seed 500 seats
make migrate
make seed

# 3. Run API, Worker, and Next.js showcase (in separate terminals)
make api
make worker
make web
```

- Web UI: `http://localhost:3000`
- API Health / Metrics: `http://localhost:8080/healthz` · `http://localhost:8080/metrics`
- Grafana Dashboard: `http://localhost:3001` (`admin` / `admin`)

## Testing & Verification

```bash
# Unit tests with race detector
make test

# Integration concurrency, deadlock, expiration & reconciliation tests (requires Postgres)
make test-integration

# SQL oversell invariant audit (must return 0 rows)
make audit

# k6 load test (Docker profile)
make load-local
```
