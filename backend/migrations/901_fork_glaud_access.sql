-- Glaud membership is independent of AG roles, wallet balances and subscriptions.
CREATE TABLE glaud_settings (
    singleton BOOLEAN PRIMARY KEY CHECK (singleton),
    capacity SMALLINT NOT NULL CHECK (capacity BETWEEN 1 AND 50),
    imported_capacity SMALLINT CHECK (imported_capacity BETWEEN 1 AND 50)
);
INSERT INTO glaud_settings (singleton,capacity) VALUES (TRUE, 3);

CREATE TABLE glaud_workspaces (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL UNIQUE,
    approved BOOLEAN NOT NULL,
    grant_version BIGINT NOT NULL DEFAULT 1,
    decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    preferences JSONB NOT NULL DEFAULT '{"language":"","export_format":"txt","speaker_names":[]}'
);

-- Reserve the three historical identities on a fresh install. Only a privately
-- reconciled inventory may release an inactive slot or bind it to an AG account.
CREATE TABLE glaud_legacy_slots (
    slot SMALLINT PRIMARY KEY CHECK (slot BETWEEN 1 AND 3),
    legacy_uid VARCHAR(16) UNIQUE CHECK (legacy_uid ~ '^[0-9a-f]{16}$'),
    reserved BOOLEAN NOT NULL DEFAULT TRUE,
    workspace_id UUID UNIQUE REFERENCES glaud_workspaces(workspace_id) ON DELETE SET NULL,
    reconciled BOOLEAN NOT NULL DEFAULT FALSE,
    legacy_active BOOLEAN,
    linked_at TIMESTAMPTZ
);
INSERT INTO glaud_legacy_slots (slot) VALUES (1), (2), (3);

CREATE TABLE glaud_access_requests (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    reason VARCHAR(500) NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','rejected')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '90 days',
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX glaud_access_requests_expiry ON glaud_access_requests(expires_at);

CREATE TABLE glaud_approval_mail (
    user_id BIGINT PRIMARY KEY REFERENCES glaud_workspaces(user_id) ON DELETE CASCADE,
    grant_version BIGINT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','sending','sent','failed','unknown','cancelled')),
    attempted_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0
);

-- File removal needs a durable worker receipt. The queue survives hard deletes,
-- holds no email or speaker data, and keeps the original storage identifier.
CREATE TABLE glaud_workspace_purges (
    workspace_id UUID PRIMARY KEY,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ
);
CREATE FUNCTION glaud_record_workspace_purge() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO glaud_workspace_purges(workspace_id) VALUES (OLD.workspace_id)
        ON CONFLICT DO NOTHING;
    UPDATE glaud_legacy_slots SET reserved=FALSE WHERE workspace_id=OLD.workspace_id;
    RETURN OLD;
END $$;
CREATE TRIGGER glaud_record_workspace_purge BEFORE DELETE ON glaud_workspaces
    FOR EACH ROW EXECUTE FUNCTION glaud_record_workspace_purge();

CREATE FUNCTION glaud_on_account_soft_delete() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM glaud_access_requests WHERE user_id=NEW.id;
    DELETE FROM glaud_workspaces WHERE user_id=NEW.id;
    RETURN NEW;
END $$;
CREATE TRIGGER glaud_on_account_soft_delete AFTER UPDATE OF deleted_at ON users
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION glaud_on_account_soft_delete();
