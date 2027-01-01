package waitingroom

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/gateway"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/metrics"
	"github.com/redis/go-redis/v9"
)

type StatusResponse struct {
	EventID        string `json:"event_id"`
	UserID         string `json:"user_id"`
	Status         string `json:"status"` // waiting | admitted | not_in_queue
	Position       int64  `json:"position"`
	QueueLength    int64  `json:"queue_length"`
	AdmissionToken string `json:"admission_token,omitempty"`
}

// Service implements a fair FIFO virtual waiting room backed by Redis sorted sets.
type Service struct {
	redis    *redis.Client
	signer   *gateway.TokenSigner
	metrics  *metrics.Metrics
	tokenTTL time.Duration
}

func NewService(rdb *redis.Client, signer *gateway.TokenSigner, m *metrics.Metrics, tokenTTL time.Duration) *Service {
	return &Service{
		redis:    rdb,
		signer:   signer,
		metrics:  m,
		tokenTTL: tokenTTL,
	}
}

func queueKey(eventID string) string    { return "seatrush:queue:" + eventID }
func admittedKey(eventID string) string { return "seatrush:admitted:" + eventID }

// Join adds userID to the event's FIFO queue idempotently using ZAddNX.
func (s *Service) Join(ctx context.Context, eventID, userID string) (StatusResponse, error) {
	if s.redis == nil {
		return StatusResponse{}, errors.New("waiting room unavailable")
	}
	if tok, err := s.redis.HGet(ctx, admittedKey(eventID), userID).Result(); err == nil && tok != "" {
		return StatusResponse{
			EventID:        eventID,
			UserID:         userID,
			Status:         "admitted",
			AdmissionToken: tok,
		}, nil
	}

	score := float64(time.Now().UTC().UnixNano())
	if err := s.redis.ZAddNX(ctx, queueKey(eventID), redis.Z{Score: score, Member: userID}).Err(); err != nil {
		return StatusResponse{}, fmt.Errorf("enqueue user: %w", err)
	}
	return s.Status(ctx, eventID, userID)
}

func (s *Service) Status(ctx context.Context, eventID, userID string) (StatusResponse, error) {
	if s.redis == nil {
		return StatusResponse{}, errors.New("waiting room unavailable")
	}
	if tok, err := s.redis.HGet(ctx, admittedKey(eventID), userID).Result(); err == nil && tok != "" {
		if _, verr := s.signer.Verify(tok, userID, eventID); verr == nil {
			return StatusResponse{
				EventID:        eventID,
				UserID:         userID,
				Status:         "admitted",
				AdmissionToken: tok,
			}, nil
		}
		_ = s.redis.HDel(ctx, admittedKey(eventID), userID).Err()
	}

	rank, err := s.redis.ZRank(ctx, queueKey(eventID), userID).Result()
	total, _ := s.redis.ZCard(ctx, queueKey(eventID)).Result()
	if s.metrics != nil {
		s.metrics.QueueDepth.WithLabelValues(eventID).Set(float64(total))
	}
	if errors.Is(err, redis.Nil) {
		return StatusResponse{
			EventID:     eventID,
			UserID:      userID,
			Status:      "not_in_queue",
			QueueLength: total,
		}, nil
	}
	if err != nil {
		return StatusResponse{}, fmt.Errorf("queue rank: %w", err)
	}
	return StatusResponse{
		EventID:     eventID,
		UserID:      userID,
		Status:      "waiting",
		Position:    rank + 1,
		QueueLength: total,
	}, nil
}

// AdmitBatch pops up to `batchSize` oldest entries in FIFO order and issues Admission Tokens.
func (s *Service) AdmitBatch(ctx context.Context, eventID string, batchSize int64) (int, error) {
	if s.redis == nil || batchSize <= 0 {
		return 0, nil
	}
	popped, err := s.redis.ZPopMin(ctx, queueKey(eventID), batchSize).Result()
	if err != nil {
		return 0, fmt.Errorf("pop queue batch: %w", err)
	}
	admitted := 0
	for _, z := range popped {
		userID, ok := z.Member.(string)
		if !ok || userID == "" {
			continue
		}
		token, err := s.signer.Sign(userID, eventID, s.tokenTTL)
		if err != nil {
			continue
		}
		if err := s.redis.HSet(ctx, admittedKey(eventID), userID, token).Err(); err != nil {
			continue
		}
		admitted++
	}
	if s.metrics != nil && admitted > 0 {
		s.metrics.QueueAdmitted.Add(float64(admitted))
	}
	return admitted, nil
}

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) Join(w http.ResponseWriter, r *http.Request) {
	eventID := r.PathValue("id")
	userID := r.Header.Get("X-User-ID")
	if userID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-User-ID"})
		return
	}
	resp, err := h.svc.Join(r.Context(), eventID, userID)
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) Status(w http.ResponseWriter, r *http.Request) {
	eventID := r.PathValue("id")
	userID := r.Header.Get("X-User-ID")
	if userID == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-User-ID"})
		return
	}
	resp, err := h.svc.Status(r.Context(), eventID, userID)
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
