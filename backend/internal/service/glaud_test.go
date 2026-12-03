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
	_, err = db.Exec(`CREATE TABLE users(id bigint PRIMARY KEY,email text NOT NULL,status text DEFAULT 'active',role text DEFAULT 'user',deleted_at timestamptz);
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
	overview, err := s.Admin(context.Background(), 1)
	require.NoError(t, err)
	for _, entry := range overview.Entries {
		if entry.UserID == id {
			return entry.Revision
		}
	}
	t.Fatalf("missing entry for synthetic user %d", id)
	return ""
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
	require.ErrorIs(t, s.Approve(ctx, 1, 2, glaudTestRevision(t, s, 2)), errGlaudCapacity)
	require.Error(t, s.Capacity(ctx, 2, 4))
	require.NoError(t, s.Capacity(ctx, 1, 4))
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for _, id := range []int64{2, 3} {
		wg.Add(1)
		go func() { defer wg.Done(); results <- s.Approve(ctx, 1, id, glaudTestRevision(t, s, id)) }()
	}
	wg.Wait()
	close(results)
	accepted, denied := 0, 0
	for err := range results {
		if err == nil {
			accepted++
		} else {
			require.ErrorIs(t, err, errGlaudCapacity)
			denied++
		}
	}
	require.Equal(t, 1, accepted)
	require.Equal(t, 1, denied)
	a, err := s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, 1, a.Approved)
	require.Equal(t, 3, a.Reserved)
	var member, waiting int64
	for _, e := range a.Entries {
		if e.Access == "pending" {
			waiting = e.UserID
		} else {
			member = e.UserID
			require.Equal(t, "failed", e.Delivery)
		}
	}
	require.NotZero(t, member)
	require.NotZero(t, waiting)
	require.Equal(t, int32(1), sends.Load())
	require.NoError(t, s.Approve(ctx, 1, member, glaudTestRevision(t, s, member)))
	require.Equal(t, int32(1), sends.Load())
	s.sendApproval = func(context.Context, string) (string, error) { sends.Add(1); return "sent", nil }
	require.NoError(t, s.RetryEmail(ctx, 1, member, glaudTestRevision(t, s, member)))
	require.ErrorIs(t, s.RetryEmail(ctx, 1, member, glaudTestRevision(t, s, member)), errGlaudMailState)
	require.Equal(t, int32(2), sends.Load())
	require.NoError(t, s.Reject(ctx, 1, waiting, glaudTestRevision(t, s, waiting)))
	require.NoError(t, s.Reject(ctx, 1, waiting, glaudTestRevision(t, s, waiting)))
	require.Equal(t, int32(2), sends.Load())
	state, err := s.Request(ctx, waiting, "another try")
	require.NoError(t, err)
	require.Equal(t, "rejected", state.Access)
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
	require.Equal(t, 3, overview.Capacity)
	require.Equal(t, 3, overview.Reserved)
	actual, err := s.ImportMemberships(ctx, m, true)
	require.NoError(t, err)
	require.True(t, actual.Applied)
	overview, err = s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, 10, overview.Capacity)
	require.Equal(t, 1, overview.Reserved)
	_, err = s.Workspace(ctx, 2)
	require.ErrorIs(t, err, errGlaudAccess)
	m.Members[0].UserID = 3
	m.Members[0].OwnerVerified = true
	_, err = s.ImportMemberships(ctx, m, true)
	require.NoError(t, err)
	workspace, err := s.Workspace(ctx, 3)
	require.NoError(t, err)
	require.NoError(t, s.Revoke(ctx, 1, 3, glaudTestRevision(t, s, 3)))
	require.NoError(t, s.Capacity(ctx, 1, 8))
	_, err = s.ImportMemberships(ctx, m, true)
	require.NoError(t, err)
	_, err = s.Workspace(ctx, 3)
	require.ErrorIs(t, err, errGlaudAccess)
	overview, err = s.Admin(ctx, 1)
	require.NoError(t, err)
	require.Equal(t, 8, overview.Capacity)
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
