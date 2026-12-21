package harness

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type imageCatalogAccounts struct {
	service.AccountRepository
	accounts []service.Account
}

func (r *imageCatalogAccounts) ListSchedulableByGroupID(context.Context, int64) ([]service.Account, error) {
	return r.accounts, nil
}
func (r *imageCatalogAccounts) ListModelAvailabilityCandidates(context.Context, *int64, []string, bool) ([]service.Account, error) {
	return r.accounts, nil
}

type imageCatalogRoutes struct {
	service.CompositeModelRouteRepository
	routes []service.CompositeModelRoute
}

func (r *imageCatalogRoutes) ListByGroup(context.Context, int64, bool) ([]service.CompositeModelRoute, error) {
	return r.routes, nil
}

// Exercises the actual shared catalog behind the signed managed HTTP boundary,
// not a mock list. It creates its own PostgreSQL/miniredis and no upstream client.
func TestManagedImageCatalogueIsolatedPostgres(t *testing.T) {
	b, _ := proofFixture(t)
	b.db = localHarnessDatabase(t)
	group := &service.Group{ID: 31, Platform: service.PlatformComposite, Status: service.StatusActive, IsExclusive: true, SubscriptionType: service.SubscriptionTypeStandard, AllowImageGeneration: true}
	b.keys = &fixtureKeys{group: group, key: &service.APIKey{ID: 71, UserID: 1, GroupID: &group.ID, Group: group, Key: "SYNTHETIC_KEY_ONLY", Status: service.StatusActive}}
	edit := EmployeeEdit{Name: "Fixture employee", KeyID: 71, Status: "active", Images: true}
	employee, err := b.EditEmployee(t.Context(), 1, "", edit)
	require.NoError(t, err)
	enrollment, private := pairFixture(t, b, employee, "Fixture image PC")
	pin := PINEdit{PIN: "00123456"}
	raw := jsonFixture(t, pin)
	require.NoError(t, b.SetPIN(t.Context(), signedFixture(t, b, private, http.MethodPost, BasePath+"/device/pin-set", raw), raw, enrollment.DeviceToken, pin))
	session, err := signinFixture(t, b, private, enrollment.DeviceToken, pin.PIN)
	require.NoError(t, err)
	accounts := &imageCatalogAccounts{accounts: []service.Account{{Platform: service.PlatformOpenAI, Type: service.AccountTypeAPIKey, Credentials: map[string]any{"model_mapping": map[string]any{
		"studio-picture": "gpt-image-2", "studio-*": "gpt-image-2", "gpt-image-2": "gpt-image-2", "gpt-ag-fixture": "gpt-ag-fixture",
	}}}}}
	routes := &imageCatalogRoutes{routes: []service.CompositeModelRoute{{Enabled: true, MatchType: service.CompositeRouteMatchExact, Endpoint: service.CompositeRouteEndpointImages, PublicModel: "poster-studio", TargetPlatform: service.PlatformOpenAI, UpstreamModel: "gpt-image-2"}}}
	catalog := service.NewGatewayService(
		accounts, nil, nil, nil, nil, nil, nil, nil, &config.Config{},
		nil, nil, nil, nil, nil, nil, nil, nil,
		nil, nil, nil, nil, nil, nil, nil, nil, service.NewCompositeRouteResolver(routes), nil, nil,
	)
	engine := gin.New()
	engine.GET(BasePath+"/device/:operation", func(c *gin.Context) { b.DeviceHTTP(c, catalog) })
	models := func() *httptest.ResponseRecorder {
		request := signedFixture(t, b, private, http.MethodGet, BasePath+"/device/models", nil)
		request.Header.Set("Authorization", "Bearer "+session.AccessToken)
		response := httptest.NewRecorder()
		engine.ServeHTTP(response, request)
		return response
	}
	assertModels := func(images []string) {
		t.Helper()
		response := models()
		require.Equal(t, http.StatusOK, response.Code, response.Body.String())
		var body struct {
			Chat   []string `json:"chat_models"`
			Images []string `json:"image_models"`
		}
		require.NoError(t, json.Unmarshal(response.Body.Bytes(), &body))
		require.Equal(t, []string{"gpt-ag-fixture"}, body.Chat)
		require.Equal(t, images, body.Images)
		for _, forbidden := range []string{"studio-picture", "studio-*", "SYNTHETIC_KEY_ONLY"} {
			require.NotContains(t, response.Body.String(), forbidden)
		}
	}
	assertModels([]string{"gpt-image-2", "poster-studio"})
	routes.routes[0].Endpoint = service.CompositeRouteEndpointAny
	assertModels([]string{"gpt-image-2", "poster-studio"})
	routes.routes = nil
	assertModels([]string{"gpt-image-2"})
	group.AllowImageGeneration = false
	assertModels([]string{})
	group.AllowImageGeneration = true
	assertModels([]string{"gpt-image-2"})
	edit.Images = false
	record, err := b.employee(t.Context(), b.db, employee, 1, false)
	require.NoError(t, err)
	edit.Version = record.Version
	_, err = b.EditEmployee(t.Context(), 1, employee, edit)
	require.NoError(t, err)
	assertModels([]string{})
	edit.Images = true
	edit.Version++
	_, err = b.EditEmployee(t.Context(), 1, employee, edit)
	require.NoError(t, err)
	response := models()
	require.Equal(t, http.StatusUnauthorized, response.Code)
	require.Contains(t, response.Body.String(), string(SessionExpired))
	_, err = signinFixture(t, b, private, enrollment.DeviceToken, pin.PIN)
	require.ErrorIs(t, err, Reauthorize, "adding image scope requires pairing again")
}
