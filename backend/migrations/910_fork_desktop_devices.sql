-- A supervisor can give a signed installation a subset of its owner's keys.
-- Never persist an API key, bearer, signing key, or unencrypted credential here.
CREATE TABLE IF NOT EXISTS desktop_user_policies (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    managed BOOLEAN NOT NULL DEFAULT FALSE,
    mode_revision BIGINT NOT NULL DEFAULT 0,
    revision BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS desktop_installations (
    user_id BIGINT NOT NULL REFERENCES desktop_user_policies(user_id) ON DELETE CASCADE,
    device_id VARCHAR(32) NOT NULL CHECK (device_id ~ '^[0-9a-f]{32}$'),
    note VARCHAR(48) NOT NULL DEFAULT '',
    -- Keys are the authorised AG group IDs. Values are owner-scoped key IDs.
    assignments JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(assignments) = 'object'),
    paused JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(paused) = 'array'),
    access_revision BIGINT NOT NULL DEFAULT 0,
    revision BIGINT NOT NULL DEFAULT 0,
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, device_id)
);

-- The grant owns these credentials and deletes them on logout. A name is
-- editable, so it cannot establish whether a key is safe to assign.
CREATE TABLE IF NOT EXISTS desktop_issued_keys (
    key_id BIGINT PRIMARY KEY REFERENCES api_keys(id) ON DELETE CASCADE
);
INSERT INTO desktop_issued_keys(key_id)
SELECT id FROM api_keys
WHERE deleted_at IS NULL AND name ~ '^(AG Desktop|AG_>|AG_&gt;) · [a-zA-Z0-9_-]{8}( · #[1-9][0-9]*)?$'
ON CONFLICT DO NOTHING;
