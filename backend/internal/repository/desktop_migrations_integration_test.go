//go:build integration

package repository

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/desktopkeys"
	"github.com/Wei-Shaw/sub2api/migrations"
	"github.com/stretchr/testify/require"
)

func TestDesktopMigrationsBootstrapAndUpgrade(t *testing.T) {
	files := []string{
		"908_fork_managed_harness.sql",
		"909_fork_desktop_delivery_receipts.sql",
		"910_fork_desktop_devices.sql",
		"911_fork_harness_device_pin_attempts.sql",
	}
	t.Run("empty_bootstrap_and_restart", func(t *testing.T) {
		// TestMain applied the complete embedded migration set to an empty
		// database. A second pass must verify every recorded checksum.
		require.NoError(t, ApplyMigrations(t.Context(), integrationDB))
		for _, file := range files {
			var count int
			require.NoError(t, integrationDB.QueryRowContext(t.Context(),
				"SELECT COUNT(*) FROM schema_migrations WHERE filename=$1", file).Scan(&count))
			require.Equal(t, 1, count, file)
		}
		var checksum string
		require.NoError(t, integrationDB.QueryRowContext(t.Context(),
			"SELECT checksum FROM schema_migrations WHERE filename=$1", desktopkeys.Migration).Scan(&checksum))
		require.Equal(t, desktopkeys.Checksum, checksum)
		for _, table := range []string{"harness_employees", "harness_devices", "harness_requests", "harness_sessions",
			"harness_refresh_replay", "harness_audit", "desktop_delivery_receipts", "desktop_user_policies",
			"desktop_installations", "desktop_issued_keys"} {
			var present bool
			require.NoError(t, integrationDB.QueryRowContext(t.Context(), "SELECT to_regclass($1) IS NOT NULL", table).Scan(&present))
			require.True(t, present, table)
		}
	})
	t.Run("populated_907_subset_and_replay", func(t *testing.T) {
		tx := testTx(t)
		ctx := t.Context()
		// Exclude public entirely. A reference to a later migration must not
		// succeed just because the integration database already has that table.
		_, err := tx.ExecContext(ctx, `CREATE SCHEMA ag_desktop_upgrade_test;
 SET LOCAL search_path = ag_desktop_upgrade_test;
 CREATE TABLE users (id BIGINT PRIMARY KEY);
 CREATE TABLE api_keys (id BIGINT PRIMARY KEY, user_id BIGINT REFERENCES users(id),
   name TEXT NOT NULL, deleted_at TIMESTAMPTZ, quota NUMERIC, quota_used NUMERIC);
 INSERT INTO users VALUES (1),(2);
 INSERT INTO api_keys VALUES
   (1,1,'AG Desktop · 00000001',NULL,9,2),
   (2,1,'AG_&gt; · 00000002 · #31',NULL,8,3),
   (3,1,'AG_> · 00000003',NULL,7,4),
   (4,2,'customer key',NULL,6,5),
   (5,2,'AG Desktop · 00000005',NOW(),5,1);
 CREATE TABLE before_keys AS SELECT * FROM api_keys;`)
		require.NoError(t, err)
		for range 2 {
			for _, file := range files {
				data, err := migrations.FS.ReadFile(file)
				require.NoError(t, err)
				_, err = tx.ExecContext(ctx, string(data))
				require.NoError(t, err, file)
			}
		}
		var attempts int
		require.NoError(t, tx.QueryRowContext(ctx, "SELECT COUNT(pin_failed) FROM harness_devices").Scan(&attempts))
		require.Zero(t, attempts)
		var unchanged bool
		require.NoError(t, tx.QueryRowContext(ctx, `SELECT NOT EXISTS (
 (SELECT * FROM api_keys EXCEPT SELECT * FROM before_keys)
 UNION ALL (SELECT * FROM before_keys EXCEPT SELECT * FROM api_keys))`).Scan(&unchanged))
		require.True(t, unchanged)
		// Even an exact generated-looking name can belong to a manual key.
		var issued int
		require.NoError(t, tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM desktop_issued_keys").Scan(&issued))
		require.Zero(t, issued)
		var created int
		require.NoError(t, tx.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM harness_employees) +
 (SELECT COUNT(*) FROM desktop_delivery_receipts) + (SELECT COUNT(*) FROM desktop_user_policies)`).Scan(&created))
		require.Zero(t, created)
	})
}
