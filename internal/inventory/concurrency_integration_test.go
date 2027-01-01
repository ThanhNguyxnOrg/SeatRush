//go:build integration

package inventory

import (
	"context"
	"errors"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://seatrush:seatrush@localhost:5432/seatrush?sslmode=disable"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Fatalf("ping db: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func seedTestSeats(t *testing.T, ctx context.Context, pool *pgxpool.Pool, count int) (uuid.UUID, []uuid.UUID) {
	t.Helper()
	var eventID, sectionID uuid.UUID
	slug := "test-" + uuid.New().String()[:8]
	if err := pool.QueryRow(ctx, `
		INSERT INTO events (slug, name, venue_name, starts_at, sale_starts_at, status)
		VALUES ($1, 'Race Test Event', 'Test Arena', now() + interval '1 day', now() - interval '1 hour', 'on_sale')
		RETURNING id
	`, slug).Scan(&eventID); err != nil {
		t.Fatalf("insert event: %v", err)
	}
	if err := pool.QueryRow(ctx, `
		INSERT INTO sections (event_id, name, price_cents, currency, sort_order)
		VALUES ($1, 'VIP', 10000, 'USD', 1)
		RETURNING id
	`, eventID).Scan(&sectionID); err != nil {
		t.Fatalf("insert section: %v", err)
	}
	ids := make([]uuid.UUID, 0, count)
	for i := 0; i < count; i++ {
		var sid uuid.UUID
		if err := pool.QueryRow(ctx, `
			INSERT INTO seats (event_id, section_id, row_label, seat_number, label, status)
			VALUES ($1, $2, 'A', $3, $4, 'available')
			RETURNING id
		`, eventID, sectionID, i+1, uuid.New().String()[:8]).Scan(&sid); err != nil {
			t.Fatalf("insert seat: %v", err)
		}
		ids = append(ids, sid)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM events WHERE id = $1`, eventID)
	})
	return eventID, ids
}

func TestHoldSeats_200ConcurrentCallersOneWinner(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	eventID, seatIDs := seedTestSeats(t, ctx, pool, 1)
	svc := NewService()

	const contenders = 200
	var wins atomic.Int32
	var conflicts atomic.Int32
	var errs atomic.Int32

	start := make(chan struct{})
	var wg sync.WaitGroup
	wg.Add(contenders)
	for i := 0; i < contenders; i++ {
		go func() {
			defer wg.Done()
			<-start
			tx, err := pool.Begin(ctx)
			if err != nil {
				errs.Add(1)
				return
			}
			defer func() { _ = tx.Rollback(ctx) }()

			_, err = svc.HoldSeats(ctx, tx, eventID, uuid.New(), seatIDs, time.Now().Add(5*time.Minute))
			switch {
			case err == nil:
				if cerr := tx.Commit(ctx); cerr == nil {
					wins.Add(1)
				} else {
					errs.Add(1)
				}
			case errors.Is(err, ErrSeatUnavailable):
				conflicts.Add(1)
			default:
				errs.Add(1)
			}
		}()
	}

	close(start)
	wg.Wait()

	if wins.Load() != 1 || conflicts.Load() != contenders-1 || errs.Load() != 0 {
		t.Fatalf("expected 1 win / %d conflicts / 0 errs, got %d / %d / %d",
			contenders-1, wins.Load(), conflicts.Load(), errs.Load())
	}
}

func TestHoldSeats_OverlappingMultiSeatNoDeadlock(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	eventID, seatIDs := seedTestSeats(t, ctx, pool, 2)
	svc := NewService()

	a, b := seatIDs[0], seatIDs[1]
	orders := [][]uuid.UUID{{a, b}, {b, a}}

	var wins atomic.Int32
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := 0; i < 40; i++ {
		wg.Add(1)
		sel := orders[i%2]
		go func(seats []uuid.UUID) {
			defer wg.Done()
			<-start
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Errorf("begin tx: %v", err)
				return
			}
			defer func() { _ = tx.Rollback(ctx) }()
			if _, err := svc.HoldSeats(ctx, tx, eventID, uuid.New(), seats, time.Now().Add(5*time.Minute)); err == nil {
				if err := tx.Commit(ctx); err == nil {
					wins.Add(1)
				}
			} else if !errors.Is(err, ErrSeatUnavailable) {
				t.Errorf("unexpected error (possible deadlock): %v", err)
			}
		}(sel)
	}
	close(start)
	wg.Wait()

	if wins.Load() != 1 {
		t.Fatalf("expected strictly 1 winner across overlapping pairs, got %d", wins.Load())
	}
}
