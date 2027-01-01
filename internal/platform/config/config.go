package config

import (
	"fmt"
	"math"
	"os"
	"strconv"
	"time"
)

// Config holds runtime configuration for both cmd/api and cmd/worker.
type Config struct {
	HTTPAddr        string
	LogLevel        string
	ShutdownTimeout time.Duration

	DatabaseURL string
	DBMaxConNS  int32
	DBMinConNS  int32

	RedisAddr     string
	RedisPassword string
	RedisDB       int

	NATSURL string

	AdmissionTokenSecret string
	WebhookSecret        string
	HoldTTL              time.Duration
	AdmissionTokenTTL    time.Duration
	MaxSeatsPerOrder     int
	RateLimitPerSec      int
	QueueAdmitBatchSize  int64
	QueueAdmitInterval   time.Duration

	ReconcileInterval   time.Duration
	ExpirationInterval  time.Duration
	OutboxRelayInterval time.Duration
}

func Load() (Config, error) {
	cfg := Config{
		HTTPAddr:             getEnv("HTTP_ADDR", ":8080"),
		LogLevel:             getEnv("LOG_LEVEL", "info"),
		ShutdownTimeout:      getDuration("SHUTDOWN_TIMEOUT", 10*time.Second),
		DatabaseURL:          getEnv("DATABASE_URL", "postgres://seatrush:seatrush@localhost:5432/seatrush?sslmode=disable"),
		DBMaxConNS:           getInt32("DB_MAX_CONNS", 40),
		DBMinConNS:           getInt32("DB_MIN_CONNS", 5),
		RedisAddr:            getEnv("REDIS_ADDR", "localhost:6379"),
		RedisPassword:        getEnv("REDIS_PASSWORD", ""),
		RedisDB:              getInt("REDIS_DB", 0),
		NATSURL:              getEnv("NATS_URL", "nats://localhost:4222"),
		AdmissionTokenSecret: getEnv("ADMISSION_TOKEN_SECRET", "dev-admission-secret-change-in-prod"),
		WebhookSecret:        getEnv("WEBHOOK_SECRET", "dev-webhook-secret-change-in-prod"),
		HoldTTL:              getDuration("HOLD_TTL", 5*time.Minute),
		AdmissionTokenTTL:    getDuration("ADMISSION_TOKEN_TTL", 10*time.Minute),
		MaxSeatsPerOrder:     getInt("MAX_SEATS_PER_ORDER", 6),
		RateLimitPerSec:      getInt("RATE_LIMIT_PER_SEC", 20),
		QueueAdmitBatchSize:  int64(getInt("QUEUE_ADMIT_BATCH_SIZE", 25)),
		QueueAdmitInterval:   getDuration("QUEUE_ADMIT_INTERVAL", 2*time.Second),
		ReconcileInterval:    getDuration("RECONCILE_INTERVAL", 15*time.Second),
		ExpirationInterval:   getDuration("EXPIRATION_INTERVAL", 5*time.Second),
		OutboxRelayInterval:  getDuration("OUTBOX_RELAY_INTERVAL", 1*time.Second),
	}

	if cfg.DBMaxConNS < cfg.DBMinConNS {
		return Config{}, fmt.Errorf("DB_MAX_CONNS (%d) must be >= DB_MIN_CONNS (%d)", cfg.DBMaxConNS, cfg.DBMinConNS)
	}
	if cfg.HoldTTL <= 0 {
		return Config{}, fmt.Errorf("HOLD_TTL must be positive, got %s", cfg.HoldTTL)
	}
	if cfg.MaxSeatsPerOrder <= 0 {
		return Config{}, fmt.Errorf("MAX_SEATS_PER_ORDER must be positive, got %d", cfg.MaxSeatsPerOrder)
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getInt(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}

func getInt32(key string, fallback int32) int32 {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.ParseInt(v, 10, 32)
	if err != nil || n < 0 || n > math.MaxInt32 {
		return fallback
	}
	return int32(n)
}

func getDuration(key string, fallback time.Duration) time.Duration {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return fallback
	}
	return d
}
