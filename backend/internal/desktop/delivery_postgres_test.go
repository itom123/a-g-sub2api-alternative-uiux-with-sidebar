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
	"github.com/Wei-Shaw/sub2api/internal/harness"
	"github.com/Wei-Shaw/sub2api/internal/pkg/desktopkeys"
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

type deliveryUsers struct {
	service.UserRepository
	allowed []int64
}

func (u deliveryUsers) GetByID(_ context.Context, id int64) (*service.User, error) {
	if id != 45 {
		return nil, service.ErrUserNotFound
	}
	return &service.User{ID: 45, AllowedGroups: u.allowed, Email: "fixture@example.invalid", Username: "SYNTHETIC PERSONAL ACCOUNT", PasswordHash: "SYNTHETIC_ONLY", Status: service.StatusActive, TokenVersion: 5, TokenVersionResolved: true, Balance: 9137.42}, nil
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

type issuanceInvalidations struct {
	service.APIKeyCache
	deletes   atomic.Int32
	publishes atomic.Int32
}

func (c *issuanceInvalidations) DeleteAuthCache(context.Context, string) error {
	c.deletes.Add(1)
	return nil
}

func (c *issuanceInvalidations) PublishAuthCacheInvalidation(context.Context, string) error {
	c.publishes.Add(1)
	return nil
}

type deliveryCountingKeys struct {
	*service.APIKeyService
	creates atomic.Int32
}

func (k *deliveryCountingKeys) CreateDesktopKey(ctx context.Context, id int64, in service.CreateAPIKeyRequest) (*service.APIKey, error) {
	k.creates.Add(1)
	return k.APIKeyService.CreateDesktopKey(ctx, id, in)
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
	_, err := db.Exec("TRUNCATE desktop_delivery_receipts,desktop_user_policies,api_keys RESTART IDENTITY CASCADE")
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
	for _, file := range []string{"908_fork_managed_harness.sql", "909_fork_desktop_delivery_receipts.sql",
		"910_fork_desktop_devices.sql", "911_fork_harness_device_pin_attempts.sql",
		"912_fork_harness_device_keys.sql", "914_fork_application_access.sql", "915_fork_harness_access_applications.sql"} {
		schema, err := os.ReadFile(filepath.Join("..", "..", "migrations", file))
		require.NoError(t, err)
		_, err = db.Exec(string(schema))
		require.NoError(t, err)
	}
	_, err = db.Exec("CREATE TABLE schema_migrations(filename TEXT PRIMARY KEY,checksum TEXT,applied_at TIMESTAMPTZ)")
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO schema_migrations VALUES ($1,$2,NOW()-INTERVAL '1 hour')", desktopkeys.Migration, desktopkeys.Checksum)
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
	t.Run("personal_receipts_and_signed_policy", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		devices := NewDevices(db)
		l.b.WithDevices(devices)
		ctx := t.Context()
		in := l.prepareInput(t, true)
		l.prepare(t, in)
		l.dropResponse(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		require.Equal(t, "active", l.state(t, in).Phase)
		active := l.ack(t, in)
		require.Equal(t, int32(1), l.keys.creates.Load())
		require.NotNil(t, active.Session)
		require.Empty(t, active.Session.DeviceID)
		wallet := active.Session.Wallets[0]
		_, err := l.b.bindWallet(ctx, wallet.AccessToken, wallet.GroupID)
		require.NoError(t, err)
		var issued int
		require.NoError(t, db.QueryRowContext(ctx, "SELECT COUNT(*) FROM desktop_issued_keys i JOIN api_keys k ON k.id=i.key_id WHERE k.deleted_at IS NULL").Scan(&issued))
		require.Equal(t, 2, issued)
		_, err = db.ExecContext(ctx, "UPDATE api_keys SET name='renamed synthetic fixture'")
		require.NoError(t, err)
		panel, err := devices.list(ctx, 45)
		require.NoError(t, err)
		require.Empty(t, panel.Keys)
		pending := l.prepareInput(t, false)
		l.prepare(t, pending)
		managed := true
		require.NoError(t, devices.update(ctx, 45, supervisorEdit{Managed: &managed, Revision: &panel.Revision, Keys: &[]int64{}}))
		_, err = l.b.deliveryPrepare(ctx, l.prepareInput(t, false))
		require.ErrorIs(t, err, errApproval)
		_, err = l.b.deliveryAck(ctx, deliveryControl(pending))
		require.ErrorIs(t, err, errChanged)
		require.False(t, l.state(t, in).RuntimeAvailable)
		_, err = l.b.bindWallet(ctx, wallet.AccessToken, wallet.GroupID)
		require.ErrorIs(t, err, errChanged)
		require.Equal(t, 401, l.model(t, active.Session.AccessToken))
		require.Zero(t, l.dispatched.Load())
		managed = false
		panel.Revision++
		require.NoError(t, devices.update(ctx, 45, supervisorEdit{Managed: &managed, Revision: &panel.Revision, Keys: &[]int64{}}))
		_, err = l.b.deliveryAck(ctx, deliveryControl(pending))
		require.ErrorIs(t, err, errChanged, "an undo cannot revive a pending receipt")
		require.Equal(t, 401, l.model(t, active.Session.AccessToken))
		l.cancel(t, pending)
		l.cancel(t, in)
		require.Zero(t, l.count(t))
		fresh := l.prepareInput(t, false)
		l.prepare(t, fresh)
		personal := l.ack(t, fresh)
		require.NotNil(t, personal.Session)
		require.Equal(t, 200, l.model(t, personal.Session.AccessToken))
		l.cancel(t, fresh)
		require.Zero(t, l.count(t))
	})
	t.Run("automatic_keys_require_atomic_registration", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		ctx := t.Context()
		group := int64(31)
		input := service.CreateAPIKeyRequest{Name: "AG Desktop · 00000001", GroupID: &group}
		cache := &issuanceInvalidations{}
		issuer := service.NewAPIKeyService(l.repo, deliveryUsers{}, l.groups, nil, nil, cache, l.cfg)
		_, err := db.Exec("ALTER TABLE desktop_issued_keys ADD CONSTRAINT fixture_fail CHECK (false) NOT VALID")
		require.NoError(t, err)
		_, err = issuer.CreateDesktopKey(ctx, 45, input)
		require.Error(t, err)
		require.Zero(t, l.count(t))
		_, err = db.Exec("ALTER TABLE desktop_issued_keys DROP CONSTRAINT fixture_fail")
		require.NoError(t, err)
		tx, err := client.Tx(ctx)
		require.NoError(t, err)
		txCtx := dbent.NewTxContext(ctx, tx)
		uncommitted, err := issuer.CreateDesktopKey(txCtx, 45, input)
		require.NoError(t, err)
		require.Zero(t, l.count(t), "an outer receipt transaction owns commit")
		require.NoError(t, issuer.Delete(txCtx, uncommitted.ID, 45), "owner lookup must see the uncommitted key")
		require.NoError(t, tx.Rollback())
		require.Zero(t, cache.deletes.Load())
		require.Zero(t, cache.publishes.Load())
		manual, err := l.keys.Create(ctx, 45, input)
		require.NoError(t, err)
		tx, err = client.Tx(ctx)
		require.NoError(t, err)
		auto, err := issuer.CreateDesktopKey(dbent.NewTxContext(ctx, tx), 45, input)
		require.NoError(t, err)
		require.Zero(t, cache.deletes.Load())
		require.Zero(t, cache.publishes.Load())
		require.NoError(t, tx.Commit())
		require.Equal(t, int32(1), cache.deletes.Load())
		require.Equal(t, int32(1), cache.publishes.Load())
		_, err = db.Exec("UPDATE api_keys SET name='renamed' WHERE id=$1", auto.ID)
		require.NoError(t, err)
		for _, value := range []string{"", "invalid", time.Now().Add(-2 * time.Hour).UTC().Format(time.RFC3339),
			time.Now().Add(time.Hour).UTC().Format(time.RFC3339)} {
			t.Setenv("DESKTOP_ISSUANCE_CUTOVER_AT", value)
			view, err := NewDevices(db).list(ctx, 45)
			require.NoError(t, err)
			require.Empty(t, view.Keys)
		}
		t.Setenv("DESKTOP_ISSUANCE_CUTOVER_AT", time.Now().Add(-30*time.Minute).UTC().Format(time.RFC3339))
		d := NewDevices(db)
		view, err := d.list(ctx, 45)
		require.NoError(t, err)
		require.Len(t, view.Keys, 1)
		require.Equal(t, manual.ID, view.Keys[0].ID)
		id := strings.Repeat("1", 32)
		require.NoError(t, d.enroll(ctx, 45, id))
		managed := true
		edit := supervisorEdit{Managed: &managed, Revision: &view.Revision, DeviceID: id, Keys: &[]int64{auto.ID}}
		require.ErrorIs(t, d.update(ctx, 45, edit), errAccess)
		_, err = db.Exec("UPDATE api_keys SET created_at=NOW()-INTERVAL '1 day' WHERE id=$1", manual.ID)
		require.NoError(t, err)
		edit.Keys = &[]int64{manual.ID}
		require.ErrorIs(t, d.update(ctx, 45, edit), errAccess)
		_, err = db.Exec("UPDATE api_keys SET created_at=NOW() WHERE id=$1", manual.ID)
		require.NoError(t, err)
		t.Setenv("DESKTOP_ISSUANCE_CUTOVER_AT", "")
		require.ErrorIs(t, NewDevices(db).update(ctx, 45, edit), errAccess)
		require.NoError(t, d.update(ctx, 45, edit))
		limit := 8.0
		_, err = l.keys.UpdateOwnerKey(ctx, manual.ID, 45, service.UpdateAPIKeyRequest{Quota: &limit}, nil, false)
		require.ErrorIs(t, err, service.ErrAPIKeyLimitsChanged)
	})
	t.Run("shared_limits_follow_the_reviewed_assignment", func(t *testing.T) {
		t.Setenv("DESKTOP_ISSUANCE_CUTOVER_AT", time.Now().Add(-30*time.Minute).UTC().Format(time.RFC3339))
		t.Setenv("HARNESS_MANAGED_GROUP_ID", "31")
		t.Setenv("HARNESS_MANAGED_PIN_PEPPER", strings.Repeat("synthetic-test-", 3))
		t.Setenv("HARNESS_MANAGED_OWNER_IDS", "45")
		l := newDeliveryLab(t, client, db)
		ctx := t.Context()
		_, err := db.Exec("UPDATE users SET applications_enabled=true WHERE id=45; UPDATE groups SET is_exclusive=true WHERE id=31")
		require.NoError(t, err)
		t.Cleanup(func() {
			_, _ = db.Exec("DELETE FROM user_allowed_groups WHERE user_id=45 AND group_id=31; UPDATE groups SET is_exclusive=false WHERE id=31")
		})
		require.NoError(t, client.UserAllowedGroup.Create().SetUserID(45).SetGroupID(31).Exec(ctx))
		exclusive := *l.groups.groups[31]
		exclusive.IsExclusive = true
		groups := &deliveryGroups{groups: map[int64]*service.Group{31: &exclusive}}
		keys := service.NewAPIKeyService(l.repo, deliveryUsers{allowed: []int64{31}}, groups, nil, nil, nil, l.cfg)
		owner := harness.New(db, l.redis, keys, client)
		group := int64(31)
		create := func(name string) int64 {
			k, err := l.keys.Create(ctx, 45, service.CreateAPIKeyRequest{Name: name, GroupID: &group, Quota: 20})
			require.NoError(t, err)
			return k.ID
		}
		first, second := create("fixture one"), create("fixture two")
		edit := harness.EmployeeEdit{Name: "Fixture employee", Status: "active", KeyID: first}
		id, err := owner.EditEmployee(ctx, 45, "", edit)
		require.NoError(t, err)
		amount, zero := 12.5, 0.0
		snapshot := func(quota, daily float64) *service.APIKeyLimitSnapshot {
			return &service.APIKeyLimitSnapshot{Quota: &quota, RateLimit5h: &zero, RateLimit1d: &daily, RateLimit7d: &zero}
		}
		limits := harness.LimitsEdit{KeyID: first, Version: 1, Quota: &amount, FiveHours: &zero, Day: &zero, Week: &zero, ExpectedLimits: snapshot(20, 0)}
		require.ErrorIs(t, owner.EditLimits(ctx, 46, id, limits), harness.Denied)
		// A second browser reassigns the employee while the first form is open.
		edit.KeyID, edit.Version = second, 1
		_, err = owner.EditEmployee(ctx, 45, id, edit)
		require.NoError(t, err)
		require.ErrorIs(t, owner.EditLimits(ctx, 45, id, limits), harness.Conflict)
		limits.Version++
		require.ErrorIs(t, owner.EditLimits(ctx, 45, id, limits), harness.Conflict)
		limits.KeyID = second
		original, daily := 20.0, 3.125
		editKey := service.UpdateAPIKeyRequest{Quota: &original, RateLimit5h: &zero, RateLimit1d: &daily, RateLimit7d: &zero}
		_, err = l.keys.UpdateOwnerKey(ctx, first, 45, service.UpdateAPIKeyRequest{Quota: &original}, nil, false)
		require.NoError(t, err, "an ordinary key can still be edited by an older client")
		_, err = l.keys.UpdateOwnerKey(ctx, second, 45, editKey, nil, false)
		require.ErrorIs(t, err, service.ErrAPIKeyLimitsChanged)
		_, err = l.keys.UpdateOwnerKey(ctx, second, 45, editKey, limits.ExpectedLimits, false)
		require.NoError(t, err)
		require.ErrorIs(t, owner.EditLimits(ctx, 45, id, limits), harness.Conflict, "Keys changed the daily cap without advancing the employee version")
		limits.ExpectedLimits = snapshot(20, daily)
		require.NoError(t, l.keys.UpdateQuotaUsed(ctx, second, 1.25))
		require.NoError(t, l.keys.UpdateQuotaUsed(ctx, second, 2.25))
		results := make(chan error, 2)
		for range 2 {
			go func() { results <- owner.EditLimits(ctx, 45, id, limits) }()
		}
		require.ElementsMatch(t, []error{nil, harness.Conflict}, []error{<-results, <-results})
		old, err := l.keys.GetByID(ctx, first)
		require.NoError(t, err)
		require.Equal(t, 20.0, old.Quota)
		updated, err := l.keys.GetByID(ctx, second)
		require.NoError(t, err)
		require.Equal(t, amount, updated.Quota)
		require.Equal(t, 3.5, updated.QuotaUsed)
		_, err = l.keys.UpdateOwnerKey(ctx, second, 45, editKey, limits.ExpectedLimits, false)
		require.ErrorIs(t, err, service.ErrAPIKeyLimitsChanged, "Harness changed the same key")
		limits.ExpectedLimits = snapshot(amount, 0)
		limits.Version++
		limits.Quota = &zero
		require.ErrorIs(t, owner.EditLimits(ctx, 45, id, limits), harness.Invalid)
		limits.Unlimited = true
		require.NoError(t, owner.EditLimits(ctx, 45, id, limits))
		// Deliberately reject the audit insert. The limit and revision must roll back.
		_, err = db.ExecContext(ctx, `ALTER TABLE harness_audit ADD CONSTRAINT fixture_reject_limits
 CHECK (action<>'employee.limits') NOT VALID`)
		require.NoError(t, err)
		limits.Version++
		limits.ExpectedLimits = snapshot(0, 0)
		limits.Unlimited, limits.Quota = false, &amount
		require.Error(t, owner.EditLimits(ctx, 45, id, limits))
		updated, err = l.keys.GetByID(ctx, second)
		require.NoError(t, err)
		require.Zero(t, updated.Quota)
		require.Equal(t, 3.5, updated.QuotaUsed)
		var revision int64
		require.NoError(t, db.QueryRowContext(ctx, "SELECT version FROM harness_employees WHERE id=$1", id).Scan(&revision))
		require.Equal(t, limits.Version, revision)
	})
}
