-- The weekly model check (internal/modelcheck). Three tables of its own; nothing else reads or writes them.
CREATE TABLE IF NOT EXISTS model_check_runs (
    id            BIGSERIAL PRIMARY KEY,
    kind          VARCHAR(16) NOT NULL CHECK (kind IN ('weekly','single')),
    state         VARCHAR(16) NOT NULL CHECK (state IN ('queued','running','finished','stopped','failed','skipped')),
    due_at        TIMESTAMPTZ NOT NULL,
    seed          BIGINT NOT NULL,
    test_version  INTEGER NOT NULL,
    questions     JSONB NOT NULL DEFAULT '[]',
    library       VARCHAR(64) NOT NULL DEFAULT '',
    library_date  VARCHAR(64) NOT NULL DEFAULT '',
    models        JSONB NOT NULL,
    model_budget  INTEGER NOT NULL,
    run_budget    INTEGER NOT NULL,
    hidden        BOOLEAN NOT NULL DEFAULT FALSE,
    note          TEXT NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at    TIMESTAMPTZ,
    finished_at   TIMESTAMPTZ
);
-- Never two runs at once, and never two runs for one planned time.
CREATE UNIQUE INDEX IF NOT EXISTS model_check_one_open_run ON model_check_runs ((TRUE)) WHERE state IN ('queued','running');
CREATE UNIQUE INDEX IF NOT EXISTS model_check_one_weekly_run ON model_check_runs (due_at) WHERE kind = 'weekly';

CREATE TABLE IF NOT EXISTS model_check_results (
    run_id        BIGINT NOT NULL REFERENCES model_check_runs(id) ON DELETE CASCADE,
    model         VARCHAR(100) NOT NULL,
    place         INTEGER NOT NULL,
    done          BOOLEAN NOT NULL DEFAULT FALSE,
    entry         VARCHAR(100) NOT NULL DEFAULT '',
    outcome       VARCHAR(24) NOT NULL DEFAULT 'incomplete',
    confidence    DOUBLE PRECISION NOT NULL DEFAULT 0,
    closest       VARCHAR(100) NOT NULL DEFAULT '',
    closest_by    DOUBLE PRECISION NOT NULL DEFAULT 0,
    rounds        INTEGER NOT NULL DEFAULT 0,
    numbers       INTEGER NOT NULL DEFAULT 0,
    drawing       JSONB NOT NULL DEFAULT '{}',
    effort        VARCHAR(16) NOT NULL DEFAULT '',
    marks         VARCHAR(64) NOT NULL DEFAULT '',
    input_tokens  BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0,
    thinking_tokens BIGINT,
    stop          VARCHAR(24) NOT NULL DEFAULT '',
    finished_at   TIMESTAMPTZ,
    PRIMARY KEY (run_id, model)
);

-- One row for each request that was paid for. A run that starts again reads them and asks only what is missing.
CREATE TABLE IF NOT EXISTS model_check_replies (
    run_id        BIGINT NOT NULL,
    model         VARCHAR(100) NOT NULL,
    part          VARCHAR(16) NOT NULL CHECK (part IN ('numbers','question')),
    round         INTEGER NOT NULL,
    slot          INTEGER NOT NULL,
    challenge     JSONB,
    status        VARCHAR(16) NOT NULL,
    text          TEXT NOT NULL DEFAULT '',
    mark          JSONB,
    answered_by   VARCHAR(200) NOT NULL DEFAULT '',
    detail        TEXT NOT NULL DEFAULT '',
    request_id    VARCHAR(200) NOT NULL DEFAULT '',
    effort        VARCHAR(16) NOT NULL DEFAULT '',
    input_tokens  BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0,
    thinking_tokens BIGINT,
    took_ms       BIGINT NOT NULL DEFAULT 0,
    attempts      INTEGER NOT NULL DEFAULT 1,
    at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (run_id, model, part, round, slot),
    FOREIGN KEY (run_id, model) REFERENCES model_check_results(run_id, model) ON DELETE CASCADE
);
