package desktop

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type stillKeys struct {
	*scopedKeys
	permitted map[int64]bool
}

func (s *stillKeys) DesktopIdentity(ctx context.Context, uid, gid int64) (int64, string, *service.Group, error) {
	v, label, g, e := s.scopedKeys.DesktopIdentity(ctx, uid, gid)
	if g != nil {
		g.AllowImageGeneration = s.permitted[gid]
	}
	return v, label, g, e
}
func stillFixture(t *testing.T) (*Broker, *stillKeys) {
	b, k := multiFixture(t)
	f := &stillKeys{k, map[int64]bool{7: true, 9: true}}
	b.keys = f
	return b, f
}
func TestDesktopImageScopeMustBeExplicitAndCurrent(t *testing.T) {
	b, key := stillFixture(t)
	ctx := t.Context()
	for _, ids := range [][]int64{{10}, {7, 7}, {9, 9}, {-1}, {8}, {0}, {7, 9, 10}} {
		_, err := b.authorizeWithImages(ctx, 45, 7, digest(nonce()), callback, []int64{9}, ids)
		require.ErrorIs(t, err, errRequest)
	}
	_, err := b.authorizeWithImages(ctx, 45, 7, digest(nonce()), callback, []int64{8}, []int64{8})
	require.ErrorIs(t, err, errAccess)
	key.permitted[8] = true
	_, err = b.authorizeWithImages(ctx, 45, 7, digest(nonce()), callback, []int64{8}, []int64{8})
	require.ErrorIs(t, err, errAccess)
	v := nonce()
	code, err := b.authorizeWithImages(ctx, 45, 7, digest(v), callback, []int64{9}, []int64{9})
	require.NoError(t, err)
	key.permitted[9] = false
	_, err = b.exchange(ctx, code, v, callback)
	require.ErrorIs(t, err, errAccess)
	require.Empty(t, key.keys)
	old := multiConsent(t, b)
	require.Empty(t, old.ImageGroupIDs)
	encoded, err := json.Marshal(old)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "image_group_ids")
}

func TestDesktopCatalogUsesVerifiedSupervisedWallet(t *testing.T) {
	b, keys, _, code, verifier, proof := supervisedFixture(t)
	grant, err := b.exchangeDevice(t.Context(), code, verifier, callback, proof)
	require.NoError(t, err)
	require.True(t, grant.Managed)
	second := grant.Wallets[0]
	before := len(keys.keys)
	router := gin.New()
	router.GET("/v1/models", gin.HandlerFunc(b.Gateway(func(c *gin.Context) {
		value, ok := c.Get(service.DesktopCatalogScopeKey)
		require.True(t, ok)
		scope, ok := value.(*service.DesktopCatalogScope)
		require.True(t, ok)
		require.NotNil(t, scope)
		require.Equal(t, second.KeyID, scope.KeyID)
		require.Equal(t, second.GroupID, scope.GroupID)
		require.Equal(t, grant.DeviceID, scope.DeviceID)
		require.Empty(t, scope.EmployeeID)
		require.True(t, IsDeviceRequest(c))
		c.Status(http.StatusOK)
	})))
	for _, body := range []string{"", "{}"} {
		request := httptest.NewRequest(http.MethodGet, "/v1/models", strings.NewReader(body))
		request.Header.Set("Authorization", "Bearer "+second.AccessToken)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		require.Equal(t, "private, no-store", response.Header().Get("Cache-Control"))
		if body == "" {
			require.Equal(t, http.StatusOK, response.Code)
		} else {
			require.Equal(t, http.StatusBadRequest, response.Code)
		}
	}
	require.Len(t, keys.keys, before)
}

func TestOldDesktopGrantCannotDiscoverImagesAfterRefresh(t *testing.T) {
	b, _ := stillFixture(t)
	grant := multiConsent(t, b)
	router := gin.New()
	seen := 0
	router.GET("/v1/models", gin.HandlerFunc(b.Gateway(func(c *gin.Context) {
		seen++
		require.True(t, IsDeviceRequest(c))
		require.False(t, AllowsImageModels(c), "enabled groups never add scope to an old grant")
		c.Status(http.StatusOK)
	})))
	assertOldScope := func(token string) {
		t.Helper()
		request := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
		request.Header.Set("Authorization", "Bearer "+token)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		require.Equal(t, http.StatusOK, response.Code)
	}
	assertOldScope(grant.AccessToken)
	for _, wallet := range grant.Wallets {
		_, err := b.bindWallet(t.Context(), wallet.AccessToken, wallet.GroupID)
		require.NoError(t, err)
		assertOldScope(wallet.AccessToken)
	}
	fresh, err := b.change(t.Context(), grant.RefreshToken, false)
	require.NoError(t, err)
	require.Empty(t, fresh.ImageGroupIDs)
	assertOldScope(fresh.AccessToken)
	for _, wallet := range fresh.Wallets {
		assertOldScope(wallet.AccessToken)
	}
	require.Equal(t, 2*(len(grant.Wallets)+1), seen)
}

func TestDesktopImageGatewayBindsGroupAndForwardsOnlyOneStill(t *testing.T) {
	b, keys := stillFixture(t)
	ctx := t.Context()
	v := nonce()
	code, err := b.authorizeWithImages(ctx, 45, 7, digest(v), callback, []int64{9}, []int64{9})
	require.NoError(t, err)
	grant, err := b.exchange(ctx, code, v, callback)
	require.NoError(t, err)
	require.Equal(t, []int64{9}, grant.ImageGroupIDs)
	still := grant.Wallets[0]
	key, err := b.bindWallet(ctx, still.AccessToken, 9)
	require.NoError(t, err)
	const route = "/v1/images/generations"
	const good = `{"n":1,"model":"gpt-image-2","prompt":"Three squares","size":"1024x1024","quality":"low","response_format":"b64_json"}`
	seen := 0
	r := gin.New()
	r.Use(gin.HandlerFunc(b.Gateway(func(c *gin.Context) {
		seen++
		require.True(t, IsDeviceRequest(c))
		require.Equal(t, "Bearer "+keys.keys[key].Key, c.GetHeader("Authorization"))
		bs, e := io.ReadAll(c.Request.Body)
		require.NoError(t, e)
		require.JSONEq(t, good, string(bs))
		require.Equal(t, int64(len(bs)), c.Request.ContentLength)
		c.AbortWithStatus(402)
	})))
	for _, path := range []string{route, route + "/async", "/v1/images/edits", "/images/generations"} {
		r.Any(path, func(c *gin.Context) { t.Error("bypassed billing") })
	}
	status := func(token, path, body string) int {
		req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, "Bearer "+token, req.Header.Get("Authorization"))
		return w.Code
	}
	require.Equal(t, 403, status(grant.AccessToken, route, good))
	require.Equal(t, 402, status(still.AccessToken, route, good))
	for _, bad := range []string{strings.Replace(good, "\"n\":1", "\"n\":2", 1), good + "{}", strings.Replace(good, "1024x1024", "auto", 1), strings.Replace(good, "low", "extreme", 1), strings.Replace(good, "b64_json", "url", 1), strings.Replace(good, "Three squares", " ", 1), strings.Replace(good, "Three squares", strings.Repeat("a", 4010), 1), strings.Replace(good, "Three squares", strings.Repeat("a", 35000), 1), strings.Replace(good, "{", "{\"image\":\"private\",", 1), strings.Replace(good, "{", "{\"stream\":true,", 1)} {
		require.Equal(t, 400, status(still.AccessToken, route, bad))
	}
	require.Equal(t, 400, status(still.AccessToken, route+"?n=2", good))
	for _, path := range []string{route + "/async", "/v1/images/edits", "/images/generations"} {
		require.Equal(t, 403, status(still.AccessToken, path, good))
	}
	keys.permitted[9] = false
	require.Equal(t, 403, status(still.AccessToken, route, good))
	keys.permitted[9] = true
	fresh, err := b.change(ctx, grant.RefreshToken, false)
	require.NoError(t, err)
	require.Equal(t, grant.ImageGroupIDs, fresh.ImageGroupIDs)
	require.Equal(t, 401, status(still.AccessToken, route, good))
	require.Equal(t, 402, status(fresh.Wallets[0].AccessToken, route, good))
	_, err = b.change(ctx, fresh.RefreshToken, true)
	require.NoError(t, err)
	require.Equal(t, 401, status(fresh.Wallets[0].AccessToken, route, good))
	require.Equal(t, 2, seen)
}
