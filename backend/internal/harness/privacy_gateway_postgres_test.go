package harness

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type managedCatalogAccounts struct{ service.AccountRepository }

func (managedCatalogAccounts) ListSchedulableByGroupID(context.Context, int64) ([]service.Account, error) {
	return []service.Account{{
		Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey,
		Credentials: map[string]any{"model_mapping": map[string]any{"fixture-chat": "PRIVATE_TARGET", "gpt-image-1": "gpt-image-1"}},
	}}, nil
}

func (r managedCatalogAccounts) ListModelAvailabilityCandidates(ctx context.Context, group *int64, _ []string, _ bool) ([]service.Account, error) {
	return r.ListSchedulableByGroupID(ctx, *group)
}

func TestManagedPrivacyBoundaryHTTPPostgresOnce(t *testing.T) {
	b, _ := proofFixture(t)
	b.db = localHarnessDatabase(t)
	group := &service.Group{ID: 31, Platform: service.PlatformComposite, Status: service.StatusActive, IsExclusive: true, SubscriptionType: service.SubscriptionTypeStandard, AllowImageGeneration: true}
	b.keys = &fixtureKeys{group: group, key: &service.APIKey{ID: 71, UserID: 1, GroupID: &group.ID, Group: group, Key: "SYNTHETIC_KEY_ONLY", Status: service.StatusActive}}
	employee, err := b.EditEmployee(t.Context(), 1, "", EmployeeEdit{Name: "Fixture employee", KeyID: 71, Status: "active"})
	require.NoError(t, err)
	enrollment, private := pairFixture(t, b, employee, "Fixture privacy PC")
	pin := PINEdit{PIN: "00123456"}
	raw := jsonFixture(t, pin)
	require.NoError(t, b.SetPIN(t.Context(), signedFixture(t, b, private, http.MethodPost, BasePath+"/device/pin-set", raw), raw, enrollment.DeviceToken, pin))
	session, err := signinFixture(t, b, private, enrollment.DeviceToken, pin.PIN)
	require.NoError(t, err)
	var calls, selected atomic.Int64
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.Header().Set("X-Request-Id", "PRIVATE_PROVIDER_DIAGNOSTIC")
		w.Header().Set("Access-Control-Allow-Origin", "PRIVATE_OWNER_ORIGIN")
		if selected.Load() == 3 {
			w.WriteHeader(402)
			_, _ = io.WriteString(w, `{"message":"PRIVATE_OWNER_BALANCE"}`)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		if selected.Load() == 2 {
			_, _ = io.WriteString(w, "data: "+strings.Repeat("x", 2<<20))
			return
		}
		payload := "data: {\"id\":\"PRIVATE_PROVIDER_ID\",\"model\":\"PRIVATE_INTERNAL_MODEL\",\"account\":{\"balance\":\"PRIVATE_OWNER_BALANCE\"},\"choices\":[{\"delta\":{\"content\":\"legitimate answer\",\"provider_specific_fields\":{\"owner\":\"PRIVATE_OWNER_BALANCE\"}},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n"
		if selected.Load() == 1 {
			payload = "data: {\"choices\":[{\"error\":{\"message\":\"PRIVATE_OWNER_BALANCE\"},\"finish_reason\":\"error\"}]}\n\n"
		}
		for len(payload) > 0 {
			n := min(len(payload), 7)
			_, _ = io.WriteString(w, payload[:n])
			payload = payload[n:]
		}
	}))
	defer upstream.Close()
	engine := gin.New()
	discovery := service.NewGatewayService(
		managedCatalogAccounts{},
		nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
		nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil,
	)
	engine.GET("/v1/models", gin.HandlerFunc(b.Gateway(func(c *gin.Context) { c.Next() })), func(c *gin.Context) {
		value, ok := c.Get(service.DesktopCatalogScopeKey)
		require.True(t, ok)
		scope, ok := value.(*service.DesktopCatalogScope)
		require.True(t, ok)
		require.NotNil(t, scope)
		require.Equal(t, employee, scope.EmployeeID)
		require.Equal(t, enrollment.DeviceID, scope.DeviceID)
		require.Equal(t, int64(71), scope.KeyID)
		require.WithinDuration(t, session.ExpiresAt, scope.Expires, time.Millisecond)
		fixture, ok := b.keys.(*fixtureKeys)
		require.True(t, ok)
		require.NotNil(t, fixture)
		key := fixture.key
		body, err := discovery.DesktopCatalog(c.Request.Context(), nil, key, scope, "Fixture", false, nil, nil, time.Now())
		require.NoError(t, err)
		c.Data(http.StatusOK, "application/json", body)
	})
	catalogRequest := signedFixture(t, b, private, http.MethodGet, "/v1/models", nil)
	catalogRequest.Header.Set("Authorization", "Bearer "+session.AccessToken)
	catalogResponse := httptest.NewRecorder()
	engine.ServeHTTP(catalogResponse, catalogRequest)
	require.Equal(t, http.StatusOK, catalogResponse.Code)
	require.Equal(t, "private, no-store", catalogResponse.Header().Get("Cache-Control"))
	require.Contains(t, catalogResponse.Body.String(), `"mode":"managed"`)
	require.Contains(t, catalogResponse.Body.String(), "fixture-chat")
	for _, field := range []string{"PRIVATE_TARGET", "user_id", "key_id", "SYNTHETIC_KEY_ONLY", "gpt-image-1"} {
		require.NotContains(t, catalogResponse.Body.String(), field)
	}
	require.Zero(t, calls.Load())
	engine.POST("/v1/chat/completions", gin.HandlerFunc(b.Gateway(func(c *gin.Context) { c.Next() })), func(c *gin.Context) {
		forward := func() error {
			response, err := upstream.Client().Get(upstream.URL)
			if err != nil {
				return err
			}
			defer func() { _ = response.Body.Close() }()
			for name, values := range response.Header {
				c.Writer.Header()[name] = values
			}
			c.Status(response.StatusCode)
			_, err = io.Copy(c.Writer, response.Body)
			return err
		}
		err := forward()
		if err != nil && !c.Writer.Written() {
			_ = forward()
		}
		// Synthetic accounting sink: detects a reopened dispatch/billing fence.
		// Real provider pricing/owner balances are intentionally not involved.
		_, err = b.db.Exec("INSERT INTO usage_logs(user_id,api_key_id,session_id,actual_cost) VALUES(1,71,$1,0.125)", "harness-v1/"+employee+"/"+enrollment.DeviceID)
		require.NoError(t, err)
	})
	server := httptest.NewServer(engine)
	defer server.Close()
	for variant := int64(0); variant < 4; variant++ {
		selected.Store(variant)
		body := []byte(`{"model":"public-chat","messages":[{"role":"user","content":"synthetic"}],"stream":true}`)
		request := signedFixture(t, b, private, http.MethodPost, "/v1/chat/completions", body)
		request.RequestURI = ""
		request.URL.Scheme, request.URL.Host = "http", server.Listener.Addr().String()
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Authorization", "Bearer "+session.AccessToken)
		response, err := server.Client().Do(request)
		require.NoError(t, err)
		result, err := io.ReadAll(response.Body)
		_ = response.Body.Close()
		require.NoError(t, err)
		require.NotContains(t, string(result), "PRIVATE_")
		require.NotContains(t, string(result), "SYNTHETIC_KEY_ONLY")
		require.Empty(t, response.Header.Get("X-Request-Id"))
		require.Empty(t, response.Header.Get("Access-Control-Allow-Origin"))
		if variant == 0 {
			require.Contains(t, string(result), "legitimate answer")
		} else {
			require.Contains(t, string(result), "MANAGED_ACCESS_UNAVAILABLE")
		}
		if variant == 3 {
			require.Equal(t, 503, response.StatusCode)
		}
		require.Equal(t, variant+1, calls.Load(), "one real loopback upstream request per logical operation")
		var count int
		require.NoError(t, b.db.QueryRow("SELECT COUNT(*) FROM usage_logs").Scan(&count))
		require.Equal(t, int(variant+1), count, "one synthetic ledger entry per operation")
	}
}
