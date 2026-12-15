package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type desktopCatalogGroupRepo struct {
	service.GroupRepository
	group *service.Group
	err   error
}

func (r *desktopCatalogGroupRepo) GetByIDLite(_ context.Context, id int64) (*service.Group, error) {
	if id != r.group.ID {
		return nil, service.ErrGroupNotFound
	}
	return r.group, r.err
}

func TestDesktopCatalogModelsRoute(t *testing.T) {
	group := &service.Group{
		ID: 82, Name: "Group A", Status: service.StatusActive, Platform: service.PlatformComposite, AllowImageGeneration: true,
		I18n: service.GroupI18n{"zh": {Name: "工作组"}}, MaxReasoningEffort: "high",
	}
	key := &service.APIKey{ID: 23, UserID: 71, GroupID: &group.ID, Group: group, Status: service.StatusActive}
	repo := &gatewayModelsAccountRepoStub{byGroup: map[int64][]service.Account{
		group.ID: {{
			Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
			Credentials: map[string]any{"model_mapping": map[string]any{"Public-v2": "private-target", "gpt-image-1": "gpt-image-1"}},
		}},
	}}
	groups := &desktopCatalogGroupRepo{group: group}
	h := newGatewayModelsHandlerForTest(repo)
	h.apiKeyService = service.NewAPIKeyService(nil, nil, groups, nil, nil, nil, nil)
	const employee = "3184a389-c9e6-475c-b8cd-a96e5ec57e83"
	device := strings.Repeat("a", 32)
	scope := &service.DesktopCatalogScope{
		UserID: key.UserID, KeyID: key.ID, GroupID: group.ID, Platform: group.Platform,
		DeviceID: device, Expires: time.Now().Add(time.Minute),
	}
	var personal, managed, images bool
	router := gin.New()
	router.GET("/v1/models", func(c *gin.Context) {
		c.Set(string(middleware.ContextKeyAPIKey), key)
		c.Set(service.DesktopCatalogScopeKey, scope)
		c.Set("ag.desktop.verified", personal)
		c.Set("ag.desktop.image_models", images)
		if managed {
			c.Request = c.Request.WithContext(harnessidentity.WithImages(c.Request.Context(), employee, device, images))
		}
	}, h.Models)
	get := func(language string, want int) *httptest.ResponseRecorder {
		t.Helper()
		request := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
		request.Header.Set("Accept-Language", language)
		request.Header.Set("If-None-Match", "*")
		request.Header.Set("X-Employee-ID", "foreign")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, request)
		require.Equal(t, want, rec.Code, rec.Body.String())
		if personal || managed {
			require.Equal(t, "private, no-store", rec.Header().Get("Cache-Control"))
			require.Empty(t, rec.Header().Get("ETag"))
			require.NotContains(t, rec.Body.String(), "private-target")
			require.NotContains(t, rec.Body.String(), "foreign")
		}
		return rec
	}
	// An unmarked ordinary key must keep its previous OpenAI response.
	require.NotContains(t, get("en", 200).Body.String(), "ag_catalog")
	personal = true
	var reply struct {
		Catalog map[string]any   `json:"ag_catalog"`
		Data    []map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(get("zh", 200).Body.Bytes(), &reply))
	require.Equal(t, "personal", reply.Catalog["mode"])
	require.Equal(t, float64(23), reply.Catalog["key_id"])
	require.Equal(t, "工作组", reply.Catalog["group_name"])
	require.Equal(t, "high", reply.Catalog["max_reasoning_effort"])
	require.Len(t, reply.Data, 1)
	require.Equal(t, "Public-v2", reply.Data[0]["id"])
	require.Equal(t, []any{"/v1/chat/completions"}, reply.Data[0]["supported_endpoints"])
	pricing, ok := reply.Data[0]["pricing"].(map[string]any)
	require.True(t, ok)
	require.Equal(t, "hidden", pricing["status"])
	require.Contains(t, get("en", 200).Body.String(), "Group A")
	for _, invalid := range []string{"<invalid>", strings.Repeat("😀", 76)} {
		group.I18n["zh"] = service.GroupLocaleText{Name: invalid}
		require.Contains(t, get("zh", 200).Body.String(), `"group_name":"Group A"`)
	}
	group.Name = "<unrepresentable>"
	get("zh", 503)
	group.I18n["zh"] = service.GroupLocaleText{Name: "工作组"}
	require.Contains(t, get("zh", 200).Body.String(), "工作组")
	group.Name = "Group A"

	managed, personal, images, scope.EmployeeID = true, false, true, employee
	raw := get("en", 200).Body.Bytes()
	clean, err := scope.ManagedResponse(raw)
	require.NoError(t, err)
	require.Equal(t, raw, clean)
	for _, private := range []string{"user_id", "key_id", "private-target", "multiplier", "balance"} {
		require.NotContains(t, string(clean), private)
	}
	require.Contains(t, string(clean), employee)
	require.Contains(t, string(clean), `"owned_by":"managed"`)
	require.Contains(t, string(clean), "/v1/images/generations")
	_, err = scope.ManagedResponse(append([]byte(`{"owner":1,`), raw[1:]...))
	require.Error(t, err)
	images = false
	require.NotContains(t, get("en", 200).Body.String(), "gpt-image")
	personal = true
	get("en", 403)
	personal = false
	scope.DeviceID = strings.Repeat("b", 32)
	get("en", 403)
	scope.DeviceID, scope.KeyID = device, key.ID+1
	get("en", 403)
	scope.KeyID, scope.GroupID = key.ID, group.ID+1
	get("en", 403)
	scope.GroupID = group.ID
	groups.err = errors.New("private-target")
	get("en", 503)
	groups.err = nil
	scope.Expires = time.Now().Add(-time.Second)
	get("en", 403)
}

func TestDesktopPinnedCatalogDiscardsUntrustedMetadata(t *testing.T) {
	body, err := desktopPinnedCatalogue([]byte(`{"data":[
		{"id":"public","ID":"internal","pricing":{"amount":"0"},"vendor_id":"private","supports_tools":false},
		{"id":"media","supported_endpoints":["/v1/images/generations"]},
		{"id":"other","supported_endpoints":["/v1/embeddings"]}
	]}`), nil)
	require.NoError(t, err)
	require.JSONEq(t, `{"object":"list","data":[{"id":"public","supports_tools":false}]}`, string(body))
	for _, raw := range []string{`{}`, `{"data":null}`, `{"data":[null]}`, `{"data":[{"id":"a"},{"id":"a"}]}`} {
		_, err := desktopPinnedCatalogue([]byte(raw), nil)
		require.Error(t, err)
	}
}
