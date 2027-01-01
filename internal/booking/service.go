package booking

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/inventory"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/metrics"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotFound          = errors.New("reservation not found")
	ErrTooManySeats      = errors.New("too many seats requested")
	ErrIllegalTransition = errors.New("illegal reservation state transition")
)

type Reservation struct {
	ID              uuid.UUID   `json:"id"`
	EventID         uuid.UUID   `json:"event_id"`
	UserID          string      `json:"user_id"`
	Status          Status      `json:"status"`
	TotalCents      int64       `json:"total_cents"`
	Currency        string      `json:"currency"`
	PaymentIntentID *string     `json:"payment_intent_id,omitempty"`
	SeatIDs         []uuid.UUID `json:"seat_ids"`
	ExpiresAt       time.Time   `json:"expires_at"`
	CreatedAt       time.Time   `json:"created_at"`
}

type CreateHoldRequest struct {
	EventID uuid.UUID   `json:"event_id"`
	UserID  string      `json:"user_id"`
	SeatIDs []uuid.UUID `json:"seat_ids"`
}

type Service struct {
	pool             *pgxpool.Pool
	inv              *inventory.Service
	metrics          *metrics.Metrics
	holdTTL          time.Duration
	maxSeatsPerOrder int
	onSeatChange     func(ctx context.Context, eventID uuid.UUID)
}

func NewService(
	pool *pgxpool.Pool,
	inv *inventory.Service,
	m *metrics.Metrics,
	holdTTL time.Duration,
	maxSeatsPerOrder int,
	onSeatChange func(ctx context.Context, eventID uuid.UUID),
) *Service {
	return &Service{
		pool:             pool,
		inv:              inv,
		metrics:          m,
		holdTTL:          holdTTL,
		maxSeatsPerOrder: maxSeatsPerOrder,
		onSeatChange:     onSeatChange,
	}
}

// CreateHold executes the atomic hold, creates reservation + reservation_items,
// and appends a reservation.held outbox row in a single PostgreSQL transaction.
func (s *Service) CreateHold(ctx context.Context, req CreateHoldRequest) (Reservation, error) {
	ordered := inventory.SortAndDedupeSeatIDs(req.SeatIDs)
	if len(ordered) == 0 {
		return Reservation{}, inventory.ErrEmptySelection
	}
	if len(ordered) > s.maxSeatsPerOrder {
		return Reservation{}, ErrTooManySeats
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return Reservation{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	reservationID := uuid.New()
	expiresAt := time.Now().UTC().Add(s.holdTTL)

	prices, err := s.inv.HoldSeats(ctx, tx, req.EventID, reservationID, ordered, expiresAt)
	if err != nil {
		s.recordHoldMetric("conflict")
		return Reservation{}, err
	}

	var totalCents int64
	currency := "USD"
	for _, p := range prices {
		totalCents += p.PriceCents
		if p.Currency != "" {
			currency = p.Currency
		}
	}

	var createdAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO reservations (id, event_id, user_id, status, total_cents, currency, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING created_at
	`, reservationID, req.EventID, req.UserID, StatusPendingPayment, totalCents, currency, expiresAt).Scan(&createdAt)
	if err != nil {
		s.recordHoldMetric("error")
		return Reservation{}, fmt.Errorf("insert reservation: %w", err)
	}

	for _, p := range prices {
		_, err := tx.Exec(ctx, `
			INSERT INTO reservation_items (reservation_id, event_id, seat_id, price_cents, active)
			VALUES ($1, $2, $3, $4, true)
		`, reservationID, req.EventID, p.SeatID, p.PriceCents)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				s.recordHoldMetric("conflict")
				return Reservation{}, inventory.ErrSeatUnavailable
			}
			s.recordHoldMetric("error")
			return Reservation{}, fmt.Errorf("insert reservation item: %w", err)
		}
	}

	payload, _ := json.Marshal(map[string]any{
		"reservation_id": reservationID,
		"event_id":       req.EventID,
		"user_id":        req.UserID,
		"seat_ids":       ordered,
		"expires_at":     expiresAt,
	})
	if err := WriteOutbox(ctx, tx, "reservation", reservationID, "reservation.held", payload); err != nil {
		s.recordHoldMetric("error")
		return Reservation{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		s.recordHoldMetric("error")
		return Reservation{}, fmt.Errorf("commit hold tx: %w", err)
	}

	s.recordHoldMetric("ok")
	if s.onSeatChange != nil {
		s.onSeatChange(ctx, req.EventID)
	}

	return Reservation{
		ID:         reservationID,
		EventID:    req.EventID,
		UserID:     req.UserID,
		Status:     StatusPendingPayment,
		TotalCents: totalCents,
		Currency:   currency,
		SeatIDs:    ordered,
		ExpiresAt:  expiresAt,
		CreatedAt:  createdAt,
	}, nil
}

func (s *Service) GetReservation(ctx context.Context, reservationID uuid.UUID) (Reservation, error) {
	var r Reservation
	var status string
	err := s.pool.QueryRow(ctx, `
		SELECT id, event_id, user_id, status, total_cents, currency, payment_intent_id, expires_at, created_at
		FROM reservations
		WHERE id = $1
	`, reservationID).Scan(
		&r.ID, &r.EventID, &r.UserID, &status, &r.TotalCents, &r.Currency, &r.PaymentIntentID, &r.ExpiresAt, &r.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return Reservation{}, ErrNotFound
	}
	if err != nil {
		return Reservation{}, fmt.Errorf("get reservation: %w", err)
	}
	r.Status = Status(status)

	rows, err := s.pool.Query(ctx, `
		SELECT seat_id FROM reservation_items WHERE reservation_id = $1 ORDER BY seat_id ASC
	`, reservationID)
	if err != nil {
		return Reservation{}, fmt.Errorf("get reservation items: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var sid uuid.UUID
		if err := rows.Scan(&sid); err != nil {
			return Reservation{}, err
		}
		r.SeatIDs = append(r.SeatIDs, sid)
	}
	return r, rows.Err()
}

func WriteOutbox(ctx context.Context, tx pgx.Tx, aggregateType string, aggregateID uuid.UUID, eventType string, payload []byte) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
		VALUES ($1, $2, $3, $4)
	`, aggregateType, aggregateID, eventType, payload)
	if err != nil {
		return fmt.Errorf("write outbox %s: %w", eventType, err)
	}
	return nil
}

func (s *Service) recordHoldMetric(outcome string) {
	if s.metrics != nil {
		s.metrics.HoldAttemptsTotal.WithLabelValues(outcome).Inc()
	}
}

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) CreateHold(w http.ResponseWriter, r *http.Request) {
	var body struct {
		EventID uuid.UUID   `json:"event_id"`
		SeatIDs []uuid.UUID `json:"seat_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	userID := r.Header.Get("X-User-ID")
	if userID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-User-ID"})
		return
	}

	res, err := h.svc.CreateHold(r.Context(), CreateHoldRequest{
		EventID: body.EventID,
		UserID:  userID,
		SeatIDs: body.SeatIDs,
	})
	switch {
	case err == nil:
		writeJSON(w, http.StatusCreated, res)
	case errors.Is(err, inventory.ErrSeatUnavailable):
		writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
	case errors.Is(err, inventory.ErrEmptySelection), errors.Is(err, ErrTooManySeats):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to create hold"})
	}
}

func (h *Handler) GetReservation(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid reservation id"})
		return
	}
	res, err := h.svc.GetReservation(r.Context(), id)
	if errors.Is(err, ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "reservation not found"})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load reservation"})
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
