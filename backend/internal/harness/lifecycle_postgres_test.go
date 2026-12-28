package harness

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/desktopkeys"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
)

// The optional local integration target starts its own disposable PostgreSQL.
// It never reads an application DSN or connects to an existing database.
func localHarnessDatabase(t *testing.T, beforeDeviceKeys ...func(*sql.DB)) *sql.DB {
	t.Helper()
	bin := os.Getenv("HARNESS_TEST_PG_BIN")
	if bin == "" {
		t.Skip("set HARNESS_TEST_PG_BIN for isolated PostgreSQL lifecycle tests")
	}
	require.True(t, filepath.IsAbs(bin), "the opt-in test requires an absolute local PostgreSQL binary directory")
	suffix := ""
	if strings.EqualFold(filepath.Ext(os.Args[0]), ".exe") {
		suffix = ".exe"
	}
	temp := t.TempDir()
	data := filepath.Join(temp, "db")
	init := exec.Command(filepath.Join(bin, "initdb"+suffix), "-D", data, "--no-sync", "--locale=C", "-E", "UTF8", "-U", "postgres", "-A", "trust") // #nosec G702 -- Opt-in operator-selected local test binary, absolute path and fixed argv; no shell or application input.
	if output, err := init.CombinedOutput(); err != nil {
		t.Fatalf("isolated initdb failed: %v: %s", err, output)
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	endpoint, ok := listener.Addr().(*net.TCPAddr)
	require.True(t, ok)
	port := endpoint.Port
	require.NoError(t, listener.Close())
	log, err := os.Create(filepath.Join(temp, "postgres.log"))
	require.NoError(t, err)
	server := exec.Command(filepath.Join(bin, "postgres"+suffix), "-D", data, "-h", "127.0.0.1", "-p", strconv.Itoa(port), "-c", "shared_buffers=16MB", "-c", "fsync=off", "-c", "max_connections=20") // #nosec G702 -- Opt-in operator-selected local test binary, absolute path and fixed argv; no shell or application input.
	server.Stdout, server.Stderr = log, log
	require.NoError(t, server.Start())
	t.Cleanup(func() {
		stop := exec.Command(filepath.Join(bin, "pg_ctl"+suffix), "stop", "-D", data, "-m", "immediate", "-w", "-t", "10") // #nosec G702 -- Stops only the isolated test cluster using the same operator-selected local binary directory.
		if err := stop.Run(); err != nil {
			_ = server.Process.Kill()
		}
		_ = server.Wait()
		_ = log.Close()
	})
	db, err := sql.Open("postgres", fmt.Sprintf("host=127.0.0.1 port=%d user=postgres dbname=postgres sslmode=disable connect_timeout=2", port))
	require.NoError(t, err)
	db.SetMaxOpenConns(10)
	t.Cleanup(func() { _ = db.Close() })
	deadline := time.Now().Add(10 * time.Second)
	for {
		err = db.Ping()
		if err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("isolated database did not become ready")
		}
		time.Sleep(50 * time.Millisecond)
	}
	_, err = db.Exec(`CREATE TABLE users(id BIGINT PRIMARY KEY,status TEXT DEFAULT 'active',deleted_at TIMESTAMPTZ);
 CREATE TABLE groups(id BIGINT PRIMARY KEY,name TEXT,status TEXT,platform TEXT,deleted_at TIMESTAMPTZ,is_exclusive BOOLEAN DEFAULT true,subscription_type TEXT DEFAULT 'standard');
 CREATE TABLE user_allowed_groups(user_id BIGINT,group_id BIGINT,PRIMARY KEY(user_id,group_id));
 INSERT INTO user_allowed_groups VALUES(1,31);
 CREATE TABLE schema_migrations(filename TEXT PRIMARY KEY,checksum TEXT,applied_at TIMESTAMPTZ);
 CREATE TABLE api_keys(id BIGINT PRIMARY KEY,user_id BIGINT,group_id BIGINT,name TEXT,key TEXT DEFAULT 'SYNTHETIC_KEY_ONLY',rate_limit_5h NUMERIC DEFAULT 0,rate_limit_1d NUMERIC DEFAULT 0,rate_limit_7d NUMERIC DEFAULT 0,updated_at TIMESTAMPTZ DEFAULT NOW(),created_at TIMESTAMPTZ DEFAULT NOW(),quota NUMERIC DEFAULT 0,quota_used NUMERIC DEFAULT 0,status TEXT,deleted_at TIMESTAMPTZ,expires_at TIMESTAMPTZ);
 CREATE TABLE usage_logs(id BIGSERIAL PRIMARY KEY,user_id BIGINT,api_key_id BIGINT,session_id TEXT,actual_cost NUMERIC,created_at TIMESTAMPTZ DEFAULT NOW());
 INSERT INTO users(id) VALUES(1),(2);
 INSERT INTO groups(id,name,status,platform,deleted_at) VALUES(31,'fixture composite','active','composite',NULL);
 INSERT INTO api_keys(id,user_id,group_id,name,status,created_at) VALUES(71,1,31,'fixture key','active',NOW()-INTERVAL '31 days');`)
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO schema_migrations VALUES ($1,$2,NOW()-INTERVAL '1 hour')", desktopkeys.Migration, desktopkeys.Checksum)
	require.NoError(t, err)
	migration, err := os.ReadFile(filepath.Join("..", "..", "migrations", "908_fork_managed_harness.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	applicationAccess, err := os.ReadFile(filepath.Join("..", "..", "migrations", "914_fork_application_access.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(applicationAccess))
	require.NoError(t, err)
	applications, err := os.ReadFile(filepath.Join("..", "..", "migrations", "915_fork_harness_access_applications.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(applications))
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO harness_access_applications(user_id,status) VALUES(1,'approved')")
	require.NoError(t, err)
	// The migration is restart-safe.
	_, err = db.Exec(string(migration))
	require.NoError(t, err)
	devices, err := os.ReadFile(filepath.Join("..", "..", "migrations", "910_fork_desktop_devices.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(devices))
	require.NoError(t, err)
	attempts, err := os.ReadFile(filepath.Join("..", "..", "migrations", "911_fork_harness_device_pin_attempts.sql"))
	require.NoError(t, err)
	_, err = db.Exec(string(attempts))
	require.NoError(t, err)
	for _, seed := range beforeDeviceKeys {
		seed(db)
	}
	deviceKeys, err := os.ReadFile(filepath.Join("..", "..", "migrations", "912_fork_harness_device_keys.sql"))
	require.NoError(t, err)
	for range 2 {
		_, err = db.Exec(string(deviceKeys))
		require.NoError(t, err)
	}
	return db
}

func jsonFixture(t *testing.T, in any) []byte {
	t.Helper()
	raw, err := json.Marshal(in)
	require.NoError(t, err)
	return raw
}

func pairFixture(t *testing.T, b *Broker, employee, alias string) (*Enrollment, ed25519.PrivateKey) {
	t.Helper()
	invite, err := b.Invite(t.Context(), 1, employee)
	require.NoError(t, err)
	_, key, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	in := PairStart{Invitation: invite.Token, PublicKey: base64.RawURLEncoding.EncodeToString(fixturePublic(t, key)), ClientProtocol: 1, DeviceKeyVersion: 2, Alias: alias, Hostname: "fixture-pc", OS: "windows", AppVersion: "fixture-v1"}
	raw := jsonFixture(t, in)
	request := signedFixture(t, b, key, "POST", BasePath+"/device/pair-start", raw)
	ticket, err := b.PairStart(t.Context(), request, raw, in)
	require.NoError(t, err)
	inbox, err := b.Inbox(t.Context(), 1)
	require.NoError(t, err)
	var version int64
	for _, r := range inbox {
		if r.ID == ticket.ID {
			version = r.Version
		}
	}
	require.Positive(t, version)
	// Two independent browser decisions must converge, with one audit transition.
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, e := b.Decide(t.Context(), 1, ticket.ID, version, "approve")
			if e == nil && r.State != "approved" {
				e = fmt.Errorf("unexpected approval state")
			}
			results <- e
		}()
	}
	wg.Wait()
	close(results)
	for e := range results {
		require.NoError(t, e)
	}
	again, err := b.Decide(t.Context(), 1, ticket.ID, version, "deny")
	require.NoError(t, err)
	require.Equal(t, "approved", again.State)
	var transitions int
	require.NoError(t, b.db.QueryRow("SELECT COUNT(*) FROM harness_audit WHERE action='request.approved' AND employee_id=$1 AND created_at>NOW()-INTERVAL '1 minute'", employee).Scan(&transitions))
	require.Positive(t, transitions)
	poll := PairPoll{ID: ticket.ID, Token: ticket.PollToken}
	raw = jsonFixture(t, poll)
	request = signedFixture(t, b, key, "POST", BasePath+"/device/pair-redeem", raw)
	enrolled, err := b.RedeemPair(t.Context(), request, raw, poll)
	require.NoError(t, err)
	request = signedFixture(t, b, key, "POST", BasePath+"/device/pair-redeem", raw)
	_, err = b.RedeemPair(t.Context(), request, raw, poll)
	require.ErrorIs(t, err, Used)
	return enrolled, key
}

func signinFixture(t *testing.T, b *Broker, key ed25519.PrivateKey, token, pin string) (*Session, error) {
	t.Helper()
	raw := jsonFixture(t, map[string]string{"pin": pin})
	request := signedFixture(t, b, key, "POST", BasePath+"/device/pin-signin", raw)
	return b.SignIn(t.Context(), request, raw, token, pin)
}
func accessFixture(t *testing.T, b *Broker, key ed25519.PrivateKey, token string) error {
	t.Helper()
	request := signedFixture(t, b, key, "GET", BasePath+"/device/quota", nil)
	_, _, _, err := b.access(t.Context(), request, nil, token)
	return err
}
func refreshFixture(t *testing.T, b *Broker, key ed25519.PrivateKey, token string) (*Session, error) {
	t.Helper()
	raw := jsonFixture(t, map[string]string{"refresh_token": token})
	request := signedFixture(t, b, key, "POST", BasePath+"/device/refresh", raw)
	return b.Refresh(t.Context(), request, raw, token)
}

func requireAssignmentRejection(t *testing.T, b *Broker, edit EmployeeEdit, groupName string) {
	t.Helper()
	submit := func(uid int64) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, BasePath+"/owner/employees", bytes.NewReader(jsonFixture(t, edit)))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Request.Header.Set("X-Harness-Owner", strconv.FormatInt(uid, 10))
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: uid})
		c.Set("auth_method", service.AuditAuthMethodJWT)
		c.Params = gin.Params{{Key: "operation", Value: "employees"}}
		b.OwnerHTTP(c)
		return rec
	}
	blocked := submit(1)
	require.Equal(t, http.StatusConflict, blocked.Code)
	require.Contains(t, blocked.Body.String(), string(AssignmentBlocked))
	require.NotContains(t, blocked.Body.String(), groupName)
	denied := submit(2)
	require.Equal(t, http.StatusForbidden, denied.Code)
	require.Contains(t, denied.Body.String(), string(Denied))
	after, err := b.OwnerSnapshot(t.Context(), 1)
	require.NoError(t, err)
	require.Empty(t, after.Employees)
}

func TestHarnessLifecycleIsolatedPostgres(t *testing.T) {
	var legacyKey ed25519.PrivateKey
	var legacyToken string
	db := localHarnessDatabase(t, func(db *sql.DB) { legacyKey, legacyToken = seedLegacyHistory(t, db) })
	verifyLegacyHistory(t, db, legacyKey, legacyToken)
	b, _ := proofFixture(t)
	b.db = db
	group := &service.Group{ID: 31, Name: "fixture composite", Platform: service.PlatformComposite, Status: service.StatusActive, IsExclusive: true, SubscriptionType: service.SubscriptionTypeStandard, AllowImageGeneration: true}
	keys := &fixtureKeys{group: group, key: &service.APIKey{ID: 71, UserID: 1, GroupID: &group.ID, Group: group, Key: "SYNTHETIC_KEY_ONLY", Status: service.StatusActive, Quota: 20, QuotaUsed: 3.5, User: &service.User{Balance: 9137.42, Email: "PRIVATE_OWNER_SUBSCRIPTION_7281"}}}
	b.keys = keys
	edit := EmployeeEdit{Name: "Fixture employee", Team: "Fixture team", KeyID: 71, Status: "active"}
	_, err := db.Exec("INSERT INTO desktop_issued_keys(key_id) VALUES(71)")
	require.NoError(t, err)
	snapshot, err := b.OwnerSnapshot(t.Context(), 1)
	require.NoError(t, err)
	require.Empty(t, snapshot.Keys, "a renamed personal grant cannot back an employee")
	require.Equal(t, AssignmentGroup{ID: group.ID, Name: group.Name, Images: true}, snapshot.AssignmentGroup)
	requireAssignmentRejection(t, b, edit, group.Name)
	_, err = b.EditEmployee(t.Context(), 1, "", edit)
	require.ErrorIs(t, err, Denied)
	_, err = db.Exec("DELETE FROM desktop_issued_keys WHERE key_id=71")
	require.NoError(t, err)
	for _, stamp := range []string{"-1 day", "-1 hour", "-58 minutes", "-20 minutes", "-1 minute"} {
		_, err = db.Exec("UPDATE api_keys SET created_at=NOW()+$1::interval WHERE id=71", stamp)
		require.NoError(t, err)
		snapshot, err = b.OwnerSnapshot(t.Context(), 1)
		require.NoError(t, err)
		require.Empty(t, snapshot.Keys)
		_, err = b.EditEmployee(t.Context(), 1, "", edit)
		require.ErrorIs(t, err, Denied)
	}
	t.Run("strict_age_and_verified_cutover_boundaries", func(t *testing.T) {
		tx, err := db.Begin()
		require.NoError(t, err)
		defer func() { _ = tx.Rollback() }()
		var cutoff time.Time
		require.NoError(t, tx.QueryRow("SELECT NOW()-INTERVAL '30 minutes'").Scan(&cutoff))
		for _, tc := range []struct {
			stamp string
			at    *time.Time
			allow bool
		}{
			{"720 hours 5 minutes", nil, false},
			{"720 hours 5 minutes 1 second", nil, true},
			{"25 minutes", &cutoff, false},
			{"24 minutes 59 seconds", &cutoff, true},
			{"24 minutes 59 seconds", nil, false},
		} {
			_, err = tx.Exec("UPDATE api_keys SET created_at=NOW()-$1::interval WHERE id=71", tc.stamp)
			require.NoError(t, err)
			var allow bool
			require.NoError(t, tx.QueryRow("SELECT EXISTS (SELECT 1 FROM api_keys k WHERE k.id=71 AND"+desktopkeys.Assignable+")", tc.at).Scan(&allow))
			require.Equal(t, tc.allow, allow, tc.stamp)
		}
	})
	verified := time.Now().UTC().Add(-30 * time.Minute)
	b.cutover = &verified
	snapshot, err = b.OwnerSnapshot(t.Context(), 1)
	require.NoError(t, err)
	require.Len(t, snapshot.Keys, 1)
	b.cutover = nil // A stale editor cannot use the withdrawn cutoff.
	_, err = b.EditEmployee(t.Context(), 1, "", edit)
	require.ErrorIs(t, err, Denied)
	_, err = db.Exec("UPDATE api_keys SET created_at=NOW()-INTERVAL '31 days',name='AG Desktop · 00000001' WHERE id=71")
	require.NoError(t, err)
	snapshot, err = b.OwnerSnapshot(t.Context(), 1)
	require.NoError(t, err)
	require.Len(t, snapshot.Keys, 1, "an ordinary old key does not become issued by name")
	_, err = db.Exec("UPDATE schema_migrations SET checksum='wrong'")
	require.NoError(t, err)
	_, err = b.EditEmployee(t.Context(), 1, "", edit)
	require.ErrorIs(t, err, Denied)
	_, err = db.Exec("UPDATE schema_migrations SET checksum=$1", desktopkeys.Checksum)
	require.NoError(t, err)
	_, err = b.EditEmployee(t.Context(), 2, "", edit)
	require.ErrorIs(t, err, Denied)
	employee, err := b.EditEmployee(t.Context(), 1, "", edit)
	require.NoError(t, err)
	_, err = b.EditEmployee(t.Context(), 1, "", edit)
	require.ErrorIs(t, err, Conflict, "one live employee per key")
	first, k1 := pairFixture(t, b, employee, "Desktop")
	require.False(t, first.PINSet)
	_, err = signinFixture(t, b, k1, first.DeviceToken, "00123456")
	require.ErrorIs(t, err, PINRequired)
	in := PINEdit{PIN: "00123456"}
	raw := jsonFixture(t, in)
	err = b.SetPIN(t.Context(), signedFixture(t, b, k1, "POST", BasePath+"/device/pin-set", raw), raw, first.DeviceToken, in)
	require.NoError(t, err)
	s1, err := signinFixture(t, b, k1, first.DeviceToken, "00123456")
	require.NoError(t, err)
	second, k2 := pairFixture(t, b, employee, "Laptop")
	require.True(t, second.PINSet)
	s2, err := signinFixture(t, b, k2, second.DeviceToken, "00123456")
	require.NoError(t, err)
	require.NoError(t, accessFixture(t, b, k1, s1.AccessToken))
	require.NoError(t, accessFixture(t, b, k2, s2.AccessToken))
	// Device-only responses cannot expose owner/source data, including errors.
	engine := gin.New()
	engine.GET(BasePath+"/device/:operation", func(c *gin.Context) { b.DeviceHTTP(c, nil) })
	rec := httptest.NewRecorder()
	request := signedFixture(t, b, k1, "GET", BasePath+"/device/quota", nil)
	request.Header.Set("Authorization", "Bearer "+s1.AccessToken)
	engine.ServeHTTP(rec, request)
	require.Equal(t, 200, rec.Code)
	var quota Quota
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &quota))
	require.Equal(t, 16.5, *quota.Remaining)
	for _, private := range []string{"9137.42", "PRIVATE_OWNER", "balance", "subscription", "SYNTHETIC_KEY_ONLY"} {
		require.NotContains(t, rec.Body.String(), private)
	}
	gateway := gin.New()
	gateway.GET("/v1/models", gin.HandlerFunc(b.Gateway(func(c *gin.Context) { c.Next() })), func(c *gin.Context) {
		c.Header("X-Owner-Balance", "9137.42")
		c.JSON(402, gin.H{"message": "PRIVATE_OWNER_FUNDING_ERROR_5043.22"})
	})
	rec = httptest.NewRecorder()
	request = signedFixture(t, b, k1, "GET", "/v1/models", nil)
	request.Header.Set("Authorization", "Bearer "+s1.AccessToken)
	gateway.ServeHTTP(rec, request)
	require.Equal(t, 503, rec.Code)
	require.NotContains(t, rec.Body.String(), "PRIVATE_OWNER")
	require.Empty(t, rec.Header().Get("X-Owner-Balance"))
	// Owner reporting reconciles device and non-Harness calls, without trusting headers.
	_, err = db.Exec("INSERT INTO usage_logs(user_id,api_key_id,session_id,actual_cost) VALUES(1,71,$1,1.25),(1,71,$2,1.50),(1,71,NULL,0.75)",
		"harness-v1/"+employee+"/"+first.DeviceID, "harness-v1/"+employee+"/"+second.DeviceID)
	require.NoError(t, err)
	snapshot, err = b.OwnerSnapshot(t.Context(), 1)
	require.NoError(t, err)
	require.Len(t, snapshot.Employees, 1)
	require.Equal(t, 3.5, snapshot.Employees[0].Usage30d)
	require.Len(t, snapshot.Employees[0].Devices, 2)
	require.ElementsMatch(t, []float64{1.25, 1.50}, []float64{snapshot.Employees[0].Devices[0].Usage30d, snapshot.Employees[0].Devices[1].Usage30d})
	require.NotNil(t, snapshot.Employees[0].Quota)
	require.True(t, snapshot.Employees[0].Quota.Shared)
	require.Equal(t, 3.5, snapshot.Employees[0].Quota.Used)
	require.Equal(t, 0.75, snapshot.Employees[0].Unattributed30d)
	other, err := b.OwnerSnapshot(t.Context(), 2)
	require.ErrorIs(t, err, Denied)
	require.Nil(t, other)
	// Membership and approval are independent. Both must be current.
	_, err = db.Exec("INSERT INTO user_allowed_groups(user_id,group_id) VALUES(2,31)")
	require.NoError(t, err)
	otherOwner := *b
	otherOwner.keys = &fixtureKeys{key: &service.APIKey{UserID: 2}, group: group}
	application, err := otherOwner.RequestApplication(t.Context(), 2, "Fixture owner")
	require.NoError(t, err)
	require.False(t, otherOwner.OwnerEligible(t.Context(), 2))
	require.ErrorIs(t, otherOwner.lockOwner(t.Context(), db, 2), AccessUnavailable)
	_, err = otherOwner.ReviewApplication(t.Context(), 2, 1, "approve", application.Revision)
	require.NoError(t, err)
	require.NoError(t, otherOwner.lockOwner(t.Context(), db, 2))
	other, err = otherOwner.OwnerSnapshot(t.Context(), 2)
	require.NoError(t, err)
	require.Empty(t, other.Employees)
	require.Empty(t, other.Keys)
	require.Empty(t, other.Requests)
	t.Run("owner_loss_denies_sessions_and_preserves_proof_only_retirement", func(t *testing.T) {
		// Simulate a membership change after the service preflight.
		_, err := db.Exec("DELETE FROM user_allowed_groups WHERE user_id=1 AND group_id=31")
		require.NoError(t, err)
		denied, err := signinFixture(t, b, k1, first.DeviceToken, in.PIN)
		require.ErrorIs(t, err, AccessUnavailable)
		require.Nil(t, denied)
		denied, err = refreshFixture(t, b, k2, s2.RefreshToken)
		require.ErrorIs(t, err, AccessUnavailable)
		require.Nil(t, denied)
		_, err = db.Exec("INSERT INTO user_allowed_groups VALUES(1,31)")
		require.NoError(t, err)
		group.IsExclusive = false
		require.ErrorIs(t, accessFixture(t, b, k1, s1.AccessToken), AccessUnavailable)
		_, err = b.Inbox(t.Context(), 1)
		require.ErrorIs(t, err, Denied)
		group.IsExclusive = true
		disabled := *b
		disabled.groupID = 0
		require.False(t, disabled.Enabled())
		require.ErrorIs(t, accessFixture(t, &disabled, k1, s1.AccessToken), AccessUnavailable)
		third, k3 := pairFixture(t, b, employee, "Retirement")
		s3, err := signinFixture(t, b, k3, third.DeviceToken, in.PIN)
		require.NoError(t, err)
		router := gin.New()
		router.POST(BasePath+"/device/:operation", func(c *gin.Context) { disabled.DeviceHTTP(c, nil) })
		for _, op := range []string{"lock", "signout", "disconnect"} {
			body := []byte("{}")
			r := signedFixture(t, &disabled, k3, "POST", BasePath+"/device/"+op, body)
			r.Header.Set("Authorization", "Bearer "+third.DeviceToken)
			r.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, r)
			require.Equal(t, http.StatusOK, rec.Code)
		}
		require.ErrorIs(t, accessFixture(t, b, k3, s3.AccessToken), SessionExpired)
		_, err = signinFixture(t, b, k3, third.DeviceToken, in.PIN)
		require.ErrorIs(t, err, Revoked)
		require.NoError(t, accessFixture(t, b, k1, s1.AccessToken))
	})
	// Refresh rotation detects even an older-than-immediate predecessor.
	r1, err := refreshFixture(t, b, k1, s1.RefreshToken)
	require.NoError(t, err)
	r2, err := refreshFixture(t, b, k1, r1.RefreshToken)
	require.NoError(t, err)
	_, err = refreshFixture(t, b, k1, s1.RefreshToken)
	require.ErrorIs(t, err, SessionExpired)
	require.ErrorIs(t, accessFixture(t, b, k1, r2.AccessToken), SessionExpired)
	s1, err = signinFixture(t, b, k1, first.DeviceToken, "00123456")
	require.NoError(t, err)
	// A sibling's successful sign-in resets the employee streak only.
	_, err = signinFixture(t, b, k1, first.DeviceToken, "99999999")
	require.ErrorIs(t, err, PINInvalid)
	s2, err = signinFixture(t, b, k2, second.DeviceToken, "00123456")
	require.NoError(t, err)
	var deviceFailures int
	require.NoError(t, db.QueryRow("SELECT pin_failed FROM harness_devices WHERE id=$1", first.DeviceID).Scan(&deviceFailures))
	require.Equal(t, 1, deviceFailures)
	// Ten failures are shared across computers. Successful pairing does not reset them.
	for i := 0; i < 10; i++ {
		key, token := k1, first.DeviceToken
		if i%2 == 1 {
			key, token = k2, second.DeviceToken
		}
		_, err = signinFixture(t, b, key, token, "99999999")
		if i < 9 {
			require.ErrorIs(t, err, PINInvalid)
		} else {
			require.ErrorIs(t, err, PINLocked)
		}
	}
	_, err = signinFixture(t, b, k1, first.DeviceToken, "00123456")
	require.ErrorIs(t, err, PINLocked)
	require.ErrorIs(t, accessFixture(t, b, k2, s2.AccessToken), SessionExpired)
	raw = []byte("{}")
	reset, err := b.ResetRequest(t.Context(), signedFixture(t, b, k1, "POST", BasePath+"/device/pin-reset", raw), raw, first.DeviceToken)
	require.NoError(t, err)
	_, err = b.ResetRequest(t.Context(), signedFixture(t, b, k2, "POST", BasePath+"/device/pin-reset", raw), raw, second.DeviceToken)
	require.ErrorIs(t, err, Conflict)
	inbox, err := b.Inbox(t.Context(), 1)
	require.NoError(t, err)
	var version int64
	for _, r := range inbox {
		if r.ID == reset.ID {
			version = r.Version
		}
	}
	_, err = b.Decide(t.Context(), 2, reset.ID, version, "approve")
	require.Error(t, err)
	decision, err := b.Decide(t.Context(), 1, reset.ID, version, "approve")
	require.NoError(t, err)
	require.Equal(t, "approved", decision.State)
	in = PINEdit{PIN: "00876543", RequestID: reset.ID, PollToken: reset.PollToken}
	raw = jsonFixture(t, in)
	err = b.SetPIN(t.Context(), signedFixture(t, b, k1, "POST", BasePath+"/device/pin-set", raw), raw, first.DeviceToken, in)
	require.NoError(t, err)
	require.ErrorIs(t, accessFixture(t, b, k1, s1.AccessToken), SessionExpired)
	require.NoError(t, db.QueryRow("SELECT SUM(pin_failed) FROM harness_devices WHERE employee_id=$1", employee).Scan(&deviceFailures))
	require.Zero(t, deviceFailures)
	s1, err = signinFixture(t, b, k1, first.DeviceToken, "00876543")
	require.NoError(t, err)
	s2, err = signinFixture(t, b, k2, second.DeviceToken, "00876543")
	require.NoError(t, err)
	require.NoError(t, accessFixture(t, b, k2, s2.AccessToken))
	// A successful sign-in clears this installation's own streak.
	_, err = db.Exec("UPDATE harness_devices SET pin_failed=9 WHERE id=$1", second.DeviceID)
	require.NoError(t, err)
	s2, err = signinFixture(t, b, k2, second.DeviceToken, "00876543")
	require.NoError(t, err)
	require.NoError(t, accessFixture(t, b, k2, s2.AccessToken))
	require.NoError(t, db.QueryRow("SELECT pin_failed FROM harness_devices WHERE id=$1", second.DeviceID).Scan(&deviceFailures))
	require.Zero(t, deviceFailures)
	// Revoke one computer only. Restoring it without fresh pairing is forbidden.
	// An already-approved but unconsumed request is not a fresh approval after
	// revocation and must not be able to reactivate this same installation.
	target, err := b.deviceByID(t.Context(), second.DeviceID)
	require.NoError(t, err)
	oldInvite, err := b.inviteDevice(t.Context(), 1, employee, target.ID, target.Version)
	require.NoError(t, err)
	oldStart := PairStart{Invitation: oldInvite.Token, PublicKey: base64.RawURLEncoding.EncodeToString(fixturePublic(t, k2)), ClientProtocol: 1, DeviceKeyVersion: 2, Alias: "Laptop", OS: "windows", AppVersion: "fixture-v1"}
	raw = jsonFixture(t, oldStart)
	oldTicket, err := b.PairStart(t.Context(), signedFixture(t, b, k2, "POST", BasePath+"/device/pair-start", raw), raw, oldStart)
	require.NoError(t, err)
	inbox, err = b.Inbox(t.Context(), 1)
	require.NoError(t, err)
	for _, r := range inbox {
		if r.ID == oldTicket.ID {
			version = r.Version
		}
	}
	_, err = b.Decide(t.Context(), 1, oldTicket.ID, version, "approve")
	require.NoError(t, err)
	t.Run("approved_pairing_cannot_release_after_owner_loss", func(t *testing.T) {
		poll := PairPoll{ID: oldTicket.ID, Token: oldTicket.PollToken}
		body := jsonFixture(t, poll)
		_, err := db.Exec("UPDATE harness_access_applications SET status='revoked' WHERE user_id=1")
		require.NoError(t, err)
		status, err := b.PairStatus(t.Context(), signedFixture(t, b, k2, "POST", BasePath+"/device/pair-status", body), body, poll)
		require.ErrorIs(t, err, AccessUnavailable)
		require.Nil(t, status)
		require.ErrorIs(t, b.lockOwner(t.Context(), db, 1), AccessUnavailable)
		_, err = db.Exec("UPDATE harness_access_applications SET status='approved' WHERE user_id=1")
		require.NoError(t, err)
		_, err = db.Exec("DELETE FROM user_allowed_groups WHERE user_id=1 AND group_id=31")
		require.NoError(t, err)
		enrollment, err := b.RedeemPair(t.Context(), signedFixture(t, b, k2, "POST", BasePath+"/device/pair-redeem", body), body, poll)
		require.ErrorIs(t, err, AccessUnavailable)
		require.Nil(t, enrollment)
		_, err = db.Exec("INSERT INTO user_allowed_groups VALUES(1,31)")
		require.NoError(t, err)
	})
	d2, err := b.deviceByID(t.Context(), second.DeviceID)
	require.NoError(t, err)
	require.NoError(t, b.EditDevice(t.Context(), 1, d2.ID, DeviceEdit{Alias: d2.Alias, Status: "revoked", Version: d2.Version}))
	oldPoll := PairPoll{ID: oldTicket.ID, Token: oldTicket.PollToken}
	raw = jsonFixture(t, oldPoll)
	_, err = b.RedeemPair(t.Context(), signedFixture(t, b, k2, "POST", BasePath+"/device/pair-redeem", raw), raw, oldPoll)
	require.ErrorIs(t, err, Used)
	_, err = signinFixture(t, b, k2, second.DeviceToken, "00876543")
	require.ErrorIs(t, err, Revoked)
	require.NoError(t, accessFixture(t, b, k1, s1.AccessToken))
	require.ErrorIs(t, b.EditDevice(t.Context(), 1, d2.ID, DeviceEdit{Alias: d2.Alias, Status: "active", Version: d2.Version + 1}), Reauthorize)
	// Employee pause revokes sessions; resuming registration requires new PIN sign-in.
	e, err := b.employee(t.Context(), db, employee, 1, false)
	require.NoError(t, err)
	edit.Version = e.Version
	edit.Status = "paused"
	_, err = b.EditEmployee(t.Context(), 1, employee, edit)
	require.NoError(t, err)
	require.ErrorIs(t, accessFixture(t, b, k1, s1.AccessToken), SessionExpired)
	edit.Version++
	edit.Status = "active"
	_, err = b.EditEmployee(t.Context(), 1, employee, edit)
	require.NoError(t, err)
	require.ErrorIs(t, accessFixture(t, b, k1, s1.AccessToken), SessionExpired)
	s1, err = signinFixture(t, b, k1, first.DeviceToken, "00876543")
	require.NoError(t, err)
	// Replacing the secret of the SAME key ID still forces pairing. A rollback
	// of that secret cannot revive the old installation security epoch.
	keys.key.Key = "SYNTHETIC_ROTATED_KEY_ONLY"
	require.ErrorIs(t, accessFixture(t, b, k1, s1.AccessToken), Reauthorize)
	keys.key.Key = "SYNTHETIC_KEY_ONLY"
	_, err = signinFixture(t, b, k1, first.DeviceToken, "00876543")
	require.ErrorIs(t, err, Reauthorize)
	// Sign-out/disconnect may always reduce authority, even after key rotation.
	raw = []byte("{}")
	require.NoError(t, b.Retire(t.Context(), signedFixture(t, b, k1, "POST", BasePath+"/device/disconnect", raw), raw, first.DeviceToken, true))
	// Owner retirement must work even after the assigned key stops working.
	keys.key.Status = "disabled"
	e, err = b.employee(t.Context(), db, employee, 1, false)
	require.NoError(t, err)
	require.NoError(t, b.ChangeEmployeeStatus(t.Context(), 1, employee, EmployeeStatusEdit{Status: "paused", Version: e.Version}))
	require.ErrorIs(t, b.ChangeEmployeeStatus(t.Context(), 1, employee, EmployeeStatusEdit{Status: "active", Version: e.Version + 1}), Reauthorize)
	require.NoError(t, b.ChangeEmployeeStatus(t.Context(), 1, employee, EmployeeStatusEdit{Status: "deleted", Version: e.Version + 1}))
	var live int
	require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM harness_devices WHERE employee_id=$1 AND status<>'revoked'", employee).Scan(&live))
	require.Zero(t, live)
	verifyDeviceKeyLifecycle(t, b)
}
