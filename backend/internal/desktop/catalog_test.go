package desktop

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type desktopCatalogFunc func(context.Context, *service.Group) ([]string, error)

func (f desktopCatalogFunc) DesktopModels(ctx context.Context, g *service.Group) ([]string, error) {
	return f(ctx, g)
}

type pinnedKeys struct{ Keys }

func (p pinnedKeys) DesktopIdentity(ctx context.Context, u, g int64) (int64, string, *service.Group, error) {
	version, name, group, err := p.Keys.DesktopIdentity(ctx, u, g)
	if group != nil {
		group.CodexModelsManifestConfig.Enabled = true
	}
	return version, name, group, err
}

func TestDesktopBrowserCatalog(t *testing.T) {
	const valid = `{"group_id":7,"expected_user_id":45}`
	for _, tc := range []struct {
		name   string
		body   string
		status int
		state  string
		calls  int
	}{
		{"available", valid, 200, "available", 1},
		{"empty", valid, 200, "empty", 1},
		{"pinned", valid, 200, "after_grant", 0},
		{"failed", valid, 503, "", 1},
		{"not configured", valid, 503, "", 0},
		{"anonymous", valid, 401, "", 0},
		{"suspended", valid, 401, "", 0},
		{"another group", `{"group_id":9,"expected_user_id":45}`, 403, "", 0},
		{"account switch", `{"group_id":7,"expected_user_id":46}`, 409, "", 0},
		{"missing account", `{"group_id":7}`, 400, "", 0},
		{"invalid group", `{"group_id":0,"expected_user_id":45}`, 400, "", 0},
		{"extra field", `{"group_id":7,"expected_user_id":45,"model":"other"}`, 400, "", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b, keys, cache := fixture(t)
			if tc.name == "pinned" {
				b.keys = pinnedKeys{keys}
			}
			if tc.name == "suspended" {
				keys.locked = true
			}
			calls := 0
			var source Catalog = desktopCatalogFunc(func(_ context.Context, group *service.Group) ([]string, error) {
				calls++
				require.Equal(t, int64(7), group.ID)
				if tc.name == "empty" {
					return nil, nil
				}
				if tc.name == "failed" {
					return nil, errors.New("private error")
				}
				return []string{"private-model"}, nil
			})
			if tc.name == "not configured" {
				source = nil
			}
			r := gin.New()
			r.POST("/catalog", func(c *gin.Context) {
				if tc.name != "anonymous" {
					c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 45})
				}
			}, b.CheckCatalog(source))
			req := httptest.NewRequest(http.MethodPost, "/catalog", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			require.Equal(t, tc.status, w.Code)
			require.Equal(t, tc.calls, calls)
			if tc.state != "" {
				require.Contains(t, w.Body.String(), `"status":"`+tc.state+`"`)
			}
			require.NotContains(t, w.Body.String(), "private")
			require.NotContains(t, w.Body.String(), "Model team")
			require.Empty(t, cache.Keys())
			require.Zero(t, keys.count.Load())
		})
	}
}

func TestDesktopCatalogRequiresChatModel(t *testing.T) {
	unsuitable := []string{"", "*", "a b", "vendor/whisper-1", "team/gpt-image-2", "dall-e-3", "embed/embedding-v2", "tts-fast", "foo_rerank_v1", "VIDEO", strings.Repeat("m", 161)}
	require.False(t, hasChatModel(unsuitable))
	require.True(t, hasChatModel(append(unsuitable, "team/assistant-2.0:chat")))
	require.True(t, hasChatModel([]string{strings.Repeat("m", 160)}))
}
