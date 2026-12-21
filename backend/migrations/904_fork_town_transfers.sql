-- Additive Town settlement state; requires reviewed migration rollout. Migration 903 and existing
-- usage/balance/save rows are not rewritten by this migration.
-- Goods leave the actual saved warehouses when reserved. Deliveries stay durable until an engine
-- result containing their receipts commits against the same saved-town version.
CREATE TABLE IF NOT EXISTS town_transfers (
    id VARCHAR(32) PRIMARY KEY,
    creator_user BIGINT REFERENCES users(id) ON DELETE SET NULL,
    from_user BIGINT REFERENCES users(id) ON DELETE SET NULL,
    to_user BIGINT REFERENCES users(id) ON DELETE SET NULL,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('aid', 'gift', 'barter', 'relief')),
    state VARCHAR(16) NOT NULL CHECK (state IN ('reserved', 'dispatched', 'confirmed', 'declined', 'withdrawn', 'expired')),
    give_good VARCHAR(16),
    give_amount INT NOT NULL DEFAULT 0 CHECK (give_amount >= 0),
    want_good VARCHAR(16),
    want_amount INT NOT NULL DEFAULT 0 CHECK (want_amount >= 0),
    aid_points DECIMAL(20,10) NOT NULL DEFAULT 0 CHECK (aid_points >= 0),
    chosen BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ,
    CHECK (from_user IS NULL OR to_user IS NULL OR from_user <> to_user),
    CHECK (kind <> 'barter' OR (give_amount > 0 AND want_amount > 0 AND give_good <> want_good))
);

CREATE INDEX IF NOT EXISTS town_transfers_open_from ON town_transfers (from_user, created_at DESC) WHERE state = 'reserved';
CREATE INDEX IF NOT EXISTS town_transfers_open_to ON town_transfers (to_user, created_at DESC) WHERE state = 'reserved';
CREATE INDEX IF NOT EXISTS town_transfers_expiring ON town_transfers (expires_at) WHERE state = 'reserved';
CREATE INDEX IF NOT EXISTS town_transfers_unconfirmed ON town_transfers (id) WHERE confirmed_at IS NULL AND state <> 'reserved';

-- A recipient's deletion removes only its own delivery. Deleting the other account must not
-- discard a shipment already dispatched to this recipient (the transfer's identities become NULL).
CREATE TABLE IF NOT EXISTS town_transfer_deliveries (
    id BIGSERIAL PRIMARY KEY,
    transfer_id VARCHAR(32) NOT NULL REFERENCES town_transfers(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    good VARCHAR(16) NOT NULL,
    amount INT NOT NULL CHECK (amount > 0),
    delivered INT NOT NULL DEFAULT 0 CHECK (delivered >= 0 AND delivered <= amount),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    delivered_at TIMESTAMPTZ,
    UNIQUE (transfer_id, user_id, good)
);

CREATE INDEX IF NOT EXISTS town_transfer_deliveries_pending ON town_transfer_deliveries (user_id, next_attempt_at, id) WHERE delivered < amount;

-- Receipts outlive offer expiry. A timed-out HTTP retry cannot spend again, even on another day.
CREATE TABLE IF NOT EXISTS town_transfer_requests (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_key VARCHAR(64) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    transfer_id VARCHAR(32) REFERENCES town_transfers(id) ON DELETE SET NULL,
    response JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, request_key)
);

COMMENT ON TABLE town_transfers IS 'Town-only stock escrow and settlement, never usage points or customer balances.';
COMMENT ON TABLE town_transfer_deliveries IS 'Durable incoming goods; confirmed only with the recipient saved-world commit.';
COMMENT ON TABLE town_transfer_requests IS 'Persistent scoped request receipts; same key with a different payload is refused.';
