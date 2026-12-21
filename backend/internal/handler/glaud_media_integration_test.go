package handler

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

func TestGlaudMediaClosedConfiguration(t *testing.T) {
	t.Setenv("GLAUD_WORKER_KEY", strings.Repeat("01", 32))
	for _, base := range []string{"", "https://worker.example", "http://example.org:1234", "http://127.0.0.1:55/other", "http://user@127.0.0.1:55"} {
		t.Setenv("GLAUD_WORKER_URL", base)
		require.Nil(t, NewGlaudMediaHandler(nil, nil).client)
	}
}

func TestGlaudMediaBoundedForward(t *testing.T) {
	job := "20261203T000000Z-123456"
	workspace := uuid.NewString()
	var hits int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		require.Equal(t, "/v1/"+workspace+"/jobs/"+job+"/export/txt", r.URL.Path)
		for _, name := range []string{"Authorization", "Cookie", "X-Glaud-Email-Proof", "X-Telegram-Init-Data"} {
			require.Empty(t, r.Header.Get(name))
		}
		require.Equal(t, fmt.Sprintf("%x", sha256.Sum256(nil)), r.Header.Get("X-Glaud-Digest"))
		require.NotEmpty(t, r.Header.Get("X-Glaud-Signature"))
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte("transcript"))
	}))
	defer server.Close()
	t.Setenv("GLAUD_WORKER_URL", server.URL)
	t.Setenv("GLAUD_WORKER_KEY", strings.Repeat("01", 32))
	h := NewGlaudMediaHandler(nil, nil)
	h.authority = mediaTestGrant{workspace: workspace}
	r := gin.New()
	g := r.Group("/api/v1/glaud", func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7}) })
	h.Register(g)
	req := httptest.NewRequest("GET", "/api/v1/glaud/jobs/"+job+"/export/txt", nil)
	req.Header.Set("Authorization", "test-credential")
	req.Header.Set("Cookie", "test-cookie")
	req.Header.Set("X-Glaud-Email-Proof", "test-proof")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, 200, rec.Code)
	require.Equal(t, "transcript", rec.Body.String())
	req = httptest.NewRequest("PUT", "/api/v1/glaud/uploads/"+strings.Repeat("a", 32), strings.NewReader("x"))
	req.ContentLength = glaudChunkLimit + 1
	req.Header.Set("X-Upload-Offset", "0")
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, 413, rec.Code)
	require.Equal(t, 1, hits)
}

type mediaTestGrant struct{ workspace string }

func (m mediaTestGrant) Workspace(context.Context, int64) (string, error) { return m.workspace, nil }
func (m mediaTestGrant) State(context.Context, int64) (service.GlaudState, error) {
	return service.GlaudState{}, nil
}
func (m mediaTestGrant) TrimExpiredRequests(context.Context) error { return nil }

// Requires a disposable PostgreSQL database plus the separate test worker. No
// production database or existing workspace is opened. The schema is removed at exit.
func TestGlaudMediaPostgresAdapter(t *testing.T) {
	dsn, base, key := os.Getenv("GLAUD_TEST_DATABASE_URL"), os.Getenv("GLAUD_TEST_WORKER_URL"), os.Getenv("GLAUD_TEST_WORKER_KEY")
	if dsn == "" || base == "" || key == "" {
		t.Skip("set the three GLAUD_TEST inputs for the disposable adapter integration")
	}
	require.True(t, strings.HasPrefix(base, "http://127.0.0.1:"))
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	db, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	suffix := make([]byte, 8)
	_, err = rand.Read(suffix)
	require.NoError(t, err)
	schema := "glaud_media_test_" + hex.EncodeToString(suffix)
	_, err = db.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)
	defer func() { _, _ = db.Exec("DROP SCHEMA " + schema + " CASCADE") }()
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	fixture, err := sql.Open("postgres", u.String())
	require.NoError(t, err)
	defer func() { _ = fixture.Close() }()
	_, err = fixture.Exec("CREATE TABLE users (id BIGINT PRIMARY KEY,status TEXT,deleted_at TIMESTAMPTZ); INSERT INTO users VALUES (1,'active',NULL),(2,'active',NULL)")
	require.NoError(t, err)
	for _, f := range []string{"901_fork_glaud_access.sql", "902_fork_glaud_media.sql"} {
		migration, e := os.ReadFile(filepath.Join("..", "..", "migrations", f))
		require.NoError(t, e)
		_, e = fixture.Exec(string(migration))
		require.NoError(t, e)
	}
	work1, work2 := uuid.NewString(), uuid.NewString()
	_, err = fixture.Exec("INSERT INTO glaud_workspaces(user_id,workspace_id,approved) VALUES(1,$1,true),(2,$2,false)", work1, work2)
	require.NoError(t, err)
	t.Setenv("GLAUD_ENABLED", "true")
	t.Setenv("GLAUD_WORKER_URL", base)
	t.Setenv("GLAUD_WORKER_KEY", key)
	h := NewGlaudMediaHandler(service.NewGlaudService(fixture, nil, nil), fixture)
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	user := int64(1)
	r := gin.New()
	g := r.Group("/api/v1/glaud", func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: user}) })
	h.Register(g)
	entry := func(method, route string, body []byte, headers map[string]string, want int) map[string]any {
		req := httptest.NewRequest(method, "/api/v1/glaud/"+route, bytes.NewReader(body))
		for k, v := range headers {
			req.Header.Set(k, v)
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		require.Equal(t, want, rec.Code, rec.Body.String())
		out := map[string]any{}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
		return out
	}
	audio := bytes.Repeat([]byte("synthetic media for signed receipt test"), 128)
	init := []byte(fmt.Sprintf(`{"name":"demo.wav","size":%d,"mime":"audio/wav"}`, len(audio)))
	hdr := map[string]string{"Idempotency-Key": uuid.NewString()}
	id, ok := entry("POST", "uploads", init, hdr, 201)["upload_id"].(string)
	require.True(t, ok)
	up := "uploads/" + id
	require.Equal(t, id, entry("POST", "uploads", init, hdr, 201)["upload_id"])
	var amount int64
	require.NoError(t, fixture.QueryRow("SELECT reserved_bytes FROM glaud_media_usage WHERE workspace_id=$1", work1).Scan(&amount))
	require.EqualValues(t, len(audio), amount)
	entry("PUT", up, audio, map[string]string{"X-Upload-Offset": "0"}, 200)
	user = 2
	entry("GET", up, nil, nil, 403)
	_, err = fixture.Exec("UPDATE glaud_workspaces SET approved=true WHERE user_id=2")
	require.NoError(t, err)
	entry("GET", up, nil, nil, 410)
	user = 1
	job, ok := entry("POST", up+"/complete", []byte("{}"), nil, 202)["job_id"].(string)
	require.True(t, ok)
	var jobReceipt string
	require.NoError(t, fixture.QueryRow("SELECT job_id FROM glaud_media_jobs WHERE workspace_id=$1", work1).Scan(&jobReceipt))
	require.Equal(t, job, jobReceipt)
	user = 2
	entry("GET", "jobs/"+job, nil, nil, 404)
	// The short-lived test adapter's dedicated engine need not be running. A
	// queued job leaves its purge pending for retry. Empty workspaces confirm.
	_, err = fixture.Exec("UPDATE users SET deleted_at=NOW() WHERE id=2")
	require.NoError(t, err)
	require.NoError(t, h.maintain(ctx))
	var confirmed bool
	require.NoError(t, fixture.QueryRow("SELECT confirmed_at IS NOT NULL FROM glaud_workspace_purges WHERE workspace_id=$1", work2).Scan(&confirmed))
	require.True(t, confirmed)
	_, err = fixture.Exec("UPDATE users SET deleted_at=NOW() WHERE id=1")
	require.NoError(t, err)
	require.Error(t, h.maintain(ctx))
	require.NoError(t, fixture.QueryRow("SELECT confirmed_at IS NOT NULL FROM glaud_workspace_purges WHERE workspace_id=$1", work1).Scan(&confirmed))
	require.False(t, confirmed)
}

func TestGlaudMediaHealth(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/v1/service/health", r.URL.Path)
		require.NotEmpty(t, r.Header.Get("X-Glaud-Signature"))
		_, _ = w.Write([]byte(`{"engine_running":true,"limits":{"chunk_bytes":4194304},"usage":{"recordings":1}}`))
	}))
	t.Setenv("GLAUD_WORKER_KEY", strings.Repeat("12", 32))
	t.Setenv("GLAUD_WORKER_URL", s.URL)
	h := NewGlaudMediaHandler(nil, db)
	role := "user"
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set(string(middleware.ContextKeyUserRole), role) })
	r.GET("/health", h.Health)
	call := func(want int) map[string]any {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest("GET", "/health", nil))
		require.Equal(t, want, rec.Code)
		var envelope struct{ Data map[string]any }
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &envelope))
		return envelope.Data
	}
	call(403)
	role = "admin"
	for _, reachable := range []bool{true, false} {
		if !reachable {
			s.Close()
		}
		mock.ExpectQuery("SELECT").WillReturnRows(sqlmock.NewRows([]string{"latest", "pending"}).AddRow(time.Now(), 2))
		data := call(200)
		require.Equal(t, reachable, data["worker_reachable"])
		require.Equal(t, 2.0, data["pending_purges"])
		if reachable {
			require.NotNil(t, data["limits"])
			require.Equal(t, true, data["engine_running"])
		} else {
			require.Nil(t, data["limits"])
			require.Nil(t, data["engine_running"])
		}
	}
	require.NoError(t, mock.ExpectationsWereMet())
}
