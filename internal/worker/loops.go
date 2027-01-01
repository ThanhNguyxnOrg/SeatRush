package worker

import (
	"context"
	"encoding/json"
	"log/slog"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/booking"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/inventory"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/payment"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/broker"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/metrics"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Runner struct {
	pool    *pgxpool.Pool
	inv     *inventory.Service
	pay     *payment.Service
	pub     broker.Publisher
	metrics *metrics.Metrics
	log     *slog.Logger
}

func NewRunner(pool *pgxpool.Pool, inv *inventory.Service, pay *payment.Service, pub broker.Publisher, m *metrics.Metrics, log *slog.Logger) *Runner {
	return &Runner{
		pool:    pool,
		inv:     inv,
		pay:     pay,
		pub:     pub,
		metrics: m,
		log:     log,
	}
}

// RelayOutbox publishes unpublished rows using FOR UPDATE SKIP LOCKED and Nats-Msg-Id dedup.
func (r *Runner) RelayOutbox(ctx context.Context, batchSize int) (int, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT id, event_type, payload
		FROM outbox_events
		WHERE published_at IS NULL
		ORDER BY created_at ASC
		LIMIT $1
		FOR UPDATE SKIP LOCKED
	`, batchSize)
	if err != nil {
		return 0, err
	}

	type item struct {
		id        uuid.UUID
		eventType string
		payload   []byte
	}
	var items []item
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.id, &it.eventType, &it.payload); err != nil {
			rows.Close()
			return 0, err
		}
		items = append(items, it)
	}
	rows.Close()

	published := 0
	for _, it := range items {
		subject := "seatrush." + it.eventType
		if r.pub != nil {
			if err := r.pub.Publish(ctx, subject, it.id.String(), it.payload); err != nil {
				_, _ = tx.Exec(ctx, `UPDATE outbox_events SET attempts = attempts + 1 WHERE id = $1`, it.id)
				r.log.Warn("outbox publish failed", "outbox_id", it.id, "subject", subject, "err", err)
				continue
			}
		}
		_, _ = tx.Exec(ctx, `UPDATE outbox_events SET published_at = now(), attempts = attempts + 1 WHERE id = $1`, it.id)
		published++
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	if r.metrics != nil && published > 0 {
		r.metrics.OutboxPublishedTotal.Add(float64(published))
	}
	return published, nil
}

// ExpireReservations releases unpaid expired holds back to 'available' using SKIP LOCKED.
func (r *Runner) ExpireReservations(ctx context.Context, batchSize int) (int, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT id, event_id
		FROM reservations
		WHERE status = 'pending_payment' AND expires_at < now()
		ORDER BY expires_at ASC
		LIMIT $1
		FOR UPDATE SKIP LOCKED
	`, batchSize)
	if err != nil {
		return 0, err
	}

	type expRow struct {
		id      uuid.UUID
		eventID uuid.UUID
	}
	var batch []expRow
	for rows.Next() {
		var er expRow
		if err := rows.Scan(&er.id, &er.eventID); err != nil {
			rows.Close()
			return 0, err
		}
		batch = append(batch, er)
	}
	rows.Close()

	expired := 0
	for _, er := range batch {
		itemRows, err := tx.Query(ctx, `SELECT seat_id FROM reservation_items WHERE reservation_id = $1 AND active = true`, er.id)
		if err != nil {
			return 0, err
		}
		var seatIDs []uuid.UUID
		for itemRows.Next() {
			var sid uuid.UUID
			if err := itemRows.Scan(&sid); err != nil {
				itemRows.Close()
				return 0, err
			}
			seatIDs = append(seatIDs, sid)
		}
		itemRows.Close()

		if err := r.inv.ReleaseSeats(ctx, tx, er.id, seatIDs); err != nil {
			return 0, err
		}
		_, _ = tx.Exec(ctx, `UPDATE reservation_items SET active = false WHERE reservation_id = $1`, er.id)
		_, _ = tx.Exec(ctx, `UPDATE reservations SET status = $1, updated_at = now() WHERE id = $2`, booking.StatusExpired, er.id)

		payload, _ := json.Marshal(map[string]any{
			"reservation_id": er.id,
			"event_id":       er.eventID,
			"seat_ids":       seatIDs,
		})
		if err := booking.WriteOutbox(ctx, tx, "reservation", er.id, "reservation.expired", payload); err != nil {
			return 0, err
		}
		expired++
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	if r.metrics != nil && expired > 0 {
		r.metrics.ExpirationsTotal.Add(float64(expired))
	}
	return expired, nil
}

// ReconcilePayments catches dropped callbacks where the payment provider recorded 'succeeded'
// while the reservation remained in 'payment_processing' or moved to 'expired'.
func (r *Runner) ReconcilePayments(ctx context.Context, batchSize int) (int, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT r.id, p.provider_intent_id
		FROM reservations r
		JOIN payments p ON p.reservation_id = r.id
		WHERE r.status IN ('payment_processing', 'expired')
		  AND p.status = 'succeeded'
		  AND r.updated_at < now() - interval '5 seconds'
		LIMIT $1
	`, batchSize)
	if err != nil {
		return 0, err
	}

	type recItem struct {
		reservationID uuid.UUID
		intentID      string
	}
	var items []recItem
	for rows.Next() {
		var it recItem
		if err := rows.Scan(&it.reservationID, &it.intentID); err != nil {
			rows.Close()
			return 0, err
		}
		items = append(items, it)
	}
	rows.Close()

	reconciled := 0
	for _, it := range items {
		err := r.pay.ProcessWebhook(ctx, payment.WebhookPayload{
			EventID:         "reconcile_" + it.intentID,
			ReservationID:   it.reservationID,
			PaymentIntentID: it.intentID,
			Status:          "succeeded",
		})
		if err != nil {
			r.log.Warn("payment reconciliation failed", "reservation_id", it.reservationID, "err", err)
			if r.metrics != nil {
				r.metrics.ReconciledTotal.WithLabelValues("error").Inc()
			}
			continue
		}
		reconciled++
		if r.metrics != nil {
			r.metrics.ReconciledTotal.WithLabelValues("ok").Inc()
		}
	}
	return reconciled, nil
}

func (r *Runner) StartLoop(ctx context.Context, name string, interval time.Duration, fn func(context.Context) (int, error)) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			count, err := fn(ctx)
			if err != nil {
				r.log.Error("worker loop error", "loop", name, "err", err)
				continue
			}
			if count > 0 {
				r.log.Info("worker loop tick", "loop", name, "processed", count)
			}
		}
	}
}
