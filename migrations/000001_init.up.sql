CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    venue_name      TEXT NOT NULL,
    starts_at       TIMESTAMPTZ NOT NULL,
    sale_starts_at  TIMESTAMPTZ NOT NULL,
    status          TEXT NOT NULL DEFAULT 'on_sale'
                    CHECK (status IN ('scheduled', 'on_sale', 'sold_out', 'ended')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sections (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    price_cents     BIGINT NOT NULL CHECK (price_cents >= 0),
    currency        TEXT NOT NULL DEFAULT 'USD',
    sort_order      INT NOT NULL DEFAULT 0,
    UNIQUE (event_id, name)
);

CREATE TABLE seats (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    section_id      UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
    row_label       TEXT NOT NULL,
    seat_number     INT NOT NULL,
    label           TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'available'
                    CHECK (status IN ('available', 'held', 'sold')),
    hold_id         UUID NULL,
    hold_expires_at TIMESTAMPTZ NULL,
    version         BIGINT NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (event_id, section_id, label)
);

CREATE INDEX idx_seats_event_status ON seats (event_id, status);
CREATE INDEX idx_seats_hold_expiry ON seats (hold_expires_at) WHERE status = 'held';

CREATE TABLE reservations (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id          UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id           TEXT NOT NULL,
    status            TEXT NOT NULL
                      CHECK (status IN (
                          'pending_payment',
                          'payment_processing',
                          'confirmed',
                          'expired',
                          'cancelled',
                          'failed',
                          'refund_required'
                      )),
    total_cents       BIGINT NOT NULL CHECK (total_cents >= 0),
    currency          TEXT NOT NULL DEFAULT 'USD',
    payment_intent_id TEXT NULL,
    expires_at        TIMESTAMPTZ NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reservations_expirable
    ON reservations (expires_at)
    WHERE status = 'pending_payment';

CREATE INDEX idx_reservations_reconcilable
    ON reservations (updated_at)
    WHERE status IN ('payment_processing', 'expired') AND payment_intent_id IS NOT NULL;

CREATE TABLE reservation_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id  UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    event_id        UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    seat_id         UUID NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
    price_cents     BIGINT NOT NULL CHECK (price_cents >= 0),
    active          BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (reservation_id, seat_id)
);

-- Hard storage-engine invariant: at most one active owner per seat.
CREATE UNIQUE INDEX uq_active_reservation_seat
    ON reservation_items (seat_id)
    WHERE active = true;

CREATE TABLE payments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id      UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    provider_intent_id  TEXT NOT NULL UNIQUE,
    amount_cents        BIGINT NOT NULL CHECK (amount_cents >= 0),
    currency            TEXT NOT NULL DEFAULT 'USD',
    status              TEXT NOT NULL
                        CHECK (status IN ('created', 'succeeded', 'failed', 'refund_required')),
    mode                TEXT NOT NULL DEFAULT 'success',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tickets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id  UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    event_id        UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    seat_id         UUID NOT NULL UNIQUE REFERENCES seats(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL,
    code            TEXT NOT NULL UNIQUE,
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
    scope           TEXT NOT NULL,
    key             TEXT NOT NULL,
    response_code   INT NOT NULL,
    response_body   JSONB NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (scope, key)
);

CREATE TABLE outbox_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type  TEXT NOT NULL,
    aggregate_id    UUID NOT NULL,
    event_type      TEXT NOT NULL,
    payload         JSONB NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at    TIMESTAMPTZ NULL,
    attempts        INT NOT NULL DEFAULT 0
);

CREATE INDEX idx_outbox_unpublished
    ON outbox_events (created_at)
    WHERE published_at IS NULL;
