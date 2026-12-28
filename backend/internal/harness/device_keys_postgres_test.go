package harness

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// Use the production key service over the isolated test's small SQL schema.
// In particular, persist into the real employee transaction, never a mock map.
type ledgerUsers struct{ service.UserRepository }

func (ledgerUsers) GetByID(context.Context, int64) (*service.User, error) {
	return &service.User{ID: 1, Status: service.StatusActive, AllowedGroups: []int64{31}}, nil
}

type ledgerGroups struct{ service.GroupRepository }

func (ledgerGroups) GetByID(context.Context, int64) (*service.Group, error) {
	return &service.Group{ID: 31, Name: "Fixture", Status: service.StatusActive, IsExclusive: true,
		Platform: service.PlatformComposite, SubscriptionType: service.SubscriptionTypeStandard}, nil
}

func (g ledgerGroups) GetByIDLite(ctx context.Context, id int64) (*service.Group, error) {
	return g.GetByID(ctx, id)
}

type ledgerRepository struct {
	service.APIKeyRepository
	db *sql.DB
}

func (ledgerRepository) Create(ctx context.Context, k *service.APIKey) error {
	k.ID = 72
	_, err := dbent.TxFromContext(ctx).Client().ExecContext(ctx, `INSERT INTO api_keys
 (id,user_id,group_id,key,name,status,quota,rate_limit_5h,rate_limit_1d,rate_limit_7d,expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, k.ID, k.UserID, k.GroupID, k.Key, k.Name, k.Status,
		k.Quota, k.RateLimit5h, k.RateLimit1d, k.RateLimit7d, k.ExpiresAt)
	return err
}

func (r ledgerRepository) GetByID(ctx context.Context, id int64) (*service.APIKey, error) {
	k := &service.APIKey{ID: id}
	err := r.db.QueryRowContext(ctx, `SELECT user_id,group_id,key,status,quota,quota_used,rate_limit_7d,expires_at FROM api_keys WHERE id=$1`, id).
		Scan(&k.UserID, &k.GroupID, &k.Key, &k.Status, &k.Quota, &k.QuotaUsed, &k.RateLimit7d, &k.ExpiresAt)
	return k, err
}

func (ledgerRepository) Update(ctx context.Context, key *service.APIKey, fields service.APIKeyUpdateFields) error {
	if !fields.Quota || !fields.RateLimits || fields.QuotaUsed || fields.RateLimitUsage || fields.GroupID || fields.Status {
		return Denied
	}
	_, err := dbent.TxFromContext(ctx).Client().ExecContext(ctx, `UPDATE api_keys SET quota=$1, rate_limit_7d=$2 WHERE id=$3`,
		key.Quota, key.RateLimit7d, key.ID)
	return err
}

func (r ledgerRepository) GetByKeyForAuth(ctx context.Context, reference string) (*service.APIKey, error) {
	k, err := r.GetByID(ctx, 72)
	if err != nil || k.Key != reference {
		return nil, service.ErrAPIKeyNotFound
	}
	return k, nil
}

func (ledgerRepository) GetRateLimitData(context.Context, int64) (*service.APIKeyRateLimitData, error) {
	return &service.APIKeyRateLimitData{}, nil
}

func replacementFixture(t *testing.T, b *Broker, target *deviceRecord, key ed25519.PrivateKey, decision string) PairPoll {
	t.Helper()
	ctx := t.Context()
	invite, err := b.inviteDevice(ctx, target.OwnerID, target.EmployeeID, target.ID, target.Version)
	require.NoError(t, err)
	in := PairStart{Invitation: invite.Token, ClientProtocol: 1, DeviceKeyVersion: 2, OS: "windows", AppVersion: "fixture",
		PublicKey: base64.RawURLEncoding.EncodeToString(fixturePublic(t, key))}
	raw := jsonFixture(t, in)
	ticket, err := b.PairStart(ctx, signedFixture(t, b, key, "POST", BasePath+"/device/pair-start", raw), raw, in)
	require.NoError(t, err)
	r, err := b.Decide(ctx, target.OwnerID, ticket.ID, 2, decision)
	require.NoError(t, err)
	require.Equal(t, target.ID, r.ReplaceDeviceID)
	return PairPoll{ID: ticket.ID, Token: ticket.PollToken, Recover: true}
}

func redeemFixture(t *testing.T, b *Broker, key ed25519.PrivateKey, poll PairPoll) (*Enrollment, error) {
	t.Helper()
	body := jsonFixture(t, poll)
	return b.RedeemPair(t.Context(), signedFixture(t, b, key, "POST", BasePath+"/device/pair-redeem", body), body, poll)
}

func assertBinding(t *testing.T, b *Broker, key ed25519.PrivateKey, token, state string) {
	t.Helper()
	r := signedFixture(t, b, key, "GET", BasePath+"/device/binding", nil)
	reply, err := b.binding(t.Context(), r, token)
	require.NoError(t, err)
	require.Equal(t, state, reply["state"])
	require.Len(t, reply, 4)
}

func verifyDeviceKeyLifecycle(t *testing.T, b *Broker) {
	t.Helper()
	ctx := t.Context()
	db := b.db
	b.client = dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	svc := service.NewAPIKeyService(ledgerRepository{db: db}, ledgerUsers{}, ledgerGroups{}, nil, nil, nil, &config.Config{})
	b.keys = svc
	_, err := b.PairStart(ctx, nil, nil, PairStart{ClientProtocol: 1})
	require.ErrorIs(t, err, UpgradeRequired)
	zero, week := 0.0, 20.0
	edit := EmployeeEdit{Name: "Test member", Status: "active", KeyMode: "dedicated", GroupID: 31,
		Limits: &service.APIKeyLimitSnapshot{Quota: &zero, RateLimit5h: &zero, RateLimit1d: &zero, RateLimit7d: &week}}
	employee, err := b.EditEmployee(ctx, 1, "", edit)
	require.NoError(t, err)
	e, err := b.employee(ctx, db, employee, 1, false)
	require.NoError(t, err)
	require.True(t, e.DeviceKeysOnly && e.KeyLocked)
	require.Equal(t, int64(72), e.KeyID)
	ref := harnessidentity.LedgerKey(employee)
	_, err = svc.GetByKey(ctx, ref)
	require.ErrorIs(t, err, service.ErrAPIKeyNotFound)
	_, err = svc.Update(ctx, 72, 1, service.UpdateAPIKeyRequest{Quota: &week})
	require.ErrorIs(t, err, service.ErrInsufficientPerms)
	for _, statement := range []string{
		"UPDATE api_keys SET group_id=NULL WHERE user_id=1",
		"UPDATE api_keys SET status='active' WHERE id=72",
		"UPDATE harness_employees SET api_key_id=71 WHERE api_key_id=72",
		"UPDATE harness_employees SET group_id=41 WHERE api_key_id=72",
	} {
		_, err = db.Exec(statement)
		require.Error(t, err)
	}
	first, k1 := pairFixture(t, b, employee, "Desk")
	pin := PINEdit{PIN: "00123456"}
	raw := jsonFixture(t, pin)
	require.NoError(t, b.SetPIN(ctx, signedFixture(t, b, k1, "POST", BasePath+"/device/pin-set", raw), raw, first.DeviceToken, pin))
	s1, err := signinFixture(t, b, k1, first.DeviceToken, pin.PIN)
	require.NoError(t, err)
	second, k2 := pairFixture(t, b, employee, "Laptop")
	s2, err := signinFixture(t, b, k2, second.DeviceToken, pin.PIN)
	require.NoError(t, err)
	d, err := b.deviceByID(ctx, first.DeviceID)
	require.NoError(t, err)
	peer, err := b.deviceByID(ctx, second.DeviceID)
	require.NoError(t, err)
	require.NotEmpty(t, d.Generation)
	require.NotEqual(t, d.Generation, peer.Generation)
	require.Equal(t, "dedicated", d.KeyMode)
	// The billing context comes from the signed request. No bearer-only replay.
	router := gin.New()
	var attribution string
	router.GET("/v1/models", gin.HandlerFunc(b.Gateway(func(c *gin.Context) {
		key, lookup := svc.GetByKey(c.Request.Context(), bearer(c))
		require.NoError(t, lookup)
		require.True(t, key.IsActive())
		require.Equal(t, e.KeyID, key.ID)
		attribution = harnessidentity.SessionID(c.Request.Context())
		c.JSON(200, gin.H{"object": "list", "data": []string{}})
	})))
	request := signedFixture(t, b, k1, "GET", "/v1/models", nil)
	request.Header.Set("Authorization", "Bearer "+s1.AccessToken)
	router.ServeHTTP(httptest.NewRecorder(), request)
	require.Equal(t, "harness-v1/"+employee+"/"+d.ID+"/"+d.Generation, attribution)
	_, err = svc.GetByKey(ctx, ref)
	require.ErrorIs(t, err, service.ErrAPIKeyNotFound)
	_, err = db.Exec("UPDATE api_keys SET quota_used=6 WHERE id=72")
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO usage_logs(user_id,api_key_id,session_id,actual_cost) VALUES (1,72,$1,6)", attribution)
	require.NoError(t, err)
	e, err = b.employee(ctx, db, employee, 1, false)
	require.NoError(t, err)
	capUSD := 12.0
	changes := LimitsEdit{Version: e.Version, KeyID: e.KeyID, ExpectedLimits: edit.Limits,
		Quota: &capUSD, FiveHours: &zero, Day: &zero, Week: &week}
	require.NoError(t, b.EditLimits(ctx, 1, employee, changes))
	require.ErrorIs(t, b.EditLimits(ctx, 1, employee, changes), Conflict)
	denied := replacementFixture(t, b, d, k1, "deny")
	_, err = redeemFixture(t, b, k1, denied)
	require.ErrorIs(t, err, PairDenied)
	assertHistory(t, b, k1, s1.AccessToken, 200, "")
	require.NoError(t, accessFixture(t, b, k1, s1.AccessToken))
	rotate := replacementFixture(t, b, d, k1, "approve")
	_, err = db.Exec("ALTER TABLE harness_device_keys ADD CONSTRAINT fixture_reject CHECK (FALSE) NOT VALID")
	require.NoError(t, err)
	_, err = redeemFixture(t, b, k1, rotate)
	require.Error(t, err)
	_, err = db.Exec("ALTER TABLE harness_device_keys DROP CONSTRAINT fixture_reject")
	require.NoError(t, err)
	require.NoError(t, accessFixture(t, b, k1, s1.AccessToken))
	next := redeemConcurrently(t, b, k1, rotate)
	require.NotEqual(t, first.DeviceToken, next.DeviceToken)
	require.Equal(t, first.DeviceID, next.DeviceID)
	require.ErrorIs(t, accessFixture(t, b, k1, s1.AccessToken), SessionExpired)
	_, err = refreshFixture(t, b, k1, s1.RefreshToken)
	require.ErrorIs(t, err, SessionExpired)
	assertBinding(t, b, k1, first.DeviceToken, "retired")
	assertBinding(t, b, k1, next.DeviceToken, "active")
	_, err = db.Exec("UPDATE users SET applications_enabled=FALSE WHERE id=1")
	require.NoError(t, err)
	assertBinding(t, b, k1, next.DeviceToken, "access_unavailable")
	require.ErrorIs(t, b.lockOwner(ctx, db, 1), AccessUnavailable)
	_, err = db.Exec("UPDATE users SET applications_enabled=TRUE WHERE id=1")
	require.NoError(t, err)
	_, err = b.binding(ctx, signedFixture(t, b, k2, "GET", BasePath+"/device/binding", nil), first.DeviceToken)
	require.ErrorIs(t, err, Reauthorize)
	newSession, err := signinFixture(t, b, k1, next.DeviceToken, pin.PIN)
	require.NoError(t, err)
	require.ErrorIs(t, b.Retire(ctx, signedFixture(t, b, k1, "POST", BasePath+"/device/disconnect", []byte("{}")),
		[]byte("{}"), first.DeviceToken, true), Revoked)
	require.NoError(t, accessFixture(t, b, k1, newSession.AccessToken))
	_, err = db.Exec("UPDATE harness_device_keys SET retired_at=NULL WHERE id=$1", d.Generation)
	require.Error(t, err)
	_, err = db.Exec("UPDATE harness_sessions SET revoked=FALSE WHERE access_hash=$1", digest(s1.AccessToken))
	require.Error(t, err)
	current, err := b.deviceByID(ctx, d.ID)
	require.NoError(t, err)
	require.NotEqual(t, d.Generation, current.Generation)
	_, fresh, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	reinstall := replacementFixture(t, b, current, fresh, "approve")
	assertHistory(t, b, k1, newSession.AccessToken, 200, "")
	reinstalled := redeemConcurrently(t, b, fresh, reinstall)
	assertHistory(t, b, k1, newSession.AccessToken, 401, "")
	assertHistory(t, b, k2, s2.AccessToken, 200, "")
	assertHistory(t, b, fresh, reinstalled.DeviceToken, 401, "")
	require.Equal(t, employee, reinstalled.EmployeeID)
	require.NotEqual(t, current.ID, reinstalled.DeviceID)
	require.ErrorIs(t, accessFixture(t, b, k1, newSession.AccessToken), SessionExpired)
	assertBinding(t, b, k1, next.DeviceToken, "retired")
	_, err = redeemFixture(t, b, k1, rotate)
	require.ErrorIs(t, err, Revoked)
	require.NoError(t, accessFixture(t, b, k2, s2.AccessToken))
	snapshot, err := b.OwnerSnapshot(ctx, 1)
	require.NoError(t, err)
	require.Len(t, snapshot.Employees, 1)
	require.Equal(t, 6.0, snapshot.Employees[0].Usage30d)
	require.Zero(t, snapshot.Employees[0].Unattributed30d)
	require.NotNil(t, snapshot.Employees[0].Quota)
	require.Equal(t, 6.0, snapshot.Employees[0].Quota.Used)
	require.Equal(t, 6.0, *snapshot.Employees[0].Quota.Remaining)
	require.Len(t, snapshot.Employees[0].Devices, 3)
	require.NoError(t, b.EditDevice(ctx, 1, peer.ID, DeviceEdit{Version: peer.Version, Status: "paused"}))
	assertBinding(t, b, k2, second.DeviceToken, "paused")
	require.NoError(t, b.EditDevice(ctx, 1, peer.ID, DeviceEdit{Version: peer.Version + 1, Status: "revoked"}))
	require.ErrorIs(t, accessFixture(t, b, k2, s2.AccessToken), SessionExpired)
	assertBinding(t, b, k2, second.DeviceToken, "retired")
	_, err = redeemFixture(t, b, fresh, reinstall)
	require.NoError(t, err)
	s3, err := signinFixture(t, b, fresh, reinstalled.DeviceToken, pin.PIN)
	require.NoError(t, err)
	require.NoError(t, accessFixture(t, b, fresh, s3.AccessToken))
	want := legacyLocation(current.ID, employee, e.GroupID)
	assertHistory(t, b, fresh, s3.AccessToken, 200, want)
	assertHistory(t, b, k1, s3.AccessToken, 401, "")
	_, err = db.Exec("UPDATE users SET applications_enabled=FALSE WHERE id=1")
	require.NoError(t, err)
	assertHistory(t, b, fresh, s3.AccessToken, 503, "")
	_, err = db.Exec("UPDATE users SET applications_enabled=TRUE WHERE id=1")
	require.NoError(t, err)
	require.NotEmpty(t, want)
	_, err = db.Exec("UPDATE harness_sessions SET expires_at=NOW()-INTERVAL '1 minute' WHERE access_hash=$1", digest(s3.AccessToken))
	require.NoError(t, err)
	require.ErrorIs(t, accessFixture(t, b, fresh, s3.AccessToken), SessionExpired)
	assertBinding(t, b, fresh, reinstalled.DeviceToken, "active")
	assertHistory(t, b, fresh, s3.AccessToken, 401, "")
	b.now = func() time.Time { return time.Now().Add(32 * 24 * time.Hour) }
	_, err = signinFixture(t, b, fresh, reinstalled.DeviceToken, pin.PIN)
	require.NoError(t, err)
	var ordinary bool
	require.NoError(t, db.QueryRow("SELECT group_id=31 AND status='active' AND key='SYNTHETIC_KEY_ONLY' FROM api_keys WHERE id=71").Scan(&ordinary))
	require.True(t, ordinary)
}

func redeemConcurrently(t *testing.T, b *Broker, key ed25519.PrivateKey, poll PairPoll) *Enrollment {
	t.Helper()
	body := jsonFixture(t, poll)
	type result struct {
		out *Enrollment
		err error
	}
	results := make(chan result, 2)
	for range 2 {
		r := signedFixture(t, b, key, http.MethodPost, BasePath+"/device/pair-redeem", body)
		go func() {
			out, err := b.RedeemPair(t.Context(), r, body, poll)
			results <- result{out, err}
		}()
	}
	a, second := <-results, <-results
	require.NoError(t, a.err)
	require.NoError(t, second.err)
	require.Equal(t, a.out, second.out)
	lost, err := redeemFixture(t, b, key, poll)
	require.NoError(t, err)
	require.Equal(t, a.out, lost)
	var count int
	require.NoError(t, b.db.QueryRow("SELECT COUNT(*) FROM harness_device_keys WHERE request_id=$1", poll.ID).Scan(&count))
	require.Equal(t, 1, count)
	return lost
}
