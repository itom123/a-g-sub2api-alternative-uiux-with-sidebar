package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type scopedKeys struct {
	mu                                     sync.Mutex
	uid, next, version, denied, failDelete int64
	groups                                 map[int64]string
	keys                                   map[int64]*service.APIKey
}

func (s *scopedKeys) DesktopIdentity(_ context.Context, uid, gid int64) (int64, string, *service.Group, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if uid != s.uid {
		return 0, "", nil, service.ErrUserNotFound
	}
	platform, ok := s.groups[gid]
	if !ok || gid == s.denied {
		return 0, "", nil, service.ErrGroupNotAllowed
	}
	return s.version, "owner", &service.Group{ID: gid, Name: platform + " group", Platform: platform, Status: service.StatusActive}, nil
}
func (s *scopedKeys) GetByID(_ context.Context, id int64) (*service.APIKey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	k, ok := s.keys[id]
	if !ok {
		return nil, service.ErrAPIKeyNotFound
	}
	return k, nil
}
func (s *scopedKeys) CreateDesktopKey(_ context.Context, uid int64, req service.CreateAPIKeyRequest) (*service.APIKey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if uid != s.uid || req.GroupID == nil || s.groups[*req.GroupID] == "" || req.ExpiresInDays == nil || *req.ExpiresInDays > grantDays || *req.ExpiresInDays < 1 || req.CustomKey != nil {
		return nil, errRequest
	}
	s.next++
	row := &service.APIKey{ID: s.next, GroupID: req.GroupID, UserID: uid, Status: service.StatusActive, Name: req.Name, Key: nonce()}
	s.keys[s.next] = row
	return row, nil
}
func (s *scopedKeys) Update(_ context.Context, id, uid int64, req service.UpdateAPIKeyRequest) (*service.APIKey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	k, ok := s.keys[id]
	if !ok || k.UserID != uid || req.ExpiresAt == nil {
		return nil, errAccess
	}
	k.ExpiresAt = req.ExpiresAt
	return k, nil
}
func (s *scopedKeys) Delete(_ context.Context, id, uid int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if uid != s.uid {
		return errAccess
	}
	if s.failDelete == id {
		return errors.New("temporary cleanup error")
	}
	if s.keys[id] == nil {
		return service.ErrAPIKeyNotFound
	}
	delete(s.keys, id)
	return nil
}
func multiFixture(t *testing.T) (*Broker, *scopedKeys) {
	b, _, _ := fixture(t)
	s := &scopedKeys{uid: 45, next: 100, version: 5, groups: map[int64]string{7: service.PlatformOpenAI, 8: service.PlatformAnthropic, 9: service.PlatformComposite}, keys: map[int64]*service.APIKey{}}
	b.keys = s
	return b, s
}
func multiConsent(t *testing.T, b *Broker) *session {
	t.Helper()
	v := nonce()
	code, e := b.authorize(t.Context(), 45, 7, digest(v), callback, 8, 9)
	require.NoError(t, e)
	s, e := b.exchange(t.Context(), code, v, callback)
	require.NoError(t, e)
	require.Len(t, s.Wallets, 2)
	return s
}
func TestDesktopWalletConsentAndIdentity(t *testing.T) {
	b, k := multiFixture(t)
	ctx := t.Context()
	for _, ids := range [][]int64{{7}, {-1}, {0}, {8, 8}, make([]int64, maxWallets)} {
		_, e := b.authorize(ctx, 45, 7, digest(nonce()), callback, ids...)
		require.ErrorIs(t, e, errRequest)
	}
	_, e := b.authorize(ctx, 45, 7, digest(nonce()), callback, 10)
	require.ErrorIs(t, e, errAccess)
	v := nonce()
	code, e := b.authorize(ctx, 45, 7, digest(v), callback, 8)
	require.NoError(t, e)
	k.groups[8] = service.PlatformComposite
	_, e = b.exchange(ctx, code, v, callback)
	require.ErrorIs(t, e, errInvalid)
	require.Empty(t, k.keys)
	single := login(t, b)
	require.Empty(t, single.Wallets)
	_, e = b.bindWallet(ctx, single.AccessToken, 8)
	require.ErrorIs(t, e, errInvalid)
	fresh, e := b.change(ctx, single.RefreshToken, false)
	require.NoError(t, e)
	require.Empty(t, fresh.Wallets)
	require.Len(t, k.keys, 1)
}
func TestDesktopRecordNameIsDisplayOnly(t *testing.T) {
	for name, want := range map[string]string{
		"AG Desktop · Ax4B5_-Z":           "AG_> · Ax4B5_-Z",
		"AG_&gt; · Tx9q9qXZ · #18":        "AG_> · Tx9q9qXZ · #18",
		"AG_> · Tx9q9qXZ":                 "AG_> · Tx9q9qXZ",
		"AG Desktop · accounts group":     "AG Desktop · accounts group",
		"AG_&gt; · Tx9q9qXZ · #0":         "AG_&gt; · Tx9q9qXZ · #0",
		"AG_&gt; · Tx9q9qXZ &lt;test&gt;": "AG_&gt; · Tx9q9qXZ &lt;test&gt;",
		"AGX&gt; · Tx9q9qXZ":              "AGX&gt; · Tx9q9qXZ",
	} {
		key := &service.APIKey{Name: name}
		require.Equal(t, want, key.DisplayName())
		require.Equal(t, name, key.Name)
	}
}

func TestDesktopWalletRoutingRotationAndRemoval(t *testing.T) {
	b, k := multiFixture(t)
	ctx := t.Context()
	s := multiConsent(t, b)
	w := s.Wallets[0]
	require.Equal(t, service.PlatformAnthropic, w.GroupPlatform)
	require.Zero(t, w.KeyID)
	require.Len(t, k.keys, 1)
	for _, proof := range []string{s.AccessToken, s.RefreshToken, s.Wallets[1].AccessToken, nonce()} {
		_, e := b.bindWallet(ctx, proof, 8)
		require.ErrorIs(t, e, errInvalid)
	}
	_, e := b.resolve(ctx, w.AccessToken)
	require.ErrorIs(t, e, errAccess)
	require.Len(t, k.keys, 1)
	id, e := b.bindWallet(ctx, w.AccessToken, 8)
	require.NoError(t, e)
	require.NotEqual(t, s.KeyID, id)
	require.NotNil(t, k.keys[id].ExpiresAt)
	require.Equal(t, s.GrantExpires, k.keys[id].ExpiresAt.Unix())
	again, e := b.bindWallet(ctx, w.AccessToken, 8)
	require.NoError(t, e)
	require.Equal(t, id, again)
	require.Len(t, k.keys, 2)
	key, e := b.resolve(ctx, w.AccessToken)
	require.NoError(t, e)
	require.Equal(t, k.keys[id].Key, key)
	root, e := b.resolve(ctx, s.AccessToken)
	require.NoError(t, e)
	require.NotEqual(t, key, root)
	response, e := json.Marshal(s)
	require.NoError(t, e)
	require.NotContains(t, string(response), key)
	require.NotContains(t, string(response), root)
	grantID, e := tokenID(s.AccessToken, accessPrefix)
	require.NoError(t, e)
	require.Equal(t, "AG_> · "+grantID[:8], k.keys[s.KeyID].Name)
	require.Equal(t, "AG_> · "+grantID[:8]+" · #8", k.keys[id].Name)
	stored, e := b.db.Get(ctx, keyName(grantID)).Result()
	require.NoError(t, e)
	for _, proof := range []string{key, root, w.AccessToken, s.Wallets[1].AccessToken, s.AccessToken, s.RefreshToken} {
		require.NotContains(t, stored, proof)
	}
	rotated, e := b.change(ctx, s.RefreshToken, false)
	require.NoError(t, e)
	require.Len(t, rotated.Wallets, 2)
	require.Equal(t, id, rotated.Wallets[0].KeyID)
	require.Zero(t, rotated.Wallets[1].KeyID)
	_, e = b.resolve(ctx, w.AccessToken)
	require.ErrorIs(t, e, errInvalid)
	newProof := rotated.Wallets[0].AccessToken
	renewed, e := b.resolve(ctx, newProof)
	require.NoError(t, e)
	require.Equal(t, key, renewed)
	k.denied = 8
	_, e = b.resolve(ctx, newProof)
	require.ErrorIs(t, e, errAccess)
	k.denied = 0
	delete(k.keys, id)
	_, e = b.bindWallet(ctx, newProof, 8)
	require.ErrorIs(t, e, errAccess)
	require.Len(t, k.keys, 1)
	_, e = b.resolve(ctx, rotated.AccessToken)
	require.NoError(t, e)
	_, e = b.change(ctx, rotated.RefreshToken, true)
	require.NoError(t, e)
	require.Empty(t, k.keys)
}
func TestDesktopWalletCleanupAndRootDisable(t *testing.T) {
	b, k := multiFixture(t)
	s := multiConsent(t, b)
	ctx := t.Context()
	for i, w := range s.Wallets {
		id, e := b.bindWallet(ctx, w.AccessToken, w.GroupID)
		require.NoError(t, e)
		if i == 0 {
			k.failDelete = id
		}
	}
	k.keys[s.KeyID].Status = service.StatusDisabled
	_, e := b.resolve(ctx, s.Wallets[0].AccessToken)
	require.ErrorIs(t, e, errInvalid)
	k.keys[s.KeyID].Status = service.StatusActive
	_, e = b.change(ctx, s.RefreshToken, true)
	require.Error(t, e)
	require.Len(t, k.keys, 1)
	for _, w := range s.Wallets {
		_, e = b.resolve(ctx, w.AccessToken)
		require.ErrorIs(t, e, errInvalid)
	}
	k.failDelete = 0
	_, e = b.change(ctx, s.RefreshToken, true)
	require.NoError(t, e)
	require.Empty(t, k.keys)
}
func TestDesktopWalletHTTPAndExpiredProof(t *testing.T) {
	b, k := multiFixture(t)
	s := multiConsent(t, b)
	w := s.Wallets[0]
	router := gin.New()
	router.POST("/token", b.Token)
	check := func(fields gin.H, expected int) string {
		body, e := json.Marshal(fields)
		require.NoError(t, e)
		req := httptest.NewRequest(http.MethodPost, "/token", strings.NewReader(string(body)))
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		require.Equal(t, expected, res.Code)
		return res.Body.String()
	}
	check(gin.H{"grant_type": "wallet", "access_token": w.AccessToken, "group_id": 8, "code": "no"}, 400)
	check(gin.H{"grant_type": "refresh_token", "group_id": 8, "refresh_token": s.RefreshToken}, 400)
	check(gin.H{"grant_type": "wallet", "access_token": w.AccessToken, "group_id": 9}, 401)
	require.Len(t, k.keys, 1)
	body := check(gin.H{"grant_type": "wallet", "access_token": w.AccessToken, "group_id": 8}, 200)
	require.JSONEq(t, `{"group_id":8,"key_id":102}`, body)
	ctx := t.Context()
	id, e := tokenID(w.AccessToken, accessPrefix)
	require.NoError(t, e)
	g, e := read(ctx, b.db, id)
	require.NoError(t, e)
	g.AccessEnd = time.Now().Unix() - 1
	raw, e := json.Marshal(g)
	require.NoError(t, e)
	require.NoError(t, b.db.Set(ctx, keyName(id), raw, time.Minute).Err())
	check(gin.H{"grant_type": "wallet", "access_token": w.AccessToken, "group_id": 8}, 401)
	_, e = b.resolve(ctx, w.AccessToken)
	require.ErrorIs(t, e, errInvalid)
}

type delayedKeyExpiry struct {
	Keys
	entered chan struct{}
	proceed chan struct{}
	fail    bool
}

func (d delayedKeyExpiry) Update(ctx context.Context, id, user int64, req service.UpdateAPIKeyRequest) (*service.APIKey, error) {
	if d.fail {
		return nil, errors.New("storage unavailable")
	}
	close(d.entered)
	select {
	case <-d.proceed:
		return d.Keys.Update(ctx, id, user, req)
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func TestDesktopWalletRevokeMidLink(t *testing.T) {
	b, k := multiFixture(t)
	s := multiConsent(t, b)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	d := delayedKeyExpiry{Keys: k, entered: make(chan struct{}), proceed: make(chan struct{})}
	b.keys = d
	w := s.Wallets[0]
	result := make(chan error, 1)
	go func() {
		_, err := b.bindWallet(ctx, w.AccessToken, w.GroupID)
		result <- err
	}()
	select {
	case <-d.entered:
	case <-ctx.Done():
		t.Fatal("missing expiry write")
	}
	_, err := b.change(ctx, s.RefreshToken, true)
	require.NoError(t, err)
	close(d.proceed)
	require.ErrorIs(t, <-result, redis.TxFailedErr)
	require.Empty(t, k.keys)
	_, err = b.resolve(ctx, w.AccessToken)
	require.ErrorIs(t, err, errInvalid)
}

func TestDesktopWalletRollbackOnExpiryFailure(t *testing.T) {
	b, k := multiFixture(t)
	s := multiConsent(t, b)
	b.keys = delayedKeyExpiry{Keys: k, fail: true}
	w := s.Wallets[0]
	_, err := b.bindWallet(t.Context(), w.AccessToken, w.GroupID)
	require.Error(t, err)
	require.Len(t, k.keys, 1)
	_, err = b.resolve(t.Context(), w.AccessToken)
	require.ErrorIs(t, err, errAccess)
	_, err = b.resolve(t.Context(), s.AccessToken)
	require.NoError(t, err)
}
