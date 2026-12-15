package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

const callback = "http://127.0.0.1:43210/ag/callback"

type testKeys struct {
	key                                  service.APIKey
	version                              int64
	count                                atomic.Int32
	locked, expired, removed, failDelete bool
}

func (f *testKeys) DesktopIdentity(_ context.Context, id, group int64) (int64, string, *service.Group, error) {
	if f.locked || id != 45 {
		return 0, "", nil, service.ErrUserNotFound
	}
	if f.removed || group != 7 {
		return 0, "", nil, service.ErrGroupNotAllowed
	}
	return f.version, "Example", &service.Group{ID: group, Name: "Model team", Platform: service.PlatformOpenAI, Status: service.StatusActive}, nil
}
func (f *testKeys) GetByID(_ context.Context, id int64) (*service.APIKey, error) {
	if id != f.key.ID || f.expired {
		return nil, service.ErrAPIKeyNotFound
	}
	return &f.key, nil
}
func (f *testKeys) CreateDesktopKey(_ context.Context, id int64, req service.CreateAPIKeyRequest) (*service.APIKey, error) {
	if id != 45 || req.GroupID == nil || *req.GroupID != 7 || req.CustomKey != nil || *req.ExpiresInDays != grantDays {
		return nil, errAccess
	}
	f.count.Add(1)
	f.key = service.APIKey{ID: 12, UserID: id, GroupID: req.GroupID, Key: nonce(), Status: service.StatusActive}
	return &f.key, nil
}
func (f *testKeys) Update(context.Context, int64, int64, service.UpdateAPIKeyRequest) (*service.APIKey, error) {
	// Single-wallet authorizations never provision extra keys.
	return nil, errAccess
}
func (f *testKeys) Delete(_ context.Context, id, uid int64) error {
	if f.failDelete {
		return errors.New("temporary storage issue")
	}
	if id != f.key.ID || uid != f.key.UserID {
		return errAccess
	}
	f.expired = true
	return nil
}
func fixture(t *testing.T) (*Broker, *testKeys, *miniredis.Miniredis) {
	t.Helper()
	m := miniredis.RunT(t)
	db := redis.NewClient(&redis.Options{Addr: m.Addr(), MaxRetries: -1})
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	keys := &testKeys{}
	return New(db, keys), keys, m
}
func login(t *testing.T, b *Broker) *session {
	t.Helper()
	verifier := nonce()
	code, err := b.authorize(t.Context(), 45, 7, digest(verifier), callback)
	require.NoError(t, err)
	s, err := b.exchange(t.Context(), code, verifier, callback)
	require.NoError(t, err)
	return s
}
func TestDesktopPKCEConsent(t *testing.T) {
	b, f, m := fixture(t)
	ctx := t.Context()
	verifier := nonce()
	for _, addr := range []string{callback + "#x", callback + "?x", strings.Replace(callback, "43210", "0", 1), strings.Replace(callback, "43210", "65536", 1),
		strings.Replace(callback, "127.0.0.1", "localhost", 1), strings.Replace(callback, "127.0.0.1", "127.0.0.1@example.org", 1)} {
		_, err := b.authorize(ctx, 45, 7, digest(verifier), addr)
		require.ErrorIs(t, err, errRequest)
	}
	for _, gid := range []int64{8, 10, 11} {
		_, err := b.authorize(ctx, 45, gid, digest(verifier), callback)
		require.ErrorIs(t, err, errAccess)
	}
	code, err := b.authorize(ctx, 45, 7, digest(verifier), callback)
	require.NoError(t, err)
	require.Zero(t, f.count.Load())
	_, err = b.exchange(ctx, code, nonce(), callback)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.exchange(ctx, code, verifier, strings.Replace(callback, "43210", "43211", 1))
	require.ErrorIs(t, err, errInvalid)
	var wg sync.WaitGroup
	var successes atomic.Int32
	for range 6 {
		wg.Go(func() {
			if _, err := b.exchange(ctx, code, verifier, callback); err == nil {
				successes.Add(1)
			}
		})
	}
	wg.Wait()
	require.Equal(t, int32(1), successes.Load())
	require.Equal(t, int32(1), f.count.Load())
	code, err = b.authorize(ctx, 45, 7, digest(verifier), callback)
	require.NoError(t, err)
	m.FastForward(codeLife + time.Second)
	_, err = b.exchange(ctx, code, verifier, callback)
	require.ErrorIs(t, err, errInvalid)
}
func TestDesktopRotationAndRevocation(t *testing.T) {
	b, f, m := fixture(t)
	ctx := t.Context()
	s := login(t, b)
	raw, err := b.resolve(ctx, s.AccessToken)
	require.NoError(t, err)
	require.Equal(t, f.key.Key, raw)
	response, _ := json.Marshal(s)
	require.NotContains(t, string(response), raw)
	for _, secret := range []string{s.AccessToken, s.RefreshToken, raw} {
		require.NotContains(t, m.Dump(), secret)
	}
	_, err = b.resolve(ctx, s.RefreshToken)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.change(ctx, s.AccessToken, true)
	require.ErrorIs(t, err, errInvalid)
	newer, err := b.change(ctx, s.RefreshToken, false)
	require.NoError(t, err)
	require.NotEqual(t, newer.RefreshToken, s.RefreshToken)
	require.Equal(t, service.PlatformOpenAI, s.GroupPlatform)
	require.Equal(t, s.GroupPlatform, newer.GroupPlatform)
	require.Contains(t, string(response), `"group_platform":"openai"`)
	_, err = b.resolve(ctx, s.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.resolve(ctx, newer.AccessToken)
	require.NoError(t, err)
	_, err = b.change(ctx, s.RefreshToken, false)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.resolve(ctx, newer.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	require.True(t, f.expired)
}
func TestDesktopCleanupRetry(t *testing.T) {
	b, f, _ := fixture(t)
	s := login(t, b)
	f.failDelete = true
	_, err := b.change(t.Context(), s.RefreshToken, true)
	require.Error(t, err)
	_, err = b.resolve(t.Context(), s.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	f.failDelete = false
	_, err = b.change(t.Context(), s.RefreshToken, true)
	require.NoError(t, err)
	require.True(t, f.expired)
}

// Interleave revocation after a refresh reads its grant and the backing key,
// but before it commits. A stale read must not recreate a deleted grant.
type desktopRetireOnRead struct {
	*testKeys
	retire func()
}

func (k desktopRetireOnRead) GetByID(ctx context.Context, id int64) (*service.APIKey, error) {
	key, err := k.testKeys.GetByID(ctx, id)
	k.retire()
	return key, err
}

func TestDesktopRefreshCannotUndoRevocation(t *testing.T) {
	b, f, m := fixture(t)
	s := login(t, b)
	b.keys = desktopRetireOnRead{testKeys: f, retire: func() {
		_, err := b.change(t.Context(), s.RefreshToken, true)
		require.NoError(t, err)
	}}
	pair, err := b.change(t.Context(), s.RefreshToken, false)
	require.ErrorIs(t, err, redis.TxFailedErr)
	require.Nil(t, pair)
	require.Empty(t, m.Keys())
	require.True(t, f.expired)
	_, err = b.resolve(t.Context(), s.AccessToken)
	require.ErrorIs(t, err, errInvalid)
}

func TestDesktopRevokeAcceptsPreRotationProof(t *testing.T) {
	b, f, _ := fixture(t)
	s := login(t, b)
	next, err := b.change(t.Context(), s.RefreshToken, false)
	require.NoError(t, err)
	_, err = b.change(t.Context(), s.RefreshToken, true)
	require.NoError(t, err)
	require.True(t, f.expired)
	_, err = b.resolve(t.Context(), next.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.change(t.Context(), next.RefreshToken, false)
	require.ErrorIs(t, err, errInvalid)
}
func TestDesktopRechecksPermissions(t *testing.T) {
	for name, change := range map[string]func(*testKeys){
		"password":        func(f *testKeys) { f.version++ },
		"suspended":       func(f *testKeys) { f.locked = true },
		"group lost":      func(f *testKeys) { f.removed = true },
		"different owner": func(f *testKeys) { f.key.UserID = 99 },
		"moved group":     func(f *testKeys) { id := int64(42); f.key.GroupID = &id },
		"disabled":        func(f *testKeys) { f.key.Status = "disabled" },
		"expired":         func(f *testKeys) { past := time.Now().Add(-time.Minute); f.key.ExpiresAt = &past },
	} {
		t.Run(name, func(t *testing.T) {
			b, f, _ := fixture(t)
			s := login(t, b)
			change(f)
			_, err := b.resolve(t.Context(), s.AccessToken)
			require.Error(t, err)
			_, err = b.change(t.Context(), s.RefreshToken, false)
			require.Error(t, err)
		})
	}
}
func TestDesktopHTTPBoundary(t *testing.T) {
	b, f, _ := fixture(t)
	s := login(t, b)
	r := gin.New()
	seen := 0
	r.Use(gin.HandlerFunc(b.Gateway(func(c *gin.Context) {
		seen++
		require.Equal(t, c.GetHeader("Authorization") != "Bearer ordinary", IsDeviceRequest(c))
		require.Contains(t, []string{"Bearer " + f.key.Key, "Bearer ordinary"}, c.GetHeader("Authorization"))
		c.AbortWithStatus(402) // the real middleware owns all billing and quota decisions
	})))
	for _, route := range []string{"/v1/models", "/v1/usage", "/v1/chat/completions", "/api/v1/user/profile", "/v1/images/generations"} {
		r.Any(route, func(c *gin.Context) { t.Error("bypassed gateway") })
	}
	for _, test := range []struct {
		method, path, token string
		status              int
	}{
		{"GET", "/v1/models", s.AccessToken, 402}, {"GET", "/v1/usage", s.AccessToken, 402}, {"POST", "/v1/chat/completions", s.AccessToken, 402},
		{"GET", "/v1/models", "ordinary", 402}, {"GET", "/v1/models", "agd1." + nonce(), 401},
		{"POST", "/v1/images/generations", s.AccessToken, 403}, {"GET", "/api/v1/user/profile", s.AccessToken, 403},
		{"GET", "/v1/chat/completions", s.AccessToken, 403},
		{"GET", "/v1/models?client_version=1", s.AccessToken, 400},
	} {
		req := httptest.NewRequest(test.method, test.path, nil)
		req.Header.Set("Authorization", "Bearer "+test.token)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, test.status, w.Code)
		require.Equal(t, "Bearer "+test.token, req.Header.Get("Authorization"))
	}
	require.Equal(t, 4, seen)
}
func TestDesktopNoBrowserNoGrant(t *testing.T) {
	b, f, _ := fixture(t)
	r := gin.New()
	r.POST("/authorize", b.Authorize)
	r.POST("/token", b.Token)
	r.POST("/revoke", b.Revoke)
	for _, tc := range []struct {
		path, body string
		status     int
	}{
		{"/authorize", "{}", 401}, {"/token", "{}", 400}, {"/token", strings.Repeat(" ", 5000) + "{}", 400},
		{"/token", `{"grant_type":"password"}`, 400}, {"/revoke", `{"refresh_token":"invalid"}`, 204},
	} {
		req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, tc.status, w.Code)
	}
	require.Zero(t, f.count.Load())
}

func TestDesktopConsentMustMatchDisplayedAccount(t *testing.T) {
	b, f, m := fixture(t)
	r := gin.New()
	r.POST("/authorize", func(c *gin.Context) {
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 45})
	}, b.Authorize)
	body := map[string]any{
		"group_id": 7, "code_challenge": digest(nonce()), "code_challenge_method": "S256", "redirect_uri": callback,
	}
	for _, tc := range []struct {
		expected int64
		status   int
	}{{0, 400}, {-1, 400}, {91, 409}, {45, 200}} {
		if tc.expected != 0 {
			body["expected_user_id"] = tc.expected
		}
		payload, err := json.Marshal(body)
		require.NoError(t, err)
		req := httptest.NewRequest(http.MethodPost, "/authorize", strings.NewReader(string(payload)))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, tc.status, w.Code)
		if tc.status == 409 {
			require.Contains(t, w.Body.String(), "DESKTOP_ACCOUNT_CHANGED")
		}
		if tc.status != 200 {
			require.Empty(t, m.Keys())
		}
	}
	require.Len(t, m.Keys(), 1)
	require.Zero(t, f.count.Load())
}

func TestDesktopAccessAndGrantExpiry(t *testing.T) {
	b, _, m := fixture(t)
	ctx := t.Context()
	s := login(t, b)
	id, err := tokenID(s.AccessToken, accessPrefix)
	require.NoError(t, err)
	g, err := read(ctx, b.db, id)
	require.NoError(t, err)
	g.AccessEnd = time.Now().Add(-time.Second).Unix()
	payload, err := json.Marshal(g)
	require.NoError(t, err)
	require.NoError(t, b.db.Set(ctx, keyName(id), payload, time.Hour).Err())
	_, err = b.resolve(ctx, s.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	next, err := b.change(ctx, s.RefreshToken, false)
	require.NoError(t, err)
	require.Equal(t, s.GrantExpires, next.GrantExpires)
	m.FastForward((grantDays + 1) * 24 * time.Hour)
	_, err = b.resolve(ctx, next.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.change(ctx, next.RefreshToken, false)
	require.ErrorIs(t, err, errInvalid)
}

func TestDesktopChangedAccountBeforeExchange(t *testing.T) {
	b, f, _ := fixture(t)
	proof := nonce()
	code, err := b.authorize(t.Context(), 45, 7, digest(proof), callback)
	require.NoError(t, err)
	f.version++
	_, err = b.exchange(t.Context(), code, proof, callback)
	require.ErrorIs(t, err, errInvalid)
	require.Zero(t, f.count.Load())
}
