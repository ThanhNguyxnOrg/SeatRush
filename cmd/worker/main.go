package main

import (
	"context"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/gateway"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/inventory"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/payment"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/broker"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/cache"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/config"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/db"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/logger"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/metrics"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/waitingroom"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/worker"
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

	js, err := broker.NewJetStream(cfg.NATSURL)
	if err != nil {
		log.Warn("nats unavailable, outbox relay will retry when up", "err", err)
	} else {
		defer js.Close()
		_, _ = js.EnsureWorkQueueStream(ctx, "SEATRUSH_EVENTS", []string{"seatrush.>"}, 2*time.Minute)
	}

	m := metrics.New()
	inv := inventory.NewService()
	pay := payment.NewService(pool, inv, cfg.WebhookSecret, nil)
	signer := gateway.NewTokenSigner(cfg.AdmissionTokenSecret)
	wr := waitingroom.NewService(rdb, signer, m, cfg.AdmissionTokenTTL)

	var pub broker.Publisher
	if js != nil {
		pub = js
	}
	runner := worker.NewRunner(pool, inv, pay, pub, m, log)

	go runner.StartLoop(ctx, "outbox_relay", cfg.OutboxRelayInterval, func(c context.Context) (int, error) {
		return runner.RelayOutbox(c, 50)
	})
	go runner.StartLoop(ctx, "expiration_reaper", cfg.ExpirationInterval, func(c context.Context) (int, error) {
		return runner.ExpireReservations(c, 50)
	})
	go runner.StartLoop(ctx, "payment_reconciliation", cfg.ReconcileInterval, func(c context.Context) (int, error) {
		return runner.ReconcilePayments(c, 25)
	})
	go runner.StartLoop(ctx, "waiting_room_admitter", cfg.QueueAdmitInterval, func(c context.Context) (int, error) {
		rows, err := pool.Query(c, `SELECT id::text FROM events WHERE status = 'on_sale'`)
		if err != nil {
			return 0, err
		}
		defer rows.Close()
		total := 0
		for rows.Next() {
			var eventID string
			if err := rows.Scan(&eventID); err == nil {
				n, _ := wr.AdmitBatch(c, eventID, cfg.QueueAdmitBatchSize)
				total += n
			}
		}
		return total, nil
	})

	metricsMux := http.NewServeMux()
	metricsMux.Handle("/metrics", promhttp.HandlerFor(m.Registry, promhttp.HandlerOpts{}))
	metricsMux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})
	metricsSrv := &http.Server{Addr: ":9091", Handler: metricsMux}
	go func() {
		log.Info("worker metrics listening", "addr", ":9091")
		if err := metricsSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Error("worker metrics server error", "err", err)
		}
	}()

	log.Info("seatrush worker started")
	<-ctx.Done()

	shutCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	_ = metricsSrv.Shutdown(shutCtx)
	log.Info("seatrush worker stopped")
}
