package metrics

import (
	"github.com/prometheus/client_golang/prometheus"
)

// Metrics centralizes Prometheus instrumentation for API and worker binaries.
type Metrics struct {
	Registry *prometheus.Registry

	HTTPRequestsTotal   *prometheus.CounterVec
	HTTPRequestDuration *prometheus.HistogramVec

	HoldAttemptsTotal *prometheus.CounterVec
	QueueDepth        *prometheus.GaugeVec
	QueueAdmitted     prometheus.Counter

	OutboxPublishedTotal prometheus.Counter
	ExpirationsTotal     prometheus.Counter
	ReconciledTotal      *prometheus.CounterVec
	DBPoolAcquireWaitMs  prometheus.Gauge
}

func New() *Metrics {
	reg := prometheus.NewRegistry()

	m := &Metrics{
		Registry: reg,
		HTTPRequestsTotal: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "seatrush_http_requests_total",
			Help: "Total HTTP requests partitioned by method, route, and status.",
		}, []string{"method", "route", "status"}),
		HTTPRequestDuration: prometheus.NewHistogramVec(prometheus.HistogramOpts{
			Name:    "seatrush_http_request_duration_seconds",
			Help:    "HTTP request latency histogram.",
			Buckets: []float64{0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5},
		}, []string{"method", "route"}),
		HoldAttemptsTotal: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "seatrush_hold_attempts_total",
			Help: "Total seat hold attempts partitioned by outcome (ok, conflict, error).",
		}, []string{"outcome"}),
		QueueDepth: prometheus.NewGaugeVec(prometheus.GaugeOpts{
			Name: "seatrush_waiting_room_queue_depth",
			Help: "Current number of users waiting per event.",
		}, []string{"event_id"}),
		QueueAdmitted: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "seatrush_waiting_room_admitted_total",
			Help: "Total buyers admitted from waiting rooms.",
		}),
		OutboxPublishedTotal: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "seatrush_outbox_published_total",
			Help: "Total outbox events published to JetStream.",
		}),
		ExpirationsTotal: prometheus.NewCounter(prometheus.CounterOpts{
			Name: "seatrush_reservations_expired_total",
			Help: "Total unpaid reservations expired and released.",
		}),
		ReconciledTotal: prometheus.NewCounterVec(prometheus.CounterOpts{
			Name: "seatrush_payments_reconciled_total",
			Help: "Total payment reconciliations partitioned by outcome.",
		}, []string{"outcome"}),
		DBPoolAcquireWaitMs: prometheus.NewGauge(prometheus.GaugeOpts{
			Name: "seatrush_db_pool_acquire_wait_ms",
			Help: "Cumulative wait duration metric snapshot for DB pool acquires.",
		}),
	}

	reg.MustRegister(
		m.HTTPRequestsTotal,
		m.HTTPRequestDuration,
		m.HoldAttemptsTotal,
		m.QueueDepth,
		m.QueueAdmitted,
		m.OutboxPublishedTotal,
		m.ExpirationsTotal,
		m.ReconciledTotal,
		m.DBPoolAcquireWaitMs,
	)

	return m
}
