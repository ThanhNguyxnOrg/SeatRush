package cache

import (
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/config"
	"github.com/redis/go-redis/v9"
)

// NewRedis creates a Redis client tuned with bounded timeouts so outages fail fast.
func NewRedis(cfg config.Config) *redis.Client {
	return redis.NewClient(&redis.Options{
		Addr:         cfg.RedisAddr,
		Password:     cfg.RedisPassword,
		DB:           cfg.RedisDB,
		DialTimeout:  2 * time.Second,
		ReadTimeout:  1 * time.Second,
		WriteTimeout: 1 * time.Second,
		PoolTimeout:  2 * time.Second,
	})
}
