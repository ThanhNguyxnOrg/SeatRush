<p align="center">
  <img src="./docs/assets/social-preview.png" alt="SeatRush — High-concurrency event ticketing engine" width="100%" />
</p>

<h1 align="center">SeatRush</h1>

<p align="center">
  An open-source, high-concurrency event ticketing and reservation engine built in Go to survive flash sales without overselling.
</p>

<p align="center">
  <a href="https://github.com/ThanhNguyxnOrg/SeatRush/actions/workflows/ci.yml"><img src="https://github.com/ThanhNguyxnOrg/SeatRush/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/ThanhNguyxnOrg/SeatRush/actions/workflows/github-code-scanning/codeql"><img src="https://github.com/ThanhNguyxnOrg/SeatRush/actions/workflows/github-code-scanning/codeql/badge.svg" alt="CodeQL" /></a>
</p>

## Why SeatRush

Distributed locks expire at the worst possible time. SeatRush treats **PostgreSQL** as the authoritative source of truth for seat ownership while **Redis** absorbs traffic spikes, powers the fair FIFO waiting room, and accelerates reads. **NATS JetStream** and a separate worker binary handle transactional outbox relay, hold expiration, and payment reconciliation.

## Interface & Flow Preview

Captured from the live Next.js App Router frontend (`web/`) built with the Overprint concert-bill design system and scroll-driven interactions.

### 1. Landing & Layered Scroll Hero (`/`)
![SeatRush Landing Hero](./docs/assets/demo-home.jpg)

### 2. Virtual Waiting Room — FIFO Queue & Admission Token (`/events/[id]/queue`)
![SeatRush Virtual Waiting Room](./docs/assets/demo-waiting-room.jpg)

### 3. Interactive Seat Map, Hold Countdown & Recovery (`/events/[id]`)
![SeatRush Interactive Seat Map](./docs/assets/demo-seat-map.jpg)

## Architecture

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

### Engineering Invariants & Targets

| Metric | Target | Current Verification Status |
|---|---|---|
| Oversold seats | **0** | Verified in CI on `postgres:16-alpine` (`tests/chaos/audit-oversell.sql` returns 0 rows) |
| Winners per seat | **1** | Verified in CI: 200 concurrent goroutines race for 1 seat → 1 win / 199 `ErrSeatUnavailable` |
| Deadlock safety | **0 deadlocks** | Verified in CI: 40 concurrent `[A,B]` vs `[B,A]` holds with sorted lock ordering |
| Hold expiration & reconciliation | **Automated** | Verified in CI: expired holds release to `available`; dropped callbacks reconcile to issued tickets |
| Concurrent users | **10k+** | k6 benchmark target (`tests/load/flash-sale.js`, `local` & `flash-sale-10k` profiles) |
| Availability SLO | **99.9%** | Target SLO exercised with chaos scripts (`kill-worker.ps1`, `restart-redis.ps1`) |

*(Target `10k+` VU and `99.9%` SLO numbers are goals, not claimed production benchmarks until recorded with hardware specs in [PERF.md](./PERF.md).)*

## Repository Layout

- `cmd/api` — HTTP server (`gateway`, `waitingroom`, `event`, `inventory`, `booking`, `payment`, `/metrics`)
- `cmd/worker` — Separate worker binary (outbox relay, expiration reaper, payment reconciliation, queue admitter)
- `cmd/seed` — Seeds a sample concert event with 3 sections (`VIP`, `Floor`, `Balcony`) and 500 seats
- `migrations/` — SQL migrations including the partial unique active-seat invariant (`WHERE active = true`)
- `web/` — Next.js 15 App Router frontend (layered hero, pinned ticket registration stage, horizontal flow rail, waiting room, interactive seat map)
- `deploy/docker/` — Prometheus config, SLO alert rules, and auto-provisioned Grafana dashboard
- `tests/load/` — k6 flash-sale scenarios (`local` & `flash-sale-10k`)
- `tests/chaos/` — Redis restart, worker kill, and SQL oversell audit query
- `docs/adr/` — Architecture Decision Records ([0001](./docs/adr/0001-postgresql-authoritative-inventory.md)–[0004](./docs/adr/0004-transactional-outbox-and-idempotent-payment-saga.md))
- `docs/assets/` — Brand logo marks, compressed `1280×640` GitHub social preview, and UI demo screenshots
- [GLOSSARY.md](./GLOSSARY.md) — Canonical domain vocabulary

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

- Web UI: `http://localhost:3000` (auto-connects to Live Go API when running, or runs Interactive Sandbox mode when offline)
- API Health / Metrics: `http://localhost:8080/healthz` · `http://localhost:8080/readyz` · `http://localhost:8080/metrics`
- Prometheus: `http://localhost:9090`
- Grafana Dashboard: `http://localhost:3001` (`admin` / `admin`)

## Testing & Chaos Drills

```bash
# Unit tests with race detector
make test

# Integration concurrency, deadlock, expiration & reconciliation tests (requires Postgres + Redis)
make test-integration

# SQL oversell invariant audit (must return 0 rows)
make audit

# k6 load tests (via Docker Compose loadtest profile)
make load-local
make load-10k

# Chaos drills (PowerShell)
./tests/chaos/restart-redis.ps1
./tests/chaos/kill-worker.ps1
```
