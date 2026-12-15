-- Customer-owned Harness is independent of personal desktop grants. Raw AG
-- keys, PINs, access/refresh credentials and invitation secrets are never stored.
CREATE TABLE IF NOT EXISTS harness_employees (
    id UUID PRIMARY KEY,
    owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    team VARCHAR(80) NOT NULL DEFAULT '',
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','deleted')),
    api_key_id BIGINT NOT NULL,
    group_id BIGINT NOT NULL,
    key_fingerprint VARCHAR(64) NOT NULL,
    images BOOLEAN NOT NULL DEFAULT FALSE,
    security_version BIGINT NOT NULL DEFAULT 1,
    version BIGINT NOT NULL DEFAULT 1,
    pin_hash TEXT NOT NULL DEFAULT '',
    pin_version BIGINT NOT NULL DEFAULT 0,
    pin_failed INTEGER NOT NULL DEFAULT 0,
    pin_locked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS harness_employee_active_key ON harness_employees(api_key_id) WHERE status <> 'deleted';
CREATE INDEX IF NOT EXISTS harness_employee_owner ON harness_employees(owner_id,created_at);

CREATE TABLE IF NOT EXISTS harness_devices (
    id VARCHAR(32) PRIMARY KEY CHECK (id ~ '^[0-9a-f]{32}$'),
    employee_id UUID NOT NULL REFERENCES harness_employees(id),
    owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key VARCHAR(43) NOT NULL,
    secret_hash VARCHAR(64) NOT NULL,
    security_version BIGINT NOT NULL,
    alias VARCHAR(80) NOT NULL DEFAULT '',
    hostname VARCHAR(80) NOT NULL DEFAULT '',
    os VARCHAR(16) NOT NULL CHECK (os IN ('windows','macos')),
    app_version VARCHAR(40) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','revoked')),
    version BIGINT NOT NULL DEFAULT 1,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS harness_devices_employee ON harness_devices(owner_id,employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS harness_device_credential ON harness_devices(secret_hash);

CREATE TABLE IF NOT EXISTS harness_requests (
    id UUID PRIMARY KEY,
    owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES harness_employees(id),
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('pairing','pin_reset')),
    state VARCHAR(16) NOT NULL CHECK (state IN ('invited','pending','approved','consumed','denied','expired','cancelled')),
    invite_hash VARCHAR(64) UNIQUE,
    poll_hash VARCHAR(64),
    device_id VARCHAR(32) NOT NULL DEFAULT '',
    public_key VARCHAR(43) NOT NULL DEFAULT '',
    matching_code VARCHAR(16) NOT NULL DEFAULT '',
    alias VARCHAR(80) NOT NULL DEFAULT '',
    hostname VARCHAR(80) NOT NULL DEFAULT '',
    os VARCHAR(16) NOT NULL DEFAULT '',
    app_version VARCHAR(40) NOT NULL DEFAULT '',
    security_version BIGINT NOT NULL,
    version BIGINT NOT NULL DEFAULT 1,
    expires_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS harness_requests_owner_state ON harness_requests(owner_id,state,updated_at);
CREATE INDEX IF NOT EXISTS harness_requests_active_device ON harness_requests(device_id) WHERE state IN ('pending','approved');
CREATE UNIQUE INDEX IF NOT EXISTS harness_one_active_pin_reset ON harness_requests(employee_id) WHERE kind='pin_reset' AND state IN ('pending','approved');

CREATE TABLE IF NOT EXISTS harness_sessions (
    id UUID PRIMARY KEY,
    device_id VARCHAR(32) NOT NULL REFERENCES harness_devices(id),
    employee_id UUID NOT NULL REFERENCES harness_employees(id),
    access_hash VARCHAR(64) UNIQUE NOT NULL,
    refresh_hash VARCHAR(64) UNIQUE NOT NULL,
    previous_refresh_hash VARCHAR(64) NOT NULL DEFAULT '',
    security_version BIGINT NOT NULL,
    pin_version BIGINT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    refresh_expires_at TIMESTAMPTZ NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS harness_sessions_device ON harness_sessions(device_id);
CREATE INDEX IF NOT EXISTS harness_sessions_employee ON harness_sessions(employee_id);
CREATE INDEX IF NOT EXISTS harness_sessions_previous_refresh ON harness_sessions(previous_refresh_hash) WHERE previous_refresh_hash<>'';
CREATE TABLE IF NOT EXISTS harness_refresh_replay (
    refresh_hash VARCHAR(64) PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES harness_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS harness_audit (
    id BIGSERIAL PRIMARY KEY,
    owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    employee_id UUID,
    device_id VARCHAR(32),
    action VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS harness_audit_owner ON harness_audit(owner_id,created_at DESC);
