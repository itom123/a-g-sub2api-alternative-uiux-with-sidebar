package desktop

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	_ "github.com/Wei-Shaw/sub2api/ent/runtime"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func deliveryTestDatabase(t *testing.T) (*sql.DB, string) {
	t.Helper()
	bin := os.Getenv("DELIVERY_TEST_PG_BIN")
	if bin == "" {
		t.Skip("DELIVERY_TEST_PG_BIN opts in to a fresh isolated PostgreSQL")
	}
	require.True(t, filepath.IsAbs(bin))
	suffix := ""
	if strings.EqualFold(filepath.Ext(os.Args[0]), ".exe") {
		suffix = ".exe"
	}
	temp := t.TempDir()
	data := filepath.Join(temp, "db")
	init := exec.Command(filepath.Join(bin, "initdb"+suffix), "-D", data, "--no-sync", "--locale=C", "-E", "UTF8", "-U", "postgres", "-A", "trust") // #nosec G702 -- Opt-in absolute local test binary and fixed argv, not application input or a shell.
	output, err := init.CombinedOutput()
	require.NoError(t, err, string(output))
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	address, ok := listener.Addr().(*net.TCPAddr)
	require.True(t, ok)
	port := address.Port
	require.NoError(t, listener.Close())
	log, err := os.Create(filepath.Join(temp, "postgres.log"))
	require.NoError(t, err)
	server := exec.Command(filepath.Join(bin, "postgres"+suffix), "-D", data, "-h", "127.0.0.1", "-p", strconv.Itoa(port), "-c", "shared_buffers=16MB", "-c", "fsync=off", "-c", "max_connections=30") // #nosec G702 -- Starts only the isolated loopback fixture using the operator-selected local test executable, no shell.
	server.Stdout, server.Stderr = log, log
	require.NoError(t, server.Start())
	t.Cleanup(func() {
		stop := exec.Command(filepath.Join(bin, "pg_ctl"+suffix), "stop", "-D", data, "-m", "immediate", "-w", "-t", "10") // #nosec G702 -- Stops only this fixture cluster with the same absolute local test binary, no shell.
		if stop.Run() != nil {
			_ = server.Process.Kill()
		}
		_ = server.Wait()
		_ = log.Close()
	})
	dsn := fmt.Sprintf("host=127.0.0.1 port=%d user=postgres dbname=postgres sslmode=disable connect_timeout=2", port)
	db, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	db.SetMaxOpenConns(12)
	t.Cleanup(func() { _ = db.Close() })
	deadline := time.Now().Add(10 * time.Second)
	for db.Ping() != nil {
		if time.Now().After(deadline) {
			t.Fatal("isolated PostgreSQL startup timed out")
		}
		time.Sleep(30 * time.Millisecond)
	}
	return db, dsn
}

type deliveryUsers struct{ service.UserRepository }

func (deliveryUsers) GetByID(_ context.Context, id int64) (*service.User, error) {
	if id != 45 {
		return nil, service.ErrUserNotFound
	}
	return &service.User{ID: 45, Email: "fixture@example.invalid", Username: "SYNTHETIC PERSONAL ACCOUNT", PasswordHash: "SYNTHETIC_ONLY", Status: service.StatusActive, TokenVersion: 5, TokenVersionResolved: true, Balance: 9137.42}, nil
}

type deliveryGroups struct {
	service.GroupRepository
	groups map[int64]*service.Group
}

func (g *deliveryGroups) GetByID(_ context.Context, id int64) (*service.Group, error) {
	v := g.groups[id]
	if v == nil {
		return nil, service.ErrGroupNotFound
	}
	copy := *v
	return &copy, nil
}
func (g *deliveryGroups) GetByIDLite(ctx context.Context, id int64) (*service.Group, error) {
	return g.GetByID(ctx, id)
}

type deliveryCountingKeys struct {
	*service.APIKeyService
	creates atomic.Int32
}

func (k *deliveryCountingKeys) Create(ctx context.Context, id int64, in service.CreateAPIKeyRequest) (*service.APIKey, error) {
	k.creates.Add(1)
	return k.APIKeyService.Create(ctx, id, in)
}

type deliveryLab struct {
	b          *Broker
	store      *DeliveryStore
	client     *dbent.Client
	sql        *sql.DB
	cache      *miniredis.Miniredis
	redis      *redis.Client
	keys       *deliveryCountingKeys
	repo       service.APIKeyRepository
	groups     *deliveryGroups
	cfg        *config.Config
	server     *httptest.Server
	http       *http.Client
	dispatched atomic.Int32
}

func newDeliveryLab(t *testing.T, client *dbent.Client, db *sql.DB) *deliveryLab {
	t.Helper()
	_, err := db.Exec("TRUNCATE desktop_delivery_receipts,api_keys RESTART IDENTITY CASCADE")
	require.NoError(t, err)
	cache := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: cache.Addr(), MaxRetries: -1})
	t.Cleanup(func() { _ = rdb.Close() })
	return connectDeliveryLab(t, client, db, rdb, cache)
}
func connectDeliveryLab(t *testing.T, client *dbent.Client, db *sql.DB, rdb *redis.Client, cache *miniredis.Miniredis) *deliveryLab {
	t.Helper()
	groups := &deliveryGroups{groups: map[int64]*service.Group{
		31: {ID: 31, Name: "Fixture composite", Platform: service.PlatformComposite, SubscriptionType: "standard", Status: service.StatusActive, AllowImageGeneration: true},
		7:  {ID: 7, Name: "Fixture OpenAI", Platform: service.PlatformOpenAI, SubscriptionType: "standard", Status: service.StatusActive, AllowImageGeneration: true},
	}}
	cfg := &config.Config{}
	cfg.APIKeyCreate.MaxActivePerUser = 20
	repo := repository.NewAPIKeyRepository(client, db)
	keys := &deliveryCountingKeys{APIKeyService: service.NewAPIKeyService(repo, deliveryUsers{}, groups, nil, nil, nil, cfg)}
	store := NewDeliveryStore(client)
	store.enabled = true
	b := New(rdb, keys).WithDeliveryStore(store)
	transport := &http.Transport{Proxy: nil}
	t.Cleanup(transport.CloseIdleConnections)
	lab := &deliveryLab{b: b, store: store, client: client, sql: db, cache: cache, redis: rdb, keys: keys, repo: repo, groups: groups, cfg: cfg, http: &http.Client{Transport: transport, Timeout: 12 * time.Second}}
	lab.openServer(t)
	return lab
}
func (l *deliveryLab) openServer(t *testing.T) {
	engine := gin.New()
	engine.POST("/api/v1/desktop/delivery/v1/:operation", l.b.DeliveryHTTP)
	engine.POST("/api/v1/desktop/token", l.b.Token)
	engine.POST("/api/v1/desktop/revoke", l.b.Revoke)
	auth := func(c *gin.Context) {
		raw := strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
		key, _, err := l.keys.ValidateKey(c.Request.Context(), raw)
		if err == nil {
			err = l.keys.CheckAPIKeyQuotaAndExpiry(key)
		}
		if err != nil {
			c.AbortWithStatus(403)
			return
		}
		c.Next()
	}
	dispatch := func(c *gin.Context) {
		l.dispatched.Add(1)
		c.JSON(200, gin.H{"choices": []any{gin.H{"index": 0, "message": gin.H{"role": "assistant", "content": "synthetic"}}}})
	}
	engine.POST("/v1/chat/completions", gin.HandlerFunc(l.b.Gateway(auth)), dispatch)
	engine.POST("/v1/images/generations", gin.HandlerFunc(l.b.Gateway(auth)), dispatch)
	engine.GET("/v1/models", gin.HandlerFunc(l.b.Gateway(auth)), dispatch)
	l.server = httptest.NewServer(engine)
	t.Cleanup(l.server.Close)
}
func (l *deliveryLab) post(t *testing.T, path string, value any) (int, []byte) {
	t.Helper()
	raw, err := json.Marshal(value)
	require.NoError(t, err)
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, l.server.URL+path, bytes.NewReader(raw))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	resp, err := l.http.Do(req)
	require.NoError(t, err)
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	require.NoError(t, err)
	require.NotContains(t, string(body), "9137.42")
	return resp.StatusCode, body
}
func (l *deliveryLab) prepareInput(t *testing.T, images bool) deliveryInput {
	t.Helper()
	verifier := nonce()
	imageIDs := []int64{}
	if images {
		imageIDs = []int64{31}
	}
	code, err := l.b.authorizeWithImages(t.Context(), 45, 31, digest(verifier), callback, []int64{7}, imageIDs)
	require.NoError(t, err)
	var id [16]byte
	_, err = rand.Read(id[:])
	require.NoError(t, err)
	return deliveryInput{ID: hex.EncodeToString(id[:]), Secret: nonce(), Code: code, Verifier: verifier, Redirect: callback}
}
func deliveryControl(in deliveryInput) deliveryInput {
	return deliveryInput{ID: in.ID, Secret: in.Secret}
}
func (l *deliveryLab) prepare(t *testing.T, in deliveryInput) *deliveryView {
	t.Helper()
	status, body := l.post(t, "/api/v1/desktop/delivery/v1/prepare", in)
	require.Equal(t, 200, status, string(body))
	var view deliveryView
	require.NoError(t, json.Unmarshal(body, &view))
	return &view
}
func (l *deliveryLab) ack(t *testing.T, in deliveryInput) *deliveryView {
	t.Helper()
	status, body := l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
	require.Equal(t, 200, status, string(body))
	var view deliveryView
	require.NoError(t, json.Unmarshal(body, &view))
	return &view
}
func (l *deliveryLab) count(t *testing.T) int {
	t.Helper()
	n, err := l.repo.CountByUserID(t.Context(), 45)
	require.NoError(t, err)
	return int(n)
}
func (l *deliveryLab) model(t *testing.T, token string) int {
	t.Helper()
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, l.server.URL+"/v1/chat/completions", strings.NewReader(`{"model":"synthetic-chat","messages":[{"role":"user","content":"synthetic"}]}`))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := l.http.Do(req)
	require.NoError(t, err)
	defer func() { _ = resp.Body.Close() }()
	_, _ = io.Copy(io.Discard, resp.Body)
	return resp.StatusCode
}
func TestDeliveryV1IsolatedPostgres(t *testing.T) {
	db, dsn := deliveryTestDatabase(t)
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	require.NoError(t, client.Schema.Create(t.Context()))
	createdUser, err := client.User.Create().SetEmail("fixture@example.invalid").SetPasswordHash("SYNTHETIC_ONLY").SetUsername("SYNTHETIC PERSONAL ACCOUNT").SetBalance(9137.42).Save(t.Context())
	require.NoError(t, err)
	_, err = db.Exec("UPDATE users SET id=45 WHERE id=$1", createdUser.ID)
	require.NoError(t, err)
	for id, platform := range map[int64]string{31: service.PlatformComposite, 7: service.PlatformOpenAI} {
		createdGroup, createErr := client.Group.Create().SetName("Fixture " + platform).SetPlatform(platform).SetAllowImageGeneration(true).Save(t.Context())
		err = createErr
		require.NoError(t, err)
		_, err = db.Exec("UPDATE groups SET id=$1 WHERE id=$2", id, createdGroup.ID)
		require.NoError(t, err)
	}
	schema, err := os.ReadFile(filepath.Join("..", "..", "migrations", "909_fork_desktop_delivery_receipts.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(schema))
	require.NoError(t, err)
	t.Run("happy_path_no_key_before_ack", func(t *testing.T) {
		lab := newDeliveryLab(t, client, db)
		in := lab.prepareInput(t, true)
		view := lab.prepare(t, in)
		require.Equal(t, "pending", view.Phase)
		require.Zero(t, lab.count(t))
		require.Zero(t, lab.keys.creates.Load())
		access := deliveryProof(in.Secret, view.GrantID, "access", accessPrefix, 31)
		refresh := deliveryProof(in.Secret, view.GrantID, "refresh", refreshPrefix, 31)
		require.Equal(t, 401, lab.model(t, access))
		require.Zero(t, lab.dispatched.Load())
		active := lab.ack(t, in)
		require.Equal(t, "active", active.Phase)
		require.NotNil(t, active.Session)
		require.Equal(t, access, active.Session.AccessToken)
		require.Equal(t, refresh, active.Session.RefreshToken)
		require.Equal(t, 1, lab.count(t))
		require.Equal(t, int32(1), lab.keys.creates.Load())
		require.Equal(t, 200, lab.model(t, access))
		require.Equal(t, int32(1), lab.dispatched.Load())
		again := lab.ack(t, in)
		require.Equal(t, active.Session.KeyID, again.Session.KeyID)
		require.Equal(t, 1, lab.count(t))
		require.Equal(t, int32(1), lab.keys.creates.Load())
		require.Equal(t, int32(1), lab.dispatched.Load())
		status, _ := lab.post(t, "/api/v1/desktop/delivery/v1/cancel", deliveryControl(in))
		require.Equal(t, 200, status)
		require.Zero(t, lab.count(t))
		require.Equal(t, 401, lab.model(t, access))
	})
	runDeliveryAcceptance(t, client, db)
	runDeliveryMoreAcceptance(t, client, db)
	runDeliveryHardCrashAcceptance(t, client, db, dsn)
}
