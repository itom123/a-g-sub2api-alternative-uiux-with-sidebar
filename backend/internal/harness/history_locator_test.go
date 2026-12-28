package harness

import (
	"crypto/ed25519"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

const historyEmployee = "00000000-0000-4000-8000-000000000001"

func TestHarnessHistoryLocatorMatchesDesktopV1(t *testing.T) {
	const prior = "0123456789abcdef0123456789abcdef"
	// SHA-256 of the original desktop JSON.stringify array, UTF-8, no newline.
	const want = "c0f2fef2ebe401bfb6f15dbf1a258059d35d5c69443df59bc10f9010a9264887"
	require.Equal(t, want, legacyLocation(prior, historyEmployee, 31))
	require.NotEqual(t, want, legacyLocation(prior, historyEmployee, 32))
	require.NotEqual(t, want, legacyLocation(prior, "00000000-0000-4000-8000-000000000002", 31))
	require.Empty(t, legacyLocation("bad", historyEmployee, 31))
	require.Empty(t, legacyLocation(prior, "", 31))
	require.Empty(t, legacyLocation(prior, historyEmployee, 0))
	require.Empty(t, legacyLocation(prior, historyEmployee, 1<<53))
}

func assertHistory(t *testing.T, b *Broker, key ed25519.PrivateKey, token string, status int, want string) string {
	t.Helper()
	r := signedFixture(t, b, key, http.MethodGet, BasePath+"/device/allowance", nil)
	r.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = r
	c.Params = gin.Params{{Key: "operation", Value: "allowance"}}
	b.DeviceHTTP(c, nil)
	require.Equal(t, status, rec.Code)
	require.Equal(t, "private, no-store", rec.Header().Get("Cache-Control"))
	body := rec.Body.String()
	require.NotContains(t, body, token)
	if want == "" {
		require.NotContains(t, body, "history_locator_v1")
	} else {
		var reply map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &reply))
		require.Equal(t, want, reply["history_locator_v1"])
		require.NotContains(t, body, "replace_device_id")
	}
	return body
}

// Seed the actual pre-912 schema. A first-generation installation had no
// device-key row, but its consumed request must still corroborate the scope.
func seedLegacyHistory(t *testing.T, db *sql.DB) (ed25519.PrivateKey, string) {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	encoded := base64.RawURLEncoding.EncodeToString(pub)
	id, _, err := publicDeviceID(encoded)
	require.NoError(t, err)
	token := "hgd1." + randomSecret()
	_, err = db.Exec(`INSERT INTO users(id,applications_enabled) VALUES(3,TRUE);
 INSERT INTO harness_access_applications(user_id,status) VALUES(3,'approved');
 INSERT INTO user_allowed_groups VALUES(3,31);
 INSERT INTO api_keys(id,user_id,group_id,name,status,created_at)
 VALUES(73,3,31,'Legacy fixture','active',NOW()-INTERVAL '31 days'),(74,3,31,'Other fixture','active',NOW()-INTERVAL '31 days')`)
	require.NoError(t, err)
	_, err = db.Exec(`INSERT INTO harness_employees(id,owner_id,name,api_key_id,group_id,key_fingerprint)
 VALUES($1,3,'Test member',73,31,$2),('00000000-0000-4000-8000-000000000002',3,'Test member',74,31,$2)`, historyEmployee, digest("SYNTHETIC_KEY_ONLY"))
	require.NoError(t, err)
	_, err = db.Exec(`INSERT INTO harness_devices(id,employee_id,owner_id,public_key,secret_hash,security_version,os,app_version)
 VALUES($1,$2,3,$3,$4,1,'windows','v1')`, id, historyEmployee, encoded, digest(token))
	require.NoError(t, err)
	_, err = db.Exec(`INSERT INTO harness_requests(id,owner_id,employee_id,kind,state,device_id,public_key,security_version,version,expires_at)
 VALUES('00000000-0000-4000-8000-000000000003',3,$1,'pairing','consumed',$2,$3,1,4,NOW())`, historyEmployee, id, encoded)
	require.NoError(t, err)
	return key, token
}

func verifyLegacyHistory(t *testing.T, db *sql.DB, key ed25519.PrivateKey, token string) {
	t.Helper()
	ctx := t.Context()
	b, fresh := proofFixture(t)
	group := &service.Group{ID: 31, Name: "fixture composite", Platform: service.PlatformComposite,
		Status: service.StatusActive, IsExclusive: true, SubscriptionType: service.SubscriptionTypeStandard}
	b.db = db
	b.keys = &fixtureKeys{group: group, key: &service.APIKey{ID: 73, UserID: 3, GroupID: &group.ID,
		Group: group, Key: "SYNTHETIC_KEY_ONLY", Status: service.StatusActive}}
	pin := PINEdit{PIN: "00123456"}
	raw := jsonFixture(t, pin)
	require.NoError(t, b.SetPIN(ctx, signedFixture(t, b, key, "POST", BasePath+"/device/pin-set", raw), raw, token, pin))
	old, err := signinFixture(t, b, key, token, pin.PIN)
	require.NoError(t, err)
	prior, err := b.deviceByID(ctx, old.DeviceID)
	require.NoError(t, err)
	require.Empty(t, prior.Generation)
	assertHistory(t, b, key, old.AccessToken, 200, "")
	cancelled := replacementFixture(t, b, prior, fresh, "approve")
	assertHistory(t, b, key, old.AccessToken, 200, "")
	require.NoError(t, b.EditDevice(ctx, 3, prior.ID, DeviceEdit{Status: "paused", Version: prior.Version}))
	_, err = redeemFixture(t, b, fresh, cancelled)
	require.ErrorIs(t, err, Used)
	require.NoError(t, b.EditDevice(ctx, 3, prior.ID, DeviceEdit{Status: "active", Version: prior.Version + 1}))
	prior, err = b.deviceByID(ctx, prior.ID)
	require.NoError(t, err)
	require.Empty(t, prior.Generation)
	poll := replacementFixture(t, b, prior, fresh, "approve")
	newDevice, err := redeemFixture(t, b, fresh, poll)
	require.NoError(t, err)
	current, err := signinFixture(t, b, fresh, newDevice.DeviceToken, pin.PIN)
	require.NoError(t, err)
	want := legacyLocation(prior.ID, historyEmployee, 31)
	require.NotEmpty(t, want)
	body := assertHistory(t, b, fresh, current.AccessToken, 200, want)
	require.NotContains(t, body, prior.ID)
	require.NotContains(t, body, prior.PublicKey)
	assertHistory(t, b, key, old.AccessToken, 401, "")

	// Losing the private membership between the initial service check and
	// the locator snapshot must suppress the hint even with a stale fixture.
	_, err = db.Exec("DELETE FROM user_allowed_groups WHERE user_id=3")
	require.NoError(t, err)
	assertHistory(t, b, fresh, current.AccessToken, 200, "")
	_, err = db.Exec("INSERT INTO user_allowed_groups VALUES(3,31)")
	require.NoError(t, err)
	_, err = db.Exec("UPDATE api_keys SET group_id=32 WHERE id=73")
	require.NoError(t, err)
	assertHistory(t, b, fresh, current.AccessToken, 200, "")
	_, err = db.Exec("UPDATE api_keys SET group_id=31 WHERE id=73")
	require.NoError(t, err)
	checkPriorEvidence(t, b, prior.ID, fresh, current.AccessToken, want)

	next, err := b.deviceByID(ctx, newDevice.DeviceID)
	require.NoError(t, err)
	_, newest, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	another := replacementFixture(t, b, next, newest, "approve")
	// Approval alone does not move the pointer. After consumption, only the
	// immediate predecessor is visible and a late old session has no access.
	assertHistory(t, b, fresh, current.AccessToken, 200, want)
	rebound, err := redeemFixture(t, b, newest, another)
	require.NoError(t, err)
	latest, err := signinFixture(t, b, newest, rebound.DeviceToken, pin.PIN)
	require.NoError(t, err)
	assertHistory(t, b, fresh, current.AccessToken, 401, "")
	body = assertHistory(t, b, newest, latest.AccessToken, 200, legacyLocation(next.ID, historyEmployee, 31))
	require.NotContains(t, body, want)
	require.NotContains(t, body, next.ID)
	// Even an otherwise identical receipt cannot stand in for the row
	// consumed in the transaction that retired the old authorization.
	_, err = db.Exec("UPDATE harness_requests SET updated_at=NOW() WHERE id=$1", another.ID)
	require.NoError(t, err)
	assertHistory(t, b, newest, latest.AccessToken, 200, "")

	// Granting another installation against a paused target is not a
	// rotation of an active authorization. It cannot attest to old history.
	paused, err := b.deviceByID(ctx, rebound.DeviceID)
	require.NoError(t, err)
	require.NoError(t, b.EditDevice(ctx, 3, paused.ID, DeviceEdit{Status: "paused", Version: paused.Version}))
	assertHistory(t, b, newest, latest.AccessToken, 401, "")
	paused, err = b.deviceByID(ctx, paused.ID)
	require.NoError(t, err)
	_, replacement, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	grant, err := redeemFixture(t, b, replacement, replacementFixture(t, b, paused, replacement, "approve"))
	require.NoError(t, err)
	newSession, err := signinFixture(t, b, replacement, grant.DeviceToken, pin.PIN)
	require.NoError(t, err)
	assertHistory(t, b, replacement, newSession.AccessToken, 200, "")
}

func checkPriorEvidence(t *testing.T, b *Broker, prior string, key ed25519.PrivateKey, access, want string) {
	t.Helper()
	// Simulate missing or conflicting legacy evidence in the disposable
	// database. Matching display names confer no access to another UUID.
	for _, change := range []string{
		"employee_id='00000000-0000-4000-8000-000000000002'",
		"owner_id=1",
		"security_version=2",
		"state='cancelled'",
	} {
		_, err := b.db.Exec("UPDATE harness_requests SET "+change+" WHERE device_id=$1", prior)
		require.NoError(t, err)
		assertHistory(t, b, key, access, 200, "")
		_, err = b.db.Exec("UPDATE harness_requests SET employee_id=$1,owner_id=3,security_version=1,state='consumed' WHERE device_id=$2", historyEmployee, prior)
		require.NoError(t, err)
	}
	_, err := b.db.Exec(`INSERT INTO harness_requests(id,owner_id,employee_id,kind,state,device_id,public_key,security_version,expires_at)
 SELECT '00000000-0000-4000-8000-000000000004',owner_id,employee_id,kind,state,device_id,public_key,security_version,expires_at
 FROM harness_requests WHERE device_id=$1`, prior)
	require.NoError(t, err)
	assertHistory(t, b, key, access, 200, "")
	_, err = b.db.Exec("DELETE FROM harness_requests WHERE id='00000000-0000-4000-8000-000000000004'")
	require.NoError(t, err)
	assertHistory(t, b, key, access, 200, want)
}
