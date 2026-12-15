-- Count failures on each approved installation as well as across the employee.
-- Existing employee counts and locks remain authoritative across this upgrade.
ALTER TABLE harness_devices ADD COLUMN IF NOT EXISTS pin_failed INTEGER NOT NULL DEFAULT 0
    CHECK (pin_failed BETWEEN 0 AND 10);
