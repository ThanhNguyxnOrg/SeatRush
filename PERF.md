# Performance Budgets & Benchmark Ledger: SeatRush

> Rule: Measure before optimizing. Every kept optimization records a before/after baseline taken under identical conditions, with hardware specs and commit SHA.

## 1. Correctness Gates (Non-Negotiable)

| Invariant | Target | How Checked |
|---|---|---|
| Oversold seats | `0` | `tests/chaos/audit-oversell.sql` after every benchmark |
| Winners per seat | `1` | Partial unique index + concurrency integration test |
| Stuck expired holds | `0` older than `expires_at + 60s` | Worker expiration metric + SQL check |

## 2. Backend & Infrastructure Targets (Budgets)

| Surface | Metric | Target (local `smoke` / `10k` cluster) |
|---|---|---|
| `GET /api/v1/events/{id}/seats` (cache hit) | p95 / p99 | `< 25ms` / `< 60ms` |
| `GET /api/v1/events/{id}/seats` (DB fallback) | p95 / p99 | `< 120ms` / `< 250ms` |
| `POST /api/v1/events/{id}/queue/join` | p95 / p99 | `< 50ms` / `< 120ms` |
| `POST /api/v1/reservations` (atomic hold) | p95 / p99 | `< 150ms` / `< 350ms` |
| `POST /api/v1/webhooks/payment` | p95 / p99 | `< 100ms` / `< 250ms` |
| Hold expiration lag | max | `<= 15s` past deadline |
| Payment reconciliation lag | max | `<= 60s` for dropped callback |
| Availability SLO (under chaos drills) | target | `99.9%` (to be verified on cluster) |

*Note: All numbers above are V1 targets/budgets, not yet measured results.*

## 3. PostgreSQL & Pool Guardrails

- Size `pgxpool` so `api_replicas * max_conns + worker_replicas * max_conns <= postgres max_connections * 0.8`.
- Never hold a DB transaction open across Redis, NATS, or HTTP calls.
- Verify hot queries with `EXPLAIN (ANALYZE, BUFFERS)` before adding indexes.
- Partial indexes keep `reservation_items (seat_id) WHERE active = true` and `outbox_events (id) WHERE published_at IS NULL` small.

## 4. Next.js Core Web Vitals Targets

| Metric | Target |
|---|---|
| **LCP** | `<= 2.5s` |
| **INP** | `<= 200ms` |
| **CLS** | `<= 0.1` |
| Initial JS bundle | `< 200KB` gzipped |
| Initial CSS | `< 50KB` gzipped |

## 5. Experiment Ledger

| Date | Commit | Hardware | Idea | Baseline → Result | Verdict | Why |
|---|---|---|---|---|---|---|
| — | — | — | *(No benchmarks run yet)* | — | — | — |
