package event

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

var ErrNotFound = errors.New("event not found")

type Event struct {
	ID           uuid.UUID `json:"id"`
	Slug         string    `json:"slug"`
	Name         string    `json:"name"`
	VenueName    string    `json:"venue_name"`
	StartsAt     time.Time `json:"starts_at"`
	SaleStartsAt time.Time `json:"sale_starts_at"`
	Status       string    `json:"status"`
}

type Section struct {
	ID         uuid.UUID `json:"id"`
	Name       string    `json:"name"`
	PriceCents int64     `json:"price_cents"`
	Currency   string    `json:"currency"`
	SortOrder  int       `json:"sort_order"`
}

type SeatView struct {
	ID         uuid.UUID `json:"id"`
	SectionID  uuid.UUID `json:"section_id"`
	RowLabel   string    `json:"row_label"`
	SeatNumber int       `json:"seat_number"`
	Label      string    `json:"label"`
	Status     string    `json:"status"`
}

type SeatMapResponse struct {
	Event    Event      `json:"event"`
	Sections []Section  `json:"sections"`
	Seats    []SeatView `json:"seats"`
}

type Service struct {
	pool  *pgxpool.Pool
	redis *redis.Client
}

func NewService(pool *pgxpool.Pool, rdb *redis.Client) *Service {
	return &Service{pool: pool, redis: rdb}
}

func (s *Service) ListEvents(ctx context.Context) ([]Event, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, slug, name, venue_name, starts_at, sale_starts_at, status
		FROM events
		ORDER BY starts_at ASC
		LIMIT 50
	`)
	if err != nil {
		return nil, fmt.Errorf("query events: %w", err)
	}
	defer rows.Close()

	events := make([]Event, 0)
	for rows.Next() {
		var ev Event
		if err := rows.Scan(&ev.ID, &ev.Slug, &ev.Name, &ev.VenueName, &ev.StartsAt, &ev.SaleStartsAt, &ev.Status); err != nil {
			return nil, fmt.Errorf("scan event: %w", err)
		}
		events = append(events, ev)
	}
	return events, rows.Err()
}

// GetSeatMap uses Redis cache-aside (5s TTL) and falls back cleanly to PostgreSQL if Redis is down.
func (s *Service) GetSeatMap(ctx context.Context, eventID uuid.UUID) (SeatMapResponse, error) {
	cacheKey := fmt.Sprintf("seatrush:seatmap:%s", eventID)
	if s.redis != nil {
		if raw, err := s.redis.Get(ctx, cacheKey).Bytes(); err == nil {
			var cached SeatMapResponse
			if json.Unmarshal(raw, &cached) == nil {
				return cached, nil
			}
		}
	}

	var ev Event
	err := s.pool.QueryRow(ctx, `
		SELECT id, slug, name, venue_name, starts_at, sale_starts_at, status
		FROM events
		WHERE id = $1
	`, eventID).Scan(&ev.ID, &ev.Slug, &ev.Name, &ev.VenueName, &ev.StartsAt, &ev.SaleStartsAt, &ev.Status)
	if errors.Is(err, pgx.ErrNoRows) {
		return SeatMapResponse{}, ErrNotFound
	}
	if err != nil {
		return SeatMapResponse{}, fmt.Errorf("get event: %w", err)
	}

	secRows, err := s.pool.Query(ctx, `
		SELECT id, name, price_cents, currency, sort_order
		FROM sections
		WHERE event_id = $1
		ORDER BY sort_order ASC, name ASC
	`, eventID)
	if err != nil {
		return SeatMapResponse{}, fmt.Errorf("query sections: %w", err)
	}
	defer secRows.Close()

	sections := make([]Section, 0)
	for secRows.Next() {
		var sec Section
		if err := secRows.Scan(&sec.ID, &sec.Name, &sec.PriceCents, &sec.Currency, &sec.SortOrder); err != nil {
			return SeatMapResponse{}, fmt.Errorf("scan section: %w", err)
		}
		sections = append(sections, sec)
	}
	if err := secRows.Err(); err != nil {
		return SeatMapResponse{}, err
	}

	seatRows, err := s.pool.Query(ctx, `
		SELECT id, section_id, row_label, seat_number, label, status
		FROM seats
		WHERE event_id = $1
		ORDER BY section_id ASC, row_label ASC, seat_number ASC
	`, eventID)
	if err != nil {
		return SeatMapResponse{}, fmt.Errorf("query seats: %w", err)
	}
	defer seatRows.Close()

	seats := make([]SeatView, 0)
	for seatRows.Next() {
		var st SeatView
		if err := seatRows.Scan(&st.ID, &st.SectionID, &st.RowLabel, &st.SeatNumber, &st.Label, &st.Status); err != nil {
			return SeatMapResponse{}, fmt.Errorf("scan seat: %w", err)
		}
		seats = append(seats, st)
	}
	if err := seatRows.Err(); err != nil {
		return SeatMapResponse{}, err
	}

	resp := SeatMapResponse{Event: ev, Sections: sections, Seats: seats}
	if s.redis != nil {
		if encoded, err := json.Marshal(resp); err == nil {
			_ = s.redis.Set(ctx, cacheKey, encoded, 5*time.Second).Err()
		}
	}
	return resp, nil
}

func (s *Service) InvalidateSeatMap(ctx context.Context, eventID uuid.UUID) {
	if s.redis == nil {
		return
	}
	_ = s.redis.Del(ctx, fmt.Sprintf("seatrush:seatmap:%s", eventID)).Err()
}

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) ListEvents(w http.ResponseWriter, r *http.Request) {
	events, err := h.svc.ListEvents(r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load events"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"events": events})
}

func (h *Handler) GetSeatMap(w http.ResponseWriter, r *http.Request) {
	eventID, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid event id"})
		return
	}
	resp, err := h.svc.GetSeatMap(r.Context(), eventID)
	if errors.Is(err, ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "event not found"})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to load seat map"})
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
