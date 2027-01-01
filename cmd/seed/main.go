package main

import (
	"context"
	"fmt"
	"time"

	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/config"
	"github.com/ThanhNguyxnOrg/SeatRush/internal/platform/db"
	"github.com/google/uuid"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		panic(err)
	}
	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		panic(err)
	}
	defer pool.Close()

	var eventID uuid.UUID
	err = pool.QueryRow(ctx, `
		INSERT INTO events (slug, name, venue_name, starts_at, sale_starts_at, status)
		VALUES ($1, $2, $3, $4, $5, 'on_sale')
		ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
		RETURNING id
	`, "seatrush-launch-concert", "SeatRush Launch Concert", "Grand Arena", time.Now().Add(30*24*time.Hour), time.Now().Add(-time.Hour)).Scan(&eventID)
	if err != nil {
		panic(err)
	}

	sections := []struct {
		name       string
		priceCents int64
		rows       int
		seatsPer   int
		sortOrder  int
	}{
		{"VIP", 18000, 5, 20, 1},
		{"Floor", 11000, 10, 20, 2},
		{"Balcony", 6500, 10, 20, 3},
	}

	totalSeats := 0
	for _, sec := range sections {
		var sectionID uuid.UUID
		err = pool.QueryRow(ctx, `
			INSERT INTO sections (event_id, name, price_cents, currency, sort_order)
			VALUES ($1, $2, $3, 'USD', $4)
			ON CONFLICT (event_id, name) DO UPDATE SET price_cents = EXCLUDED.price_cents
			RETURNING id
		`, eventID, sec.name, sec.priceCents, sec.sortOrder).Scan(&sectionID)
		if err != nil {
			panic(err)
		}

		for r := 0; r < sec.rows; r++ {
			rowLabel := string(rune('A' + r))
			for n := 1; n <= sec.seatsPer; n++ {
				label := fmt.Sprintf("%s-%d", rowLabel, n)
				_, err = pool.Exec(ctx, `
					INSERT INTO seats (event_id, section_id, row_label, seat_number, label, status)
					VALUES ($1, $2, $3, $4, $5, 'available')
					ON CONFLICT (event_id, section_id, label) DO NOTHING
				`, eventID, sectionID, rowLabel, n, label)
				if err != nil {
					panic(err)
				}
				totalSeats++
			}
		}
	}

	fmt.Printf("Seeded event %s with %d seats\n", eventID, totalSeats)
}
