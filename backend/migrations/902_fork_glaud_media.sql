-- Recording bodies and media stay on the processing host. The worker returns a
-- complete, workspace-scoped inventory for these receipts after durable writes.
CREATE TABLE IF NOT EXISTS glaud_media_usage (
    workspace_id UUID PRIMARY KEY REFERENCES glaud_workspaces(workspace_id) ON DELETE CASCADE,
    used_bytes BIGINT NOT NULL CHECK (used_bytes >= 0),
    reserved_bytes BIGINT NOT NULL CHECK (reserved_bytes >= 0),
    observed_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS glaud_media_jobs (
    workspace_id UUID NOT NULL REFERENCES glaud_workspaces(workspace_id) ON DELETE CASCADE,
    job_id TEXT NOT NULL,
    status TEXT NOT NULL,
    bytes BIGINT NOT NULL CHECK (bytes >= 0),
    created_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ,
    source_expires_at TIMESTAMPTZ,
    result_expires_at TIMESTAMPTZ,
    PRIMARY KEY (workspace_id, job_id)
);
CREATE TABLE IF NOT EXISTS glaud_media_uploads (
    workspace_id UUID NOT NULL REFERENCES glaud_workspaces(workspace_id) ON DELETE CASCADE,
    upload_id TEXT NOT NULL,
    bytes BIGINT NOT NULL CHECK (bytes > 0),
    received_bytes BIGINT NOT NULL CHECK (received_bytes BETWEEN 0 AND bytes),
    expires_at TIMESTAMPTZ NOT NULL,
    job_id TEXT,
    PRIMARY KEY (workspace_id, upload_id)
);
