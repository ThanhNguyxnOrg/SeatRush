//go:build integration

package worker

import (
	"context"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/booking"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/inventory"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/payment"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func testWorkerDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://seatrush:seatrush@localhost:5432/seatrush?sslmode=disable"
	}
	pool, err := pgxpool.New(context.Background(), dsn)
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	if err := pool.Ping(context.Background()); err != nil {
		t.Fatalf("ping db: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestExpirationAndReconciliationLifecycle(t *testing.T) {
	ctx := context.Background()
	pool := testWorkerDB(t)

	var eventID, sectionID, seat1, seat2 uuid.UUID
	slug := "worker-test-" + uuid.New().String()[:8]
	if err := pool.QueryRow(ctx, `
		INSERT INTO events (slug, name, venue_name, starts_at, sale_starts_at, status)
		VALUES ($1, 'Worker Test Event', 'Arena', now() + interval '1 day', now() - interval '1 hour', 'on_sale')
		RETURNING id
	`, slug).Scan(&eventID); err != nil {
		t.Fatalf("insert event: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM events WHERE id = $1`, eventID)
	})
	if err := pool.QueryRow(ctx, `
		INSERT INTO sections (event_id, name, price_cents, currency, sort_order)
		VALUES ($1, 'Floor', 8000, 'USD', 1) RETURNING id
	`, eventID).Scan(&sectionID); err != nil {
		t.Fatalf("insert section: %v", err)
	}
	for i, dst := range []*uuid.UUID{&seat1, &seat2} {
		if err := pool.QueryRow(ctx, `
			INSERT INTO seats (event_id, section_id, row_label, seat_number, label, status)
			VALUES ($1, $2, 'A', $3, $4, 'available') RETURNING id
		`, eventID, sectionID, i+1, uuid.New().String()[:8]).Scan(dst); err != nil {
			t.Fatalf("insert seat: %v", err)
		}
	}

	inv := inventory.NewService()
	pay := payment.NewService(pool, inv, "secret", nil)
	runner := NewRunner(pool, inv, pay, nil, nil, slog.Default())

	// 1. Expired unpaid hold returns seat to available.
	bookExp := booking.NewService(pool, inv, nil, 1*time.Millisecond, 6, nil)
	res1, err := bookExp.CreateHold(ctx, booking.CreateHoldRequest{
		EventID: eventID, UserID: "buyer-exp", SeatIDs: []uuid.UUID{seat1},
	})
	if err != nil {
		t.Fatalf("create expired hold: %v", err)
	}
	time.Sleep(15 * time.Millisecond)
	if n, err := runner.ExpireReservations(ctx, 20); err != nil || n == 0 {
		t.Fatalf("expected expiration > 0, got n=%d err=%v", n, err)
	}
	var st1 string
	_ = pool.QueryRow(ctx, `SELECT status FROM seats WHERE id = $1`, seat1).Scan(&st1)
	if st1 != "available" {
		t.Fatalf("expected seat1 available after expiration, got %s", st1)
	}
	var r1Status string
	_ = pool.QueryRow(ctx, `SELECT status FROM reservations WHERE id = $1`, res1.ID).Scan(&r1Status)
	if r1Status != string(booking.StatusExpired) {
		t.Fatalf("expected reservation expired, got %s", r1Status)
	}

	// 2. Dropped payment callback is recovered by reconciliation worker.
	bookLive := booking.NewService(pool, inv, nil, 5*time.Minute, 6, nil)
	res2, err := bookLive.CreateHold(ctx, booking.CreateHoldRequest{
		EventID: eventID, UserID: "buyer-rec", SeatIDs: []uuid.UUID{seat2},
	})
	if err != nil {
		t.Fatalf("create live hold: %v", err)
	}
	if _, err := pay.StartCheckout(ctx, res2.ID, "idem-"+res2.ID.String(), "dropped_callback"); err != nil {
		t.Fatalf("checkout dropped_callback: %v", err)
	}
	// Backdate updated_at so reconciler picks it up immediately.
	_, _ = pool.Exec(ctx, `UPDATE reservations SET updated_at = now() - interval '30 seconds' WHERE id = $1`, res2.ID)
	if n, err := runner.ReconcilePayments(ctx, 20); err != nil || n == 0 {
		t.Fatalf("expected reconciliation > 0, got n=%d err=%v", n, err)
	}
	var ticketCount int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM tickets WHERE reservation_id = $1`, res2.ID).Scan(&ticketCount)
	if ticketCount != 1 {
		t.Fatalf("expected 1 issued ticket after reconciliation, got %d", ticketCount)
	}
}
