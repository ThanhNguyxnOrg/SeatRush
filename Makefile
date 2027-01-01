.PHONY: up down migrate seed api worker test test-integration audit load-local load-10k web

up:
	docker compose up -d postgres redis nats prometheus grafana

down:
	docker compose down

migrate:
	docker compose --profile tools run --rm migrate up

seed:
	go run ./cmd/seed

api:
	go run ./cmd/api

worker:
	go run ./cmd/worker

test:
	go vet ./...
	go test -race -v ./...

test-integration:
	go test -race -tags=integration -v ./internal/inventory ./internal/worker

audit:
	docker exec -i seatrush-postgres psql -U seatrush -d seatrush < tests/chaos/audit-oversell.sql

load-local:
	docker compose --profile loadtest run --rm -e PROFILE=local k6 run /scripts/flash-sale.js

load-10k:
	docker compose --profile loadtest run --rm -e PROFILE=flash-sale-10k k6 run /scripts/flash-sale.js

web:
	cd web && npm run dev
