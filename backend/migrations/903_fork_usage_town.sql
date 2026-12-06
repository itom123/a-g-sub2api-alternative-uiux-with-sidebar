-- 用量小镇 (Usage Town): each customer's island, grown by using AG (points: see town/src/points.ts).
-- See docs/fork/USAGE-TOWN.md. The town keeps its own permanent record of usage, so it never
-- shrinks when usage_logs rows reach their retention; usage_logs retention is unchanged.

-- Usage by customer and calendar day (Asia/Shanghai), kept indefinitely: requests, tokens and spend,
-- from which each day's points are worked out. Filled incrementally from usage_logs by id; each day's
-- yuan are converted at the rate in force when they were recorded, so a day's points never move with
-- the exchange rate.
CREATE TABLE IF NOT EXISTS town_usage_daily (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bucket_date DATE NOT NULL,
    requests BIGINT NOT NULL DEFAULT 0,
    input_tokens BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0,
    cache_creation_tokens BIGINT NOT NULL DEFAULT 0,
    cache_read_tokens BIGINT NOT NULL DEFAULT 0,
    actual_cost_usd DECIMAL(20, 10) NOT NULL DEFAULT 0,
    actual_cost_cny DECIMAL(20, 10) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, bucket_date)
);

COMMENT ON TABLE town_usage_daily IS 'Usage Town ledger: per-customer daily usage kept indefinitely, independent of usage_logs retention.';

-- One row: how far the ledger has read usage_logs, and the last usable CNY rate.
CREATE TABLE IF NOT EXISTS town_ledger_state (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    last_usage_log_id BIGINT NOT NULL DEFAULT 0,
    last_cny_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO town_ledger_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Each customer's town: the engine's save and what AG shows beside it. public_id is the only
-- identifier other customers ever see (the region map); names are generated from the seed.
CREATE TABLE IF NOT EXISTS towns (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    public_id UUID NOT NULL UNIQUE,
    seed BIGINT NOT NULL,
    stem VARCHAR(16) NOT NULL DEFAULT '',
    name VARCHAR(16) NOT NULL DEFAULT '',
    tier SMALLINT NOT NULL DEFAULT 0,
    condition VARCHAR(16) NOT NULL DEFAULT 'founding',
    -- Lifetime points (the town's unit, earned by using AG) the engine last grew the town for.
    points DOUBLE PRECISION NOT NULL DEFAULT 0,
    growth_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
    -- Game minutes of building owed back for buildings lost to unpaid upkeep.
    rebuild_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
    -- The upkeep the engine last applied: homes kept up, and whether the granary was empty.
    kept_homes DOUBLE PRECISION NOT NULL DEFAULT 0,
    hungry BOOLEAN NOT NULL DEFAULT FALSE,
    -- When the official last held a huddle (碰头会), tending the town from its public fund (公积金).
    council_at TIMESTAMPTZ,
    -- Game minutes of rebuilding owed for what the weather's disasters brought down (the official
    -- spends them in its huddles); the last calendar day (days since 1970-01-01, Asia/Shanghai)
    -- whose disaster the town has had; and when a disaster last did it harm.
    repair_minutes DOUBLE PRECISION NOT NULL DEFAULT 0,
    weather_day BIGINT,
    disaster_at TIMESTAMPTZ,
    -- The official in office when the engine last ran: its temperament and term (town/src/temperament.ts).
    official VARCHAR(16) NOT NULL DEFAULT '',
    official_term BIGINT,
    pending_goods JSONB NOT NULL DEFAULT '{}'::jsonb,
    summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    save_gz BYTEA,
    engine_version VARCHAR(32) NOT NULL DEFAULT '',
    version BIGINT NOT NULL DEFAULT 0,
    caught_up BOOLEAN NOT NULL DEFAULT FALSE,
    region_x INT,
    region_y INT,
    picture BYTEA,
    picture_type VARCHAR(16),
    picture_at TIMESTAMPTZ,
    advanced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS towns_region_cell ON towns (region_x, region_y) WHERE region_x IS NOT NULL;

-- Every town's name stem is its own, so no two towns in the region share a name.
CREATE UNIQUE INDEX IF NOT EXISTS towns_stem ON towns (stem) WHERE stem <> '';

-- The town's journal (镇志): what the engine and the region reported, as data the page words.
CREATE TABLE IF NOT EXISTS town_events (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    kind VARCHAR(32) NOT NULL,
    data JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS town_events_user_at ON town_events (user_id, at DESC);

-- Grain neighbours sent a town, by calendar day (Asia/Shanghai): part of its granary, kept with the
-- ledger, so a town's upkeep can always be worked out again from the start.
CREATE TABLE IF NOT EXISTS town_aid_daily (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bucket_date DATE NOT NULL,
    aid_points DECIMAL(20, 10) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, bucket_date)
);

-- What a town's official drew from its public fund (公积金: the points its full granary could not
-- hold), by calendar day (Asia/Shanghai) and kind: "official" (building, huddles) or "aid" (grain
-- sent to neighbours). With the ledger and the aid ledger, the purse can always be worked out again.
CREATE TABLE IF NOT EXISTS town_spend_daily (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bucket_date DATE NOT NULL,
    kind VARCHAR(16) NOT NULL,
    points DECIMAL(20, 10) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, bucket_date, kind)
);

-- When one town last helped or traded with another, so neighbours interact at a steady pace.
CREATE TABLE IF NOT EXISTS town_region_links (
    from_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(16) NOT NULL,
    at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (from_user, to_user, kind)
);

-- How two neighbouring towns get on, from -100 to 100: trade, gifts, grain and help after a disaster
-- raise it; a neighbour in need left without help lowers it; without dealings it drifts back toward
-- nothing. One row per pair, the lower user id first.
CREATE TABLE IF NOT EXISTS town_relations (
    a_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    b_user BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    score DOUBLE PRECISION NOT NULL DEFAULT 0,
    deals INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (a_user, b_user),
    CHECK (a_user < b_user)
);
