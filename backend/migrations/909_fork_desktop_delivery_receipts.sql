-- Private personal delivery v1 candidate; no legacy grant migration.
CREATE TABLE IF NOT EXISTS desktop_delivery_receipts (
 id VARCHAR(32) PRIMARY KEY,
 secret_hash VARCHAR(43) NOT NULL,
 request_hash VARCHAR(43) NOT NULL,
 grant_id VARCHAR(43) NOT NULL UNIQUE,
 owner_id BIGINT NOT NULL REFERENCES users(id),
 phase TEXT NOT NULL CHECK (phase IN ('pending','activating','active','cancelled','expired')),
 ack_deadline BIGINT NOT NULL,
 grant_expires BIGINT NOT NULL DEFAULT 0,
 ticket JSONB NOT NULL,
 profile JSONB NOT NULL,
 grant_payload JSONB,
 key_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
 cleanup_pending BOOLEAN NOT NULL DEFAULT FALSE,
 created_at BIGINT NOT NULL,
 updated_at BIGINT NOT NULL,
 retain_until BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS desktop_delivery_owner_pending ON desktop_delivery_receipts(owner_id,phase,ack_deadline);
CREATE INDEX IF NOT EXISTS desktop_delivery_cleanup ON desktop_delivery_receipts(cleanup_pending,phase,ack_deadline,grant_expires,retain_until);
