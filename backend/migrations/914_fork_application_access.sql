-- Preserve application visibility for existing users while making the new-user default explicit.
ALTER TABLE users ADD COLUMN IF NOT EXISTS applications_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ALTER COLUMN applications_enabled SET DEFAULT FALSE;
