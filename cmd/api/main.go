package main

import (
	"context"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/booking"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/event"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/gateway"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/inventory"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/payment"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/cache"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/config"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/db"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/logger"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/metrics"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/waitingroom"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic(err)
	}
	log := logger.New(cfg.LogLevel)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		log.Error("failed to connect postgres", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	rdb := cache.NewRedis(cfg)
	defer func() { _ = rdb.Close() }()

	m := metrics.New()
	signer := gateway.NewTokenSigner(cfg.AdmissionTokenSecret)
	rl := gateway.NewRateLimiter(rdb, cfg.RateLimitPerSec)

	evSvc := event.NewService(pool, rdb)
	evHandler := event.NewHandler(evSvc)

	invSvc := inventory.NewService()
	bookSvc := booking.NewService(pool, invSvc, m, cfg.HoldTTL, cfg.MaxSeatsPerOrder, evSvc.InvalidateSeatMap)
	bookHandler := booking.NewHandler(bookSvc)

	wrSvc := waitingroom.NewService(rdb, signer, m, cfg.AdmissionTokenTTL)
	wrHandler := waitingroom.NewHandler(wrSvc)

	paySvc := payment.NewService(pool, invSvc, cfg.WebhookSecret, evSvc.InvalidateSeatMap)
	payHandler := payment.NewHandler(paySvc)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := pool.Ping(r.Context()); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("db unavailable"))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ready"))
	})
	mux.Handle("GET /metrics", promhttp.HandlerFor(m.Registry, promhttp.HandlerOpts{}))

	mux.HandleFunc("GET /api/v1/events", evHandler.ListEvents)
	mux.HandleFunc("GET /api/v1/events/{id}/seats", evHandler.GetSeatMap)
	mux.HandleFunc("POST /api/v1/events/{id}/queue/join", wrHandler.Join)
	mux.HandleFunc("GET /api/v1/events/{id}/queue/status", wrHandler.Status)

	mux.HandleFunc("POST /api/v1/reservations", gateway.RequireAdmissionToken(signer, bookHandler.CreateHold))
	mux.HandleFunc("GET /api/v1/reservations/{id}", bookHandler.GetReservation)
	mux.HandleFunc("POST /api/v1/reservations/{id}/checkout", payHandler.Checkout)
	mux.HandleFunc("POST /api/v1/webhooks/payment", payHandler.Webhook)

	handler := withCORS(withMetrics(m, rl.Middleware(mux)))

	srv := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Info("seatrush api listening", "addr", cfg.HTTPAddr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Error("api server error", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	shutCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	_ = srv.Shutdown(shutCtx)
	log.Info("seatrush api stopped")
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (sr *statusRecorder) WriteHeader(code int) {
	sr.status = code
	sr.ResponseWriter.WriteHeader(code)
}

func withMetrics(m *metrics.Metrics, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sr := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(sr, r)
		m.HTTPRequestsTotal.WithLabelValues(r.Method, r.URL.Path, strconv.Itoa(sr.status)).Inc()
		m.HTTPRequestDuration.WithLabelValues(r.Method, r.URL.Path).Observe(time.Since(start).Seconds())
	})
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-User-ID, X-Admission-Token, Idempotency-Key")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
