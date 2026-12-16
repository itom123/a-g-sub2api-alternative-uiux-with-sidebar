-- Existing manual keys and existing device/session rows stay untouched.
-- A NULL generation is accepted only for a pre-migration installation.
ALTER TABLE harness_employees ADD COLUMN IF NOT EXISTS device_keys_only BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE harness_requests ADD COLUMN IF NOT EXISTS device_key_version SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE harness_requests ADD COLUMN IF NOT EXISTS replace_device_id VARCHAR(32) NOT NULL DEFAULT '';
ALTER TABLE harness_requests ADD COLUMN IF NOT EXISTS replace_version BIGINT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS harness_device_keys (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL UNIQUE,
    device_id VARCHAR(32) NOT NULL,
    employee_id UUID NOT NULL REFERENCES harness_employees(id) ON DELETE CASCADE,
    owner_id BIGINT NOT NULL,
    group_id BIGINT NOT NULL,
    billing_key_id BIGINT NOT NULL,
    verifier VARCHAR(64) NOT NULL UNIQUE,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    retired_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS harness_device_current_key ON harness_device_keys(device_id) WHERE retired_at IS NULL;
CREATE INDEX IF NOT EXISTS harness_device_key_history ON harness_device_keys(employee_id,device_id);
ALTER TABLE harness_devices ADD COLUMN IF NOT EXISTS device_key_id UUID;
ALTER TABLE harness_sessions ADD COLUMN IF NOT EXISTS device_key_id UUID;

-- Keep old proof hashes solely to distinguish an explicit retirement from
-- network, session or entitlement failure after a same-installation rotation.
CREATE TABLE IF NOT EXISTS harness_retired_credentials (
    secret_hash VARCHAR(64) PRIMARY KEY,
    device_id VARCHAR(32) NOT NULL REFERENCES harness_devices(id) ON DELETE CASCADE,
    retired_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- No bearer credential is stored in these accounting rows. Normal key update,
-- group migration, bulk reset and deletion must never turn one into a bearer.
CREATE OR REPLACE FUNCTION harness_guard_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status='harness_ledger' THEN
        IF TG_OP='DELETE' THEN
            IF EXISTS (SELECT 1 FROM users WHERE id=OLD.user_id) THEN
                RAISE EXCEPTION 'managed employee ledger';
            END IF;
            RETURN OLD;
        END IF;
        IF (NEW.id,NEW.user_id,NEW.group_id,NEW.key,NEW.status,NEW.deleted_at,NEW.expires_at)
           IS DISTINCT FROM (OLD.id,OLD.user_id,OLD.group_id,OLD.key,OLD.status,OLD.deleted_at,OLD.expires_at)
           OR NEW.quota_used < OLD.quota_used THEN
            RAISE EXCEPTION 'immutable employee ledger';
        END IF;
    ELSIF TG_OP='UPDATE' AND NEW.status='harness_ledger' THEN
        RAISE EXCEPTION 'cannot convert a general key';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS harness_ledger_guard ON api_keys;
CREATE TRIGGER harness_ledger_guard BEFORE UPDATE OR DELETE ON api_keys
    FOR EACH ROW EXECUTE FUNCTION harness_guard_ledger();

CREATE OR REPLACE FUNCTION harness_guard_device_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='DELETE' THEN
        IF EXISTS (SELECT 1 FROM harness_employees WHERE id=OLD.employee_id) THEN
            RAISE EXCEPTION 'device key history is immutable';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL OR
       (to_jsonb(NEW) - 'retired_at') IS DISTINCT FROM (to_jsonb(OLD) - 'retired_at') THEN
        RAISE EXCEPTION 'device key can only be retired once';
    END IF;
    RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS harness_device_key_guard ON harness_device_keys;
CREATE TRIGGER harness_device_key_guard BEFORE UPDATE OR DELETE ON harness_device_keys
    FOR EACH ROW EXECUTE FUNCTION harness_guard_device_key();

CREATE OR REPLACE FUNCTION harness_guard_employee_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.device_keys_only IS DISTINCT FROM OLD.device_keys_only OR
       ((OLD.device_keys_only OR EXISTS (SELECT 1 FROM harness_device_keys WHERE employee_id=OLD.id))
         AND (NEW.group_id,NEW.api_key_id) IS DISTINCT FROM (OLD.group_id,OLD.api_key_id)) THEN
        RAISE EXCEPTION 'immutable employee key scope';
    END IF;
    RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS harness_employee_scope_guard ON harness_employees;
CREATE TRIGGER harness_employee_scope_guard BEFORE UPDATE OF device_keys_only,owner_id,group_id,api_key_id
    ON harness_employees FOR EACH ROW EXECUTE FUNCTION harness_guard_employee_scope();

-- Also fences a mixed fleet. An old writer cannot insert a shared device or
-- replace the proof on an existing installation without a new generation.
CREATE OR REPLACE FUNCTION harness_guard_installation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='UPDATE' AND (OLD.id,OLD.owner_id,OLD.employee_id,OLD.public_key)
      IS DISTINCT FROM (NEW.id,NEW.owner_id,NEW.employee_id,NEW.public_key) THEN
        RAISE EXCEPTION 'immutable installation';
    END IF;
    IF TG_OP='UPDATE' AND (NEW.secret_hash IS DISTINCT FROM OLD.secret_hash OR NEW.status='revoked') THEN
        INSERT INTO harness_retired_credentials(secret_hash,device_id)
            VALUES(OLD.secret_hash,OLD.id) ON CONFLICT DO NOTHING;
    END IF;
    IF NEW.status='revoked' THEN
        UPDATE harness_device_keys SET retired_at=NOW()
          WHERE device_id=NEW.id AND employee_id=NEW.employee_id AND retired_at IS NULL;
    ELSIF TG_OP='INSERT' OR NEW.device_key_id IS DISTINCT FROM OLD.device_key_id
        OR NEW.secret_hash IS DISTINCT FROM OLD.secret_hash OR OLD.status='revoked' THEN
        IF EXISTS (SELECT 1 FROM harness_retired_credentials WHERE secret_hash=NEW.secret_hash)
           OR (TG_OP='UPDATE' AND NEW.device_key_id IS NOT DISTINCT FROM OLD.device_key_id)
           OR NOT EXISTS (
            SELECT 1 FROM harness_device_keys k JOIN harness_employees e ON e.id=k.employee_id
            WHERE k.id=NEW.device_key_id AND k.device_id=NEW.id AND k.employee_id=NEW.employee_id
              AND k.owner_id=NEW.owner_id AND e.owner_id=NEW.owner_id AND k.group_id=e.group_id
              AND k.billing_key_id=e.api_key_id AND k.retired_at IS NULL
        ) THEN RAISE EXCEPTION 'new device key required'; END IF;
    END IF;
    RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS harness_installation_guard ON harness_devices;
CREATE TRIGGER harness_installation_guard BEFORE INSERT OR UPDATE ON harness_devices
    FOR EACH ROW EXECUTE FUNCTION harness_guard_installation();

CREATE OR REPLACE FUNCTION harness_guard_session_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='UPDATE' AND (OLD.revoked AND NOT NEW.revoked OR
        (NEW.device_id,NEW.employee_id,NEW.device_key_id) IS DISTINCT FROM (OLD.device_id,OLD.employee_id,OLD.device_key_id)) THEN
        RAISE EXCEPTION 'immutable session binding';
    END IF;
    IF NOT NEW.revoked AND NOT EXISTS (
        SELECT 1 FROM harness_devices d WHERE d.id=NEW.device_id AND d.employee_id=NEW.employee_id
        AND d.status='active' AND d.device_key_id IS NOT DISTINCT FROM NEW.device_key_id
    ) THEN RAISE EXCEPTION 'invalid device session'; END IF;
    RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS harness_session_key_guard ON harness_sessions;
CREATE TRIGGER harness_session_key_guard BEFORE INSERT OR UPDATE ON harness_sessions
    FOR EACH ROW EXECUTE FUNCTION harness_guard_session_key();
