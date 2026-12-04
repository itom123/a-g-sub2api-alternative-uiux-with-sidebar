package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

func TestGlaudDefaultsClosed(t *testing.T) {
	t.Setenv("GLAUD_ENABLED", "")
	s := NewGlaudService(nil, nil, nil)
	state, err := s.State(context.Background(), 3)
	require.NoError(t, err)
	require.False(t, state.Enabled)
	_, err = s.Workspace(context.Background(), 3)
	require.ErrorIs(t, err, errGlaudDisabled)
	t.Setenv("GLAUD_ENABLED", "TRUE")
	require.False(t, GlaudEnabled())
}
func TestGlaudPreferencesValidation(t *testing.T) {
	p := GlaudPreferences{Language: "zh", ExportFormat: "docx", SpeakerNames: []string{" Ada ", "Ada", "李"}}
	require.NoError(t, p.normalize())
	require.Equal(t, []string{"Ada", "李"}, p.SpeakerNames)
	for _, p := range []GlaudPreferences{{Language: "xx", ExportFormat: "md"}, {ExportFormat: "html"}, {ExportFormat: "md", SpeakerNames: []string{"A\nB"}}} {
		require.Error(t, p.normalize())
	}
}

func glaudTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("GLAUD_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set GLAUD_TEST_DATABASE_URL to a disposable PostgreSQL database")
	}
	base, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	schema := fmt.Sprintf("glaud_qa_%d", time.Now().UnixNano())
	_, err = base.Exec(`CREATE SCHEMA ` + schema)
	require.NoError(t, err)
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := sql.Open("postgres", u.String())
	require.NoError(t, err)
	t.Cleanup(func() {
		require.NoError(t, db.Close())
		_, err := base.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)
		require.NoError(t, err)
		require.NoError(t, base.Close())
	})
	_, err = db.Exec(`CREATE TABLE users(id bigint PRIMARY KEY,email text NOT NULL,username text NOT NULL DEFAULT '',status text DEFAULT 'active',role text DEFAULT 'user',deleted_at timestamptz);
        INSERT INTO users(id,email,role) VALUES (1,'owner@example.test','admin');
        INSERT INTO users(id,email) SELECT n,'member'||n||'@example.test' FROM generate_series(2,8) n;`)
	require.NoError(t, err)
	migration, err := os.ReadFile("../../migrations/901_fork_glaud_access.sql")
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	return db
}

func glaudTestRevision(t *testing.T, s *GlaudService, id int64) string {
	t.Helper()
	var revision string
	err := s.db.QueryRowContext(context.Background(), `SELECT `+glaudRevisionSQL+glaudAccountJoins+` WHERE u.id=$1`, id).Scan(&revision)
	require.NoError(t, err)
	return revision
}

func TestGlaudPostgresAdmissionAndLifecycle(t *testing.T) {
	t.Setenv("GLAUD_ENABLED", "true")
	db := glaudTestDB(t)
	s := NewGlaudService(db, nil, nil)
	ctx := context.Background()
	var sends atomic.Int32
	s.sendApproval = func(context.Context, string) (string, error) { sends.Add(1); return "failed", errors.New("mail down") }
	_, err := s.Workspace(ctx, 1)
	require.ErrorIs(t, err, errGlaudAccess)
	_, err = s.Request(ctx, 2, "first")
	require.NoError(t, err)
	_, err = s.Request(ctx, 2, "retry")
	require.NoError(t, err)
	_, err = s.Request(ctx, 3, "other")
	require.NoError(t, err)
	require.Error(t, s.Approve(ctx, 2, 2, glaudTestRevision(t, s, 2)))
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for _, id := range []int64{2, 3} {
		wg.Add(1)
		go func() { defer wg.Done(); results <- s.Approve(ctx, 1, id, glaudTestRevision(t, s, id)) }()
	}
	wg.Wait()
	close(results)
	for err := range results {
		require.NoError(t, err)
	}
	a, err := s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, 2, a.Approved)
	require.Len(t, a.Entries, 2)
	require.Equal(t, "failed", a.Entries[0].Delivery)
	member, waiting := int64(2), int64(4)
	_, err = s.Request(ctx, waiting, "review me")
	require.NoError(t, err)
	require.Equal(t, int32(2), sends.Load())
	require.NoError(t, s.Approve(ctx, 1, member, glaudTestRevision(t, s, member)))
	require.Equal(t, int32(2), sends.Load())
	s.sendApproval = func(context.Context, string) (string, error) { sends.Add(1); return "sent", nil }
	require.NoError(t, s.RetryEmail(ctx, 1, member, glaudTestRevision(t, s, member)))
	require.ErrorIs(t, s.RetryEmail(ctx, 1, member, glaudTestRevision(t, s, member)), errGlaudMailState)
	require.Equal(t, int32(3), sends.Load())
	require.NoError(t, s.Reject(ctx, 1, waiting, glaudTestRevision(t, s, waiting)))
	require.NoError(t, s.Reject(ctx, 1, waiting, glaudTestRevision(t, s, waiting)))
	require.Equal(t, int32(3), sends.Load())
	staleRejection := glaudTestRevision(t, s, waiting)
	state, err := s.Request(ctx, waiting, "another try")
	require.NoError(t, err)
	require.Equal(t, "pending", state.Access)
	require.Error(t, s.Reject(ctx, 1, waiting, staleRejection))
	_, err = db.Exec(`UPDATE glaud_access_requests SET expires_at=now()-interval '1 second' WHERE user_id=$1`, waiting)
	require.NoError(t, err)
	state, err = s.State(ctx, waiting)
	require.NoError(t, err)
	require.Equal(t, "none", state.Access)
	workspace, err := s.Workspace(ctx, member)
	require.NoError(t, err)
	prefs := GlaudPreferences{Language: "en", ExportFormat: "md", SpeakerNames: []string{"Reader"}}
	_, err = s.SavePreferences(ctx, member, prefs)
	require.NoError(t, err)
	_, err = s.SavePreferences(ctx, waiting, prefs)
	require.ErrorIs(t, err, errGlaudAccess)
	require.NoError(t, s.Revoke(ctx, 1, member, glaudTestRevision(t, s, member)))
	_, err = s.Workspace(ctx, member)
	require.ErrorIs(t, err, errGlaudAccess)
	require.ErrorIs(t, s.RetryEmail(ctx, 1, member, glaudTestRevision(t, s, member)), errGlaudMailState)
	s.sendApproval = func(context.Context, string) (string, error) {
		sends.Add(1)
		return "unknown", errors.New("lost receipt")
	}
	stale := glaudTestRevision(t, s, member)
	_, err = s.Request(ctx, member, "again")
	require.NoError(t, err)
	require.Error(t, s.Approve(ctx, 1, member, stale))
	require.NoError(t, s.Approve(ctx, 1, member, glaudTestRevision(t, s, member)))
	require.ErrorIs(t, s.RetryEmail(ctx, 1, member, glaudTestRevision(t, s, member)), errGlaudMailState)
	state, err = s.State(ctx, member)
	require.NoError(t, err)
	require.Equal(t, prefs, state.Preferences)
	saved, err := s.Workspace(ctx, member)
	require.NoError(t, err)
	require.Equal(t, workspace, saved)
	_, err = db.Exec(`UPDATE users SET status='disabled' WHERE id=$1`, member)
	require.NoError(t, err)
	_, err = s.Workspace(ctx, member)
	require.ErrorIs(t, err, errGlaudAccess)
	_, err = db.Exec(`UPDATE users SET deleted_at=NOW() WHERE id=$1`, member)
	require.NoError(t, err)
	var purged bool
	err = db.QueryRow(`SELECT EXISTS(SELECT 1 FROM glaud_workspace_purges WHERE workspace_id=$1 AND confirmed_at IS NULL)
        AND NOT EXISTS(SELECT 1 FROM glaud_workspaces WHERE user_id=$2)`, workspace, member).Scan(&purged)
	require.NoError(t, err)
	require.True(t, purged)
}

func TestGlaudPostgresLegacyRehearsal(t *testing.T) {
	t.Setenv("GLAUD_ENABLED", "true")
	db := glaudTestDB(t)
	s := NewGlaudService(db, nil, nil)
	ctx := context.Background()
	active, inactive := true, false
	m := GlaudImportManifest{Capacity: 10, Members: []GlaudImportMember{
		{Slot: 1, LegacyUID: "00000000000000a1", Active: &active},
		{Slot: 2, LegacyUID: "00000000000000b2", Active: &inactive, UserID: 2, OwnerVerified: true},
		{Slot: 3, LegacyUID: "00000000000000c3", Active: &inactive},
	}}
	dry, err := s.ImportMemberships(ctx, m, false)
	require.NoError(t, err)
	require.False(t, dry.Applied)
	require.Equal(t, 1, dry.ActiveUnmapped)
	overview, err := s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Zero(t, overview.Approved)
	actual, err := s.ImportMemberships(ctx, m, true)
	require.NoError(t, err)
	require.True(t, actual.Applied)
	overview, err = s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Zero(t, overview.Approved)
	_, err = s.Workspace(ctx, 2)
	require.ErrorIs(t, err, errGlaudAccess)
	m.Members[0].UserID = 3
	m.Members[0].OwnerVerified = true
	_, err = s.ImportMemberships(ctx, m, true)
	require.NoError(t, err)
	workspace, err := s.Workspace(ctx, 3)
	require.NoError(t, err)
	require.NoError(t, s.Revoke(ctx, 1, 3, glaudTestRevision(t, s, 3)))
	_, err = db.Exec(`UPDATE glaud_settings SET capacity=8 WHERE singleton`)
	require.NoError(t, err)
	_, err = s.ImportMemberships(ctx, m, true)
	require.NoError(t, err)
	_, err = s.Workspace(ctx, 3)
	require.ErrorIs(t, err, errGlaudAccess)
	overview, err = s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Empty(t, overview.Entries)
	var historicalCapacity int
	require.NoError(t, db.QueryRow(`SELECT capacity FROM glaud_settings WHERE singleton`).Scan(&historicalCapacity))
	require.Equal(t, 8, historicalCapacity)
	_, err = db.Exec(`DELETE FROM users WHERE id=3`)
	require.NoError(t, err)
	_, err = s.ImportMemberships(ctx, m, true)
	require.Error(t, err)
	var count int
	err = db.QueryRow(`SELECT COUNT(*) FROM glaud_workspace_purges WHERE workspace_id=$1`, workspace).Scan(&count)
	require.NoError(t, err)
	require.Equal(t, 1, count)
	m.Members[2].LegacyUID = m.Members[0].LegacyUID
	_, err = s.ImportMemberships(ctx, m, false)
	require.Error(t, err)
}

func TestGlaudPostgresUnlimitedMembersAndActionableLists(t *testing.T) {
	t.Setenv("GLAUD_ENABLED", "true")
	db := glaudTestDB(t)
	s := NewGlaudService(db, nil, nil)
	ctx := context.Background()
	s.sendApproval = func(context.Context, string) (string, error) { return "sent", nil }
	_, err := db.Exec(`UPDATE glaud_settings SET capacity=1 WHERE singleton;
        INSERT INTO users(id,email,username) SELECT n,'bulk'||n||'@example.test','Person '||n FROM generate_series(9,65) n`)
	require.NoError(t, err)
	for id := int64(2); id <= 65; id++ {
		_, err = s.Request(ctx, id, "interviews")
		require.NoError(t, err)
		revision := glaudTestRevision(t, s, id)
		_, err = s.Request(ctx, id, "idempotent retry")
		require.NoError(t, err)
		require.Equal(t, revision, glaudTestRevision(t, s, id))
		require.NoError(t, s.Approve(ctx, 1, id, revision))
	}
	a, err := s.Admin(ctx, 1, GlaudAdminQuery{View: "members", Page: 4, PageSize: 20})
	require.NoError(t, err)
	require.Equal(t, 64, a.Approved)
	require.Equal(t, 64, a.Total)
	require.Len(t, a.Entries, 4)
	a, err = s.Admin(ctx, 1, GlaudAdminQuery{View: "members", Search: "Person 65", Page: 1, PageSize: 20})
	require.NoError(t, err)
	require.Equal(t, 1, a.Total)
	require.Equal(t, int64(65), a.Entries[0].UserID)
	require.NoError(t, s.Revoke(ctx, 1, 65, glaudTestRevision(t, s, 65)))
	a, err = s.Admin(ctx, 1, GlaudAdminQuery{View: "members", Search: "Person 65"})
	require.NoError(t, err)
	require.Empty(t, a.Entries)
	state, err := s.Request(ctx, 65, "please review again")
	require.NoError(t, err)
	require.Equal(t, "pending", state.Access)
	a, err = s.Admin(ctx, 1, GlaudAdminQuery{View: "requests"})
	require.NoError(t, err)
	require.Equal(t, 1, a.Pending)
	require.Len(t, a.Entries, 1)
	old := a.Entries[0].Revision
	require.NoError(t, s.Reject(ctx, 1, 65, old))
	a, err = s.Admin(ctx, 1, GlaudAdminQuery{View: "requests"})
	require.NoError(t, err)
	require.Empty(t, a.Entries)
	state, err = s.Request(ctx, 65, "another application")
	require.NoError(t, err)
	require.Equal(t, "pending", state.Access)
	require.Error(t, s.Approve(ctx, 1, 65, old))
	_, err = s.Admin(ctx, 1, GlaudAdminQuery{View: "revoked"})
	require.Error(t, err)
	_, err = s.Admin(ctx, 2)
	require.Error(t, err)
	_, err = db.Exec(`INSERT INTO users(id,email) SELECT n,'applicant'||n||'@example.test' FROM generate_series(66,1066) n;
        INSERT INTO glaud_access_requests(user_id,reason,status) SELECT n,'application','pending' FROM generate_series(66,1065) n`)
	require.NoError(t, err)
	state, err = s.Request(ctx, 1066, "More than a thousand accounts may apply")
	require.NoError(t, err)
	require.Equal(t, "pending", state.Access)
}

// Use the existing historical policy/request schema without changing a migration
// checksum. Feature access now fails closed when there is no explicit grant.
func TestOpenClawPostgresFeatureApproval(t *testing.T) {
	db := glaudTestDB(t)
	s := NewOpenClawService(db, nil)
	ctx := context.Background()
	_, err := db.Exec(`CREATE TABLE openclaw_instances(id bigint PRIMARY KEY,user_id bigint);`)
	require.NoError(t, err)
	migration, err := os.ReadFile("../../migrations/251_openclaw_access_control.sql")
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	t.Setenv("OPENCLAW_GATEWAY_ENABLED", "1")
	t.Setenv("OPENCLAW_GATEWAY_USER_IDS", "2")
	_, err = db.Exec(`ALTER TABLE openclaw_instances ADD COLUMN tenant_slug text,ADD COLUMN status text,ADD COLUMN deletion_scheduled_at timestamptz;
        CREATE TABLE groups(id bigint PRIMARY KEY,status text,deleted_at timestamptz);
        CREATE TABLE api_keys(id bigint PRIMARY KEY,user_id bigint,group_id bigint,status text,deleted_at timestamptz,expires_at timestamptz);
        CREATE TABLE openclaw_api_keys(instance_id bigint,api_key_id bigint);
        INSERT INTO groups VALUES(1,'active',NULL);INSERT INTO api_keys VALUES(1,2,1,'active',NULL,NULL);
        INSERT INTO openclaw_instances(id,user_id,tenant_slug,status) VALUES(10,2,'u2-0123456789ab','running');
        INSERT INTO openclaw_api_keys VALUES(10,1);`)
	require.NoError(t, err)

	policy, err := s.GetAccessPolicy(ctx, 2)
	require.NoError(t, err)
	require.False(t, policy.SelfServiceEnabled)
	require.ErrorIs(t, s.RequireFeatureAccess(ctx, 2), ErrOpenClawApprovalRequired)
	lifecycle, err := s.GetLifecycle(ctx, 2)
	require.NoError(t, err)
	require.False(t, lifecycle.CanCreate)
	require.Nil(t, lifecycle.Instance)
	first, err := s.CreateAccessRequest(ctx, 2, "create", nil, "please review")
	require.NoError(t, err)
	_, err = s.ReviewAccessRequest(ctx, first.ID, 1, false, "")
	require.NoError(t, err)
	require.ErrorIs(t, s.RequireFeatureAccess(ctx, 2), ErrOpenClawApprovalRequired)
	second, err := s.CreateAccessRequest(ctx, 2, "create", nil, "reapplying")
	require.NoError(t, err)
	require.NotEqual(t, first.ID, second.ID)
	_, err = s.ReviewAccessRequest(ctx, second.ID, 1, true, "")
	require.NoError(t, err)
	require.NoError(t, s.RequireFeatureAccess(ctx, 2))
	owner, err := s.gatewayTenantOwner(ctx, "u2-0123456789ab")
	require.NoError(t, err)
	require.Equal(t, int64(2), owner)

	members, err := s.ListAccessMembers(ctx)
	require.NoError(t, err)
	require.Len(t, members, 1)
	_, err = s.SetAccessPolicy(ctx, 2, 1, false)
	require.NoError(t, err)
	require.ErrorIs(t, s.RequireFeatureAccess(ctx, 2), ErrOpenClawApprovalRequired)
	require.ErrorIs(t, s.authorizeLifecycleAction(ctx, 2, "create", nil), ErrOpenClawApprovalRequired)
	_, err = s.gatewayTenantOwner(ctx, "u2-0123456789ab")
	require.Error(t, err)
	members, err = s.ListAccessMembers(ctx)
	require.NoError(t, err)
	require.Empty(t, members)
	third, err := s.CreateAccessRequest(ctx, 2, "create", nil, "after removal")
	require.NoError(t, err)
	require.NotEqual(t, second.ID, third.ID)
	_, err = s.ReviewAccessRequest(ctx, second.ID, 1, true, "")
	require.ErrorIs(t, err, ErrOpenClawRequestNotFound)
}
