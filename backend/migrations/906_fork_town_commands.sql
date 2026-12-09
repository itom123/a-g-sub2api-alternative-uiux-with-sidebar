-- The player's orders to their town (stage 4, engine ag-town-20): queued here, applied by the engine at the town's
-- next call, each settled applied or refused (with the town's own reason) in the same transaction as the save it
-- changed. Additive only: never rewrites 903–905, Town saves or the usage ledger.
CREATE TABLE IF NOT EXISTS town_commands (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- The client's idempotency key: the same order sent twice is queued once.
    command_key VARCHAR(64) NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('edit', 'switch', 'policy', 'handback', 'repair')),
    payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    state VARCHAR(12) NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'applied', 'refused')),
    reason VARCHAR(32),
    partial BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    settled_at TIMESTAMPTZ,
    UNIQUE (user_id, command_key),
    CHECK ((state = 'queued') = (settled_at IS NULL)),
    CHECK (state <> 'refused' OR reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS town_commands_queued ON town_commands (user_id, id) WHERE state = 'queued';
CREATE INDEX IF NOT EXISTS town_commands_recent ON town_commands (user_id, created_at DESC);
