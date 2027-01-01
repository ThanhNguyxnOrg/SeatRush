package gateway

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

// RateLimiter enforces per-key request limits using Redis with an in-memory fallback.
type RateLimiter struct {
	redis   *redis.Client
	limit   int
	mu      sync.Mutex
	buckets map[string]rateBucket
}

type rateBucket struct {
	window int64
	count  int
}

func NewRateLimiter(rdb *redis.Client, limitPerSec int) *RateLimiter {
	if limitPerSec <= 0 {
		limitPerSec = 20
	}
	return &RateLimiter{
		redis:   rdb,
		limit:   limitPerSec,
		buckets: make(map[string]rateBucket),
	}
}

func (rl *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Header.Get("X-User-ID")
		if key == "" {
			key = r.RemoteAddr
		}
		if !rl.allow(r, key) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "rate limit exceeded"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (rl *RateLimiter) allow(r *http.Request, key string) bool {
	sec := time.Now().UTC().Unix()
	if rl.redis != nil {
		rk := "seatrush:rl:" + key + ":" + string(rune(sec%60))
		pipe := rl.redis.Pipeline()
		incr := pipe.Incr(r.Context(), rk)
		pipe.Expire(r.Context(), rk, 2*time.Second)
		if _, err := pipe.Exec(r.Context()); err == nil {
			return incr.Val() <= int64(rl.limit)
		}
	}

	rl.mu.Lock()
	defer rl.mu.Unlock()
	b := rl.buckets[key]
	if b.window != sec {
		b = rateBucket{window: sec, count: 0}
	}
	b.count++
	rl.buckets[key] = b
	return b.count <= rl.limit
}

// RequireAdmissionToken enforces a valid X-Admission-Token matching X-User-ID and event_id.
func RequireAdmissionToken(signer *TokenSigner, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := r.Header.Get("X-User-ID")
		token := r.Header.Get("X-Admission-Token")
		if userID == "" {
			writeErr(w, http.StatusUnauthorized, "missing X-User-ID header")
			return
		}

		// Peek event_id from body without consuming it for downstream handler.
		var eventID string
		if r.Body != nil {
			raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
			if err == nil {
				r.Body = io.NopCloser(bytes.NewReader(raw))
				var peek struct {
					EventID string `json:"event_id"`
				}
				_ = json.Unmarshal(raw, &peek)
				eventID = peek.EventID
			}
		}

		if _, err := signer.Verify(token, userID, eventID); err != nil {
			writeErr(w, http.StatusForbidden, err.Error())
			return
		}
		next(w, r)
	}
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
