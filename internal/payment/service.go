package payment

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/booking"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/inventory"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrInvalidWebhookSignature = errors.New("invalid webhook signature")
	ErrReservationNotPayable   = errors.New("reservation is not payable")
)

type CheckoutResponse struct {
	ReservationID   uuid.UUID `json:"reservation_id"`
	PaymentIntentID string    `json:"payment_intent_id"`
	Status          string    `json:"status"`
	Mode            string    `json:"mode"`
	AmountCents     int64     `json:"amount_cents"`
	Currency        string    `json:"currency"`
}

type WebhookPayload struct {
	EventID         string    `json:"event_id"`
	ReservationID   uuid.UUID `json:"reservation_id"`
	PaymentIntentID string    `json:"payment_intent_id"`
	Status          string    `json:"status"` // succeeded | failed
}

type Service struct {
	pool          *pgxpool.Pool
	inv           *inventory.Service
	webhookSecret string
	onSeatChange  func(ctx context.Context, eventID uuid.UUID)
}

func NewService(pool *pgxpool.Pool, inv *inventory.Service, webhookSecret string, onSeatChange func(ctx context.Context, eventID uuid.UUID)) *Service {
	return &Service{
		pool:          pool,
		inv:           inv,
		webhookSecret: webhookSecret,
		onSeatChange:  onSeatChange,
	}
}

// StartCheckout creates an idempotent payment intent for a pending reservation.
// mode supports: "success", "delayed", "duplicate", "dropped_callback".
func (s *Service) StartCheckout(ctx context.Context, reservationID uuid.UUID, idempotencyKey, mode string) (CheckoutResponse, error) {
	if mode == "" {
		mode = "success"
	}
	if idempotencyKey == "" {
		idempotencyKey = reservationID.String()
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return CheckoutResponse{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Idempotency lookup
	var cachedBody []byte
	err = tx.QueryRow(ctx, `
		SELECT response_body FROM idempotency_keys WHERE scope = 'checkout' AND key = $1
	`, idempotencyKey).Scan(&cachedBody)
	if err == nil {
		var resp CheckoutResponse
		if json.Unmarshal(cachedBody, &resp) == nil {
			return resp, nil
		}
	}

	var status string
	var totalCents int64
	var currency string
	var expiresAt time.Time
	err = tx.QueryRow(ctx, `
		SELECT status, total_cents, currency, expires_at
		FROM reservations
		WHERE id = $1
		FOR UPDATE
	`, reservationID).Scan(&status, &totalCents, &currency, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return CheckoutResponse{}, booking.ErrNotFound
	}
	if err != nil {
		return CheckoutResponse{}, err
	}
	if booking.Status(status) != booking.StatusPendingPayment || time.Now().UTC().After(expiresAt) {
		return CheckoutResponse{}, ErrReservationNotPayable
	}

	intentID := "pi_" + uuid.New().String()
	_, err = tx.Exec(ctx, `
		INSERT INTO payments (reservation_id, provider_intent_id, amount_cents, currency, status, mode)
		VALUES ($1, $2, $3, $4, 'created', $5)
	`, reservationID, intentID, totalCents, currency, mode)
	if err != nil {
		return CheckoutResponse{}, fmt.Errorf("insert payment: %w", err)
	}

	_, err = tx.Exec(ctx, `
		UPDATE reservations
		SET status = $1, payment_intent_id = $2, updated_at = now()
		WHERE id = $3
	`, booking.StatusPaymentProcessing, intentID, reservationID)
	if err != nil {
		return CheckoutResponse{}, fmt.Errorf("update reservation payment_processing: %w", err)
	}

	resp := CheckoutResponse{
		ReservationID:   reservationID,
		PaymentIntentID: intentID,
		Status:          string(booking.StatusPaymentProcessing),
		Mode:            mode,
		AmountCents:     totalCents,
		Currency:        currency,
	}
	raw, _ := json.Marshal(resp)
	_, err = tx.Exec(ctx, `
		INSERT INTO idempotency_keys (scope, key, response_code, response_body)
		VALUES ('checkout', $1, 200, $2)
		ON CONFLICT (scope, key) DO NOTHING
	`, idempotencyKey, raw)
	if err != nil {
		return CheckoutResponse{}, fmt.Errorf("store checkout idempotency: %w", err)
	}

	// Simulate provider charge settlement for instant/dropped modes.
	if mode == "success" || mode == "duplicate" || mode == "dropped_callback" {
		_, _ = tx.Exec(ctx, `UPDATE payments SET status = 'succeeded', updated_at = now() WHERE provider_intent_id = $1`, intentID)
	}

	if err := tx.Commit(ctx); err != nil {
		return CheckoutResponse{}, err
	}

	// For non-dropped modes, process webhook asynchronously via goroutine simulation.
	if mode == "success" || mode == "duplicate" {
		go func() {
			p := WebhookPayload{
				EventID:         "evt_" + intentID,
				ReservationID:   reservationID,
				PaymentIntentID: intentID,
				Status:          "succeeded",
			}
			_ = s.ProcessWebhook(context.Background(), p)
			if mode == "duplicate" {
				_ = s.ProcessWebhook(context.Background(), p)
			}
		}()
	}

	return resp, nil
}

// ProcessWebhook handles payment callbacks idempotently and issues tickets atomically.
func (s *Service) ProcessWebhook(ctx context.Context, p WebhookPayload) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Deduplicate webhook delivery by provider event ID.
	var exists int
	err = tx.QueryRow(ctx, `
		INSERT INTO idempotency_keys (scope, key, response_code, response_body)
		VALUES ('webhook', $1, 200, '{"status":"processed"}'::jsonb)
		ON CONFLICT (scope, key) DO NOTHING
		RETURNING 1
	`, p.EventID).Scan(&exists)
	if errors.Is(err, pgx.ErrNoRows) {
		// Duplicate webhook: safely ignore.
		return nil
	}
	if err != nil {
		return fmt.Errorf("record webhook idempotency: %w", err)
	}

	var eventID uuid.UUID
	var userID, curStatusStr string
	err = tx.QueryRow(ctx, `
		SELECT event_id, user_id, status
		FROM reservations
		WHERE id = $1
		FOR UPDATE
	`, p.ReservationID).Scan(&eventID, &userID, &curStatusStr)
	if err != nil {
		return fmt.Errorf("lock reservation: %w", err)
	}
	curStatus := booking.Status(curStatusStr)

	if curStatus == booking.StatusConfirmed {
		return tx.Commit(ctx)
	}

	rows, err := tx.Query(ctx, `SELECT seat_id FROM reservation_items WHERE reservation_id = $1`, p.ReservationID)
	if err != nil {
		return err
	}
	var seatIDs []uuid.UUID
	for rows.Next() {
		var sid uuid.UUID
		if err := rows.Scan(&sid); err != nil {
			rows.Close()
			return err
		}
		seatIDs = append(seatIDs, sid)
	}
	rows.Close()

	if p.Status == "succeeded" {
		if curStatus == booking.StatusExpired {
			// Money deducted after hold expired: flag refund_required so seats are never double-sold.
			_, err = tx.Exec(ctx, `UPDATE reservations SET status = $1, updated_at = now() WHERE id = $2`, booking.StatusRefundRequired, p.ReservationID)
			if err != nil {
				return err
			}
			_, _ = tx.Exec(ctx, `UPDATE payments SET status = 'refund_required', updated_at = now() WHERE provider_intent_id = $1`, p.PaymentIntentID)
			return tx.Commit(ctx)
		}

		if err := s.inv.ConfirmSeats(ctx, tx, p.ReservationID, seatIDs); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE reservations SET status = $1, updated_at = now() WHERE id = $2`, booking.StatusConfirmed, p.ReservationID)
		if err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `UPDATE payments SET status = 'succeeded', updated_at = now() WHERE provider_intent_id = $1`, p.PaymentIntentID)

		for _, sid := range seatIDs {
			code := fmt.Sprintf("SR-%s", uuid.New().String()[:8])
			_, err = tx.Exec(ctx, `
				INSERT INTO tickets (reservation_id, event_id, seat_id, user_id, code)
				VALUES ($1, $2, $3, $4, $5)
				ON CONFLICT (seat_id) DO NOTHING
			`, p.ReservationID, eventID, sid, userID, code)
			if err != nil {
				return err
			}
		}

		payload, _ := json.Marshal(map[string]any{
			"reservation_id": p.ReservationID,
			"event_id":       eventID,
			"user_id":        userID,
			"seat_ids":       seatIDs,
		})
		if err := booking.WriteOutbox(ctx, tx, "reservation", p.ReservationID, "reservation.confirmed", payload); err != nil {
			return err
		}
	} else {
		if err := s.inv.ReleaseSeats(ctx, tx, p.ReservationID, seatIDs); err != nil {
			return err
		}
		_, _ = tx.Exec(ctx, `UPDATE reservation_items SET active = false WHERE reservation_id = $1`, p.ReservationID)
		_, _ = tx.Exec(ctx, `UPDATE reservations SET status = $1, updated_at = now() WHERE id = $2`, booking.StatusFailed, p.ReservationID)
		_, _ = tx.Exec(ctx, `UPDATE payments SET status = 'failed', updated_at = now() WHERE provider_intent_id = $1`, p.PaymentIntentID)
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}
	if s.onSeatChange != nil {
		s.onSeatChange(ctx, eventID)
	}
	return nil
}

func (s *Service) SignWebhook(body []byte) string {
	h := hmac.New(sha256.New, []byte(s.webhookSecret))
	h.Write(body)
	return hex.EncodeToString(h.Sum(nil))
}

func (s *Service) VerifyWebhookSignature(body []byte, sigHex string) bool {
	if s.webhookSecret == "" || sigHex == "" {
		return false
	}
	got, err := hex.DecodeString(sigHex)
	if err != nil {
		return false
	}
	expected, err := hex.DecodeString(s.SignWebhook(body))
	if err != nil {
		return false
	}
	return hmac.Equal(got, expected)
}

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) Checkout(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid reservation id"})
		return
	}
	var body struct {
		Mode string `json:"mode"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	resp, err := h.svc.StartCheckout(r.Context(), id, r.Header.Get("Idempotency-Key"), body.Mode)
	switch {
	case err == nil:
		writeJSON(w, http.StatusOK, resp)
	case errors.Is(err, booking.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
	case errors.Is(err, ErrReservationNotPayable):
		writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "checkout failed"})
	}
}

func (h *Handler) Webhook(w http.ResponseWriter, r *http.Request) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unreadable body"})
		return
	}
	if !h.svc.VerifyWebhookSignature(raw, r.Header.Get("X-Webhook-Signature")) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": ErrInvalidWebhookSignature.Error()})
		return
	}
	var p WebhookPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid webhook json"})
		return
	}
	if err := h.svc.ProcessWebhook(r.Context(), p); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "webhook processing failed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
