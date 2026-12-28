package harness

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type fixtureKeys struct {
	key   *service.APIKey
	group *service.Group
}

func (f *fixtureKeys) GetByID(_ context.Context, id int64) (*service.APIKey, error) {
	if id != f.key.ID {
		return nil, Denied
	}
	k := *f.key
	return &k, nil
}
func (f *fixtureKeys) GetRateLimitData(context.Context, int64) (*service.APIKeyRateLimitData, error) {
	return &service.APIKeyRateLimitData{QuotaUsed: f.key.QuotaUsed}, nil
}
func (f *fixtureKeys) Update(_ context.Context, _ int64, owner int64, in service.UpdateAPIKeyRequest) (*service.APIKey, error) {
	if owner != f.key.UserID {
		return nil, Denied
	}
	if in.Quota != nil {
		f.key.Quota = *in.Quota
	}
	return f.key, nil
}
func (f *fixtureKeys) DesktopIdentity(_ context.Context, owner, group int64) (int64, string, *service.Group, error) {
	if f.key == nil || f.group == nil || owner != f.key.UserID || group != f.group.ID {
		return 0, "", nil, Denied
	}
	return owner, "fixture-identity", f.group, nil
}

func TestHarnessPrivateOwnerAdmissionRequiresCurrentExclusiveMembership(t *testing.T) {
	b, _ := proofFixture(t)
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	b.db = db
	eligible := func(uid int64, approved bool) bool {
		mock.ExpectQuery("JOIN harness_access_applications").WithArgs(uid).
			WillReturnRows(sqlmock.NewRows([]string{"approved"}).AddRow(approved))
		return b.OwnerEligible(t.Context(), uid)
	}
	group := &service.Group{ID: 31, Status: service.StatusActive, Platform: service.PlatformComposite,
		IsExclusive: true, SubscriptionType: service.SubscriptionTypeStandard}
	keys := &fixtureKeys{key: &service.APIKey{UserID: 1}, group: group}
	b.keys = keys
	for _, raw := range []string{"", "0", "-1", "01", "+1", "1, 2", "1,", "1,1", "1,x", "9007199254740992", strings.Repeat("1", 1025)} {
		require.Empty(t, parseOwnerIDs(raw))
	}
	require.Len(t, parseOwnerIDs("1,3"), 2)
	require.True(t, eligible(1, true))
	require.False(t, eligible(3, true), "private admission alone is insufficient")
	require.False(t, eligible(1, false), "group access alone is insufficient")
	for _, change := range []func(*service.Group){
		func(g *service.Group) { g.Status = "disabled" },
		func(g *service.Group) { g.IsExclusive = false },
		func(g *service.Group) { g.Platform = service.PlatformOpenAI },
		func(g *service.Group) { g.SubscriptionType = service.SubscriptionTypeSubscription },
		func(g *service.Group) { g.ID++ },
	} {
		changed := *group
		change(&changed)
		keys.group = &changed
		require.False(t, eligible(1, true))
	}
	keys.group = nil
	require.False(t, eligible(1, true))
	require.NoError(t, mock.ExpectationsWereMet())
}

func proofFixture(t *testing.T) (*Broker, ed25519.PrivateKey) {
	t.Helper()
	cache := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: cache.Addr()})
	t.Cleanup(func() { _ = client.Close() })
	_, private, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	return &Broker{db: &sql.DB{}, cache: client, keys: &fixtureKeys{}, groupID: 31, pepper: strings.Repeat("synthetic-test-pepper-", 2), now: time.Now}, private
}

func fixturePublic(t *testing.T, private ed25519.PrivateKey) ed25519.PublicKey {
	t.Helper()
	public, ok := private.Public().(ed25519.PublicKey)
	require.True(t, ok)
	return public
}

func signedFixture(t *testing.T, b *Broker, private ed25519.PrivateKey, method, path string, body []byte) *http.Request {
	t.Helper()
	encoded := base64.RawURLEncoding.EncodeToString(fixturePublic(t, private))
	id, _, err := publicDeviceID(encoded)
	require.NoError(t, err)
	nonce, err := b.Challenge(t.Context(), id)
	require.NoError(t, err)
	request := httptest.NewRequest(method, path, strings.NewReader(string(body)))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Harness-Device", id)
	request.Header.Set("X-Harness-Nonce", nonce)
	request.Header.Set("X-Harness-Signature", base64.RawURLEncoding.EncodeToString(ed25519.Sign(private, ProofMessage(method, path, nonce, body))))
	return request
}

func TestHarnessProofBindsInstallationPathBodyAndNonce(t *testing.T) {
	b, key := proofFixture(t)
	pub := base64.RawURLEncoding.EncodeToString(fixturePublic(t, key))
	body := []byte("{\"pin\":\"00123456\"}")
	for _, mutation := range []string{"body", "method", "path", "query", "duplicate_device", "signature"} {
		t.Run(mutation, func(t *testing.T) {
			request := signedFixture(t, b, key, "POST", BasePath+"/device/pin-signin", body)
			sent := append([]byte{}, body...)
			switch mutation {
			case "body":
				sent = append(sent, ' ')
			case "method":
				request.Method = "GET"
			case "path":
				request.URL.Path += "-other"
			case "query":
				request.URL.RawQuery = "x=1"
			case "duplicate_device":
				request.Header.Add("X-Harness-Device", request.Header.Get("X-Harness-Device"))
			case "signature":
				request.Header.Set("X-Harness-Signature", strings.Repeat("A", 86))
			}
			require.ErrorIs(t, b.checkProof(t.Context(), request, sent, pub), ProofInvalid)
		})
	}
	request := signedFixture(t, b, key, "POST", BasePath+"/device/pin-signin", body)
	require.NoError(t, b.checkProof(t.Context(), request, body, pub))
	require.ErrorIs(t, b.checkProof(t.Context(), request, body, pub), ProofInvalid, "a valid signature cannot reuse a consumed nonce")
}

func TestHarnessPINPreservesZeroesAndRejectsNonASCIIDigits(t *testing.T) {
	b, _ := proofFixture(t)
	hash, err := b.hashPIN("00123456")
	require.NoError(t, err)
	require.True(t, b.verifyPIN(hash, "00123456"))
	require.False(t, b.verifyPIN(hash, "123456"))
	for _, pin := range []string{"１２３４５６７８", "١٢٣٤٥٦٧٨", "1234567", "123456789", "1234 567", "1234567\n"} {
		_, err = b.hashPIN(pin)
		require.ErrorIs(t, err, Invalid)
	}
	require.NotContains(t, hash, "00123456")
	b.pepper = "different synthetic pepper"
	require.False(t, b.verifyPIN(hash, "00123456"))
}

func TestHarnessPINAttemptLimitOnEitherCounter(t *testing.T) {
	require.False(t, pinAttemptsExhausted(9, 9))
	require.True(t, pinAttemptsExhausted(10, 5))
	require.True(t, pinAttemptsExhausted(1, 10))
}

func TestHarnessLimitEditsRequireAllFieldsAndExplicitUnlimited(t *testing.T) {
	b, _ := proofFixture(t)
	zero := 0.0
	in := LimitsEdit{KeyID: 71, Version: 1, Quota: &zero, FiveHours: &zero, Day: &zero}
	require.ErrorIs(t, b.EditLimits(t.Context(), 1, "fixture", in), Invalid)
	in.ExpectedLimits = &service.APIKeyLimitSnapshot{Quota: &zero, RateLimit5h: &zero, RateLimit1d: &zero, RateLimit7d: &zero}
	require.ErrorIs(t, b.EditLimits(t.Context(), 1, "fixture", in), Invalid)
	in.Week = &zero
	require.ErrorIs(t, b.EditLimits(t.Context(), 1, "fixture", in), Invalid)
	in.Unlimited = true
	in.Version = 0
	require.ErrorIs(t, b.EditLimits(t.Context(), 1, "fixture", in), Invalid)
	in.Version, in.KeyID = 1, 0
	require.ErrorIs(t, b.EditLimits(t.Context(), 1, "fixture", in), Invalid)
}

func TestHarnessQuotaIsOnlyOwnSharedKeyAllowance(t *testing.T) {
	at := time.Now()
	key := &service.APIKey{Quota: 20, QuotaUsed: 3.5}
	q := employeeQuota("fixture-employee", key, nil, at)
	require.False(t, q.Unlimited)
	require.Equal(t, 16.5, *q.Remaining)
	require.True(t, q.Shared)
	key.Quota = 0
	key.RateLimit1d = 10
	q = employeeQuota("fixture-employee", key, &service.APIKeyRateLimitData{Usage1d: 3.5, Window1dStart: &at}, at)
	require.False(t, q.Unlimited)
	require.Nil(t, q.Limit)
	require.Nil(t, q.Remaining)
	require.Len(t, q.Windows, 1)
	require.Equal(t, 6.5, q.Windows[0].Remaining)
	key.RateLimit1d = 0
	q = employeeQuota("fixture-employee", key, nil, at)
	require.True(t, q.Unlimited)
	require.Empty(t, q.Windows)
	raw, err := json.Marshal(q)
	require.NoError(t, err)
	for _, field := range []string{"balance", "subscription", "owner", "api_key", "raw_key", "user"} {
		require.NotContains(t, string(raw), `"`+field+`"`)
	}
}

func TestHarnessPrivacyWriterFiltersFragmentedErrorsAndDiagnosticHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	sentinel := "PRIVATE_OWNER_BALANCE_9137.42"
	cases := []struct {
		name, content, body string
		status              int
	}{
		{"json_error", "application/json", `{"error":{"message":"` + sentinel + `"}}`, 200},
		{"http_error", "text/plain", sentinel, 402},
		{"mislabelled_success", "application/json", "{\"owner_balance\":\"" + sentinel + "\"}", 200},
		{"non_json_success", "text/plain", sentinel, 200},
		{"sse_plain", "text/event-stream", "data: " + sentinel + "\n\n", 200},
		{"sse_lf", "text/event-stream", "event: error\ndata: " + sentinel + "\n\n", 200},
		{"sse_crlf", "text/event-stream", "data: {\"type\":\"response.failed\",\"message\":\"" + sentinel + "\"}\r\n\r\n", 200},
		{"sse_multiline", "text/event-stream", "event: error\ndata: {\"message\":\ndata: \"" + sentinel + "\"}\n\n", 200},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(rec)
			ctx.Header("Content-Type", tc.content)
			ctx.Header("X-Owner-Balance", sentinel)
			ctx.Header("Content-Length", "999")
			ctx.Status(tc.status)
			writer := &privacyWriter{ResponseWriter: ctx.Writer}
			for _, b := range []byte(tc.body) {
				_, err := writer.Write([]byte{b})
				require.NoError(t, err)
			}
			writer.finish()
			require.NotContains(t, rec.Body.String(), sentinel)
			require.Contains(t, rec.Body.String(), "MANAGED_ACCESS_UNAVAILABLE")
			require.Empty(t, rec.Header().Get("X-Owner-Balance"))
			require.Empty(t, rec.Header().Get("Content-Length"))
		})
	}
	rec := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(rec)
	ctx.Header("Content-Type", "application/json")
	writer := &privacyWriter{ResponseWriter: ctx.Writer}
	raw := `{"choices":[{"message":{"content":"normal model output"}}]}`
	_, err := writer.Write([]byte(raw))
	require.NoError(t, err)
	require.True(t, writer.Written(), "buffering must not reopen a paid request's retry fence")
	require.Positive(t, writer.Size())
	writer.finish()
	require.JSONEq(t, raw, rec.Body.String())
}

func TestHarnessGatewayDenyListAndStrictImageEnvelope(t *testing.T) {
	require.True(t, ManagedPathAllowed("GET", "/v1/models"))
	require.True(t, ManagedPathAllowed("POST", "/v1/images/generations"))
	for _, path := range []string{"/v1/usage", "/usage", "/models", "/api/v1/user/profile", "/api/v1/keys", "/api/v1/subscriptions", "/v1/responses", "/v1/images/edits", "/v1/videos"} {
		require.False(t, ManagedPathAllowed("GET", path))
		require.False(t, ManagedPathAllowed("POST", path))
	}
	good := `{"model":"gpt-image-1","prompt":"a synthetic fixture","n":1,"size":"1024x1024","response_format":"b64_json"}`
	require.True(t, imageRequestValid([]byte(good)))
	require.False(t, imageRequestValid([]byte(strings.Replace(good, `"n":1`, `"n":2,"n":1`, 1))), "duplicate n cannot change the count under another JSON parser")
	for _, raw := range []string{strings.Replace(good, `"n":1`, `"n":2`, 1), good + good, strings.Replace(good, `"n":1`, `"n":1,"stream":true`, 1)} {
		require.False(t, imageRequestValid([]byte(raw)))
	}
	require.Equal(t, Unavailable, safeCode(sql.ErrConnDone))
}
