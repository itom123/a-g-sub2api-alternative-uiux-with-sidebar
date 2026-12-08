-- Additive world/knowledge/journey state. Never rewrites 903/904, Town saves or the usage ledger.
CREATE TABLE IF NOT EXISTS town_world_profiles (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    generator VARCHAR(32) NOT NULL,
    version INT NOT NULL CHECK (version > 0),
    profile JSONB NOT NULL CHECK (jsonb_typeof(profile) = 'object'),
    sha256 CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS town_atlas_knowledge (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deposit_id VARCHAR(32) NOT NULL,
    world_id SMALLINT NOT NULL DEFAULT 1 REFERENCES town_world_profiles(id),
    knowledge VARCHAR(16) NOT NULL CHECK (knowledge IN ('surveyed', 'traded')),
    area_x SMALLINT NOT NULL CHECK (area_x >= 0 AND area_x < 144),
    area_y SMALLINT NOT NULL CHECK (area_y >= 0 AND area_y < 144),
    radius SMALLINT NOT NULL CHECK (radius >= 0 AND radius <= 8),
    band_low SMALLINT NOT NULL CHECK (band_low BETWEEN 1 AND 5),
    band_high SMALLINT NOT NULL CHECK (band_high BETWEEN band_low AND 5),
    learned_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, deposit_id),
    CHECK ((knowledge = 'surveyed' AND radius = 0 AND band_low = band_high)
        OR (knowledge = 'traded' AND radius >= 4 AND band_high > band_low))
);

-- Dispatch, this record and both delivery legs commit with the real warehouse debit.
-- next_attempt_at in the EXISTING outbox enforces arrival even under the ag15 rollback reader.
CREATE TABLE IF NOT EXISTS town_transfer_journeys (
    transfer_id VARCHAR(32) NOT NULL REFERENCES town_transfers(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    model VARCHAR(32) NOT NULL,
    weather VARCHAR(16) NOT NULL,
    route JSONB NOT NULL CHECK (jsonb_typeof(route) = 'object'),
    departed_at TIMESTAMPTZ NOT NULL,
    arrives_at TIMESTAMPTZ NOT NULL,
    CHECK (arrives_at >= departed_at),
    PRIMARY KEY (transfer_id, user_id)
);

CREATE INDEX IF NOT EXISTS town_transfer_journeys_due ON town_transfer_journeys(arrives_at);
