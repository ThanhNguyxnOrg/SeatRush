package inventory

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrSeatUnavailable = errors.New("one or more seats are unavailable")
	ErrEmptySelection  = errors.New("at least one seat must be selected")
)

type SeatPrice struct {
	SeatID     uuid.UUID
	PriceCents int64
	Currency   string
}

type Service struct{}

func NewService() *Service {
	return &Service{}
}

// SortAndDedupeSeatIDs enforces deterministic lock ordering to prevent deadlocks
// on overlapping multi-seat hold requests (e.g. [A,B] vs [B,A]).
func SortAndDedupeSeatIDs(seatIDs []uuid.UUID) []uuid.UUID {
	sorted := make([]uuid.UUID, len(seatIDs))
	copy(sorted, seatIDs)
	slices.SortFunc(sorted, func(a, b uuid.UUID) int {
		return bytes.Compare(a[:], b[:])
	})
	return slices.Compact(sorted)
}

// HoldSeats atomically transitions all requested seats from 'available' to 'held'
// inside the caller's PostgreSQL transaction. All-or-nothing.
func (s *Service) HoldSeats(
	ctx context.Context,
	tx pgx.Tx,
	eventID, holdID uuid.UUID,
	seatIDs []uuid.UUID,
	expiresAt time.Time,
) ([]SeatPrice, error) {
	ordered := SortAndDedupeSeatIDs(seatIDs)
	if len(ordered) == 0 {
		return nil, ErrEmptySelection
	}

	tag, err := tx.Exec(ctx, `
		UPDATE seats
		SET status = 'held',
		    hold_id = $1,
		    hold_expires_at = $2,
		    version = version + 1,
		    updated_at = now()
		WHERE event_id = $3
		  AND id = ANY($4)
		  AND status = 'available'
	`, holdID, expiresAt, eventID, ordered)
	if err != nil {
		return nil, fmt.Errorf("hold seats update: %w", err)
	}
	if tag.RowsAffected() != int64(len(ordered)) {
		return nil, ErrSeatUnavailable
	}

	rows, err := tx.Query(ctx, `
		SELECT st.id, sec.price_cents, sec.currency
		FROM seats st
		JOIN sections sec ON sec.id = st.section_id
		WHERE st.event_id = $1 AND st.id = ANY($2)
		ORDER BY st.id ASC
	`, eventID, ordered)
	if err != nil {
		return nil, fmt.Errorf("fetch seat prices: %w", err)
	}
	defer rows.Close()

	prices := make([]SeatPrice, 0, len(ordered))
	for rows.Next() {
		var p SeatPrice
		if err := rows.Scan(&p.SeatID, &p.PriceCents, &p.Currency); err != nil {
			return nil, fmt.Errorf("scan seat price: %w", err)
		}
		prices = append(prices, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(prices) != len(ordered) {
		return nil, ErrSeatUnavailable
	}
	return prices, nil
}

// ReleaseSeats returns held seats belonging to holdID back to 'available'.
func (s *Service) ReleaseSeats(ctx context.Context, tx pgx.Tx, holdID uuid.UUID, seatIDs []uuid.UUID) error {
	ordered := SortAndDedupeSeatIDs(seatIDs)
	if len(ordered) == 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `
		UPDATE seats
		SET status = 'available',
		    hold_id = NULL,
		    hold_expires_at = NULL,
		    version = version + 1,
		    updated_at = now()
		WHERE id = ANY($1)
		  AND hold_id = $2
		  AND status = 'held'
	`, ordered, holdID)
	if err != nil {
		return fmt.Errorf("release seats: %w", err)
	}
	return nil
}

// ConfirmSeats marks held seats belonging to holdID as permanently 'sold'.
func (s *Service) ConfirmSeats(ctx context.Context, tx pgx.Tx, holdID uuid.UUID, seatIDs []uuid.UUID) error {
	ordered := SortAndDedupeSeatIDs(seatIDs)
	if len(ordered) == 0 {
		return ErrEmptySelection
	}
	tag, err := tx.Exec(ctx, `
		UPDATE seats
		SET status = 'sold',
		    hold_expires_at = NULL,
		    version = version + 1,
		    updated_at = now()
		WHERE id = ANY($1)
		  AND hold_id = $2
		  AND status = 'held'
	`, ordered, holdID)
	if err != nil {
		return fmt.Errorf("confirm seats: %w", err)
	}
	if tag.RowsAffected() != int64(len(ordered)) {
		return ErrSeatUnavailable
	}
	return nil
}
