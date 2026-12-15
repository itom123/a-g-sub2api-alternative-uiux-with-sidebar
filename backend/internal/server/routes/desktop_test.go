package routes

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/desktop"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	panel "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestDesktopRegisteredSignedAndReceiptCapabilities(t *testing.T) {
	t.Setenv("DESKTOP_DELIVERY_V1_ENABLED", "1")
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	mock.MatchExpectationsInOrder(false)
	// Store startup and the descriptor independently require the receipt table.
	for range 2 {
		mock.ExpectQuery("SELECT to_regclass").WillReturnRows(sqlmock.NewRows([]string{"ready"}).AddRow(true))
	}
	mock.ExpectQuery("SELECT id FROM desktop_delivery_receipts").WillReturnRows(sqlmock.NewRows([]string{"id"}))
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	store := desktop.ProvideDeliveryStore(client)
	cache := redis.NewClient(&redis.Options{Addr: miniredis.RunT(t).Addr(), MaxRetries: -1})
	t.Cleanup(func() { _ = cache.Close() })
	t.Cleanup(store.Stop)
	keys := service.NewAPIKeyService(repository.NewAPIKeyRepository(client, db), nil, nil, nil, nil, nil, &config.Config{})
	r := gin.New()
	deny := func(c *gin.Context) { c.AbortWithStatus(http.StatusForbidden) }
	RegisterDesktopRoutes(r.Group("/api/v1"), cache, keys, deny, deny, nil,
		panel.NewPanelRateLimiter(cache, nil), deny, nil, desktop.NewDevices(db), store)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/desktop/capabilities", nil))
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Header().Get("Cache-Control"), "no-store")
	require.JSONEq(t, `{"version":1,"pkce":"S256","wallets":true,"image_generation":true,
 "device_keys":true,"delivery_receipts_v1":true,"delivery_ack_timeout_seconds":300}`, w.Body.String())
	require.Eventually(t, func() bool { return mock.ExpectationsWereMet() == nil }, time.Second, 10*time.Millisecond)
	for _, path := range []string{"/device", "/delivery/v1/ack"} {
		method := http.MethodGet
		if path != "/device" {
			method = http.MethodPost
		}
		w = httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(method, "/api/v1/desktop"+path, nil))
		require.Contains(t, []int{400, 401}, w.Code)
		require.Contains(t, w.Header().Get("Cache-Control"), "no-store")
	}
}

func TestDesktopRegisteredCapabilitiesAndGateway(t *testing.T) {
	db := redis.NewClient(&redis.Options{Addr: miniredis.RunT(t).Addr(), MaxRetries: -1})
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	r := gin.New()
	var jwtCalls, gatewayCalls int
	jwt := func(c *gin.Context) {
		jwtCalls++
		c.AbortWithStatus(http.StatusUnauthorized)
	}
	audit := func(c *gin.Context) { t.Fatal("unauthenticated request reached audit") }
	legacy := func(c *gin.Context) {
		gatewayCalls++
		require.False(t, desktop.IsDeviceRequest(c))
		require.True(t, c.GetHeader("Authorization") == "Bearer ordinary" || c.GetHeader("X-Api-Key") == "ordinary")
		c.AbortWithStatus(http.StatusPaymentRequired)
	}
	gateway := RegisterDesktopRoutes(r.Group("/api/v1"), db, &service.APIKeyService{}, jwt, audit,
		nil, panel.NewPanelRateLimiter(db, nil), legacy, nil, nil, nil)
	r.GET("/v1/models", gin.HandlerFunc(gateway), func(c *gin.Context) { t.Fatal("request bypassed key middleware") })
	for _, tc := range []struct {
		method, path, header, value string
		status                      int
	}{
		{"GET", "/api/v1/desktop/capabilities", "", "", 200},
		{"POST", "/api/v1/desktop/catalog", "Authorization", "Bearer ordinary", 401},
		{"POST", "/api/v1/desktop/authorize", "Authorization", "Bearer ordinary", 401},
		{"POST", "/api/v1/desktop/token", "", "", 400},
		{"POST", "/api/v1/desktop/revoke", "", "", 204},
		{"GET", "/v1/models", "Authorization", "Bearer ordinary", 402},
		{"GET", "/v1/models", "X-Api-Key", "ordinary", 402},
		{"GET", "/v1/models", "Authorization", "Bearer agd1.invalid", 401},
	} {
		var body io.Reader
		if tc.method == http.MethodPost {
			body = strings.NewReader("{}")
		}
		req := httptest.NewRequest(tc.method, tc.path, body)
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if tc.header != "" {
			req.Header.Set(tc.header, tc.value)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, tc.status, w.Code, tc.path)
		if strings.HasPrefix(tc.path, "/api/v1/desktop/") {
			require.Contains(t, w.Header().Get("Cache-Control"), "no-store", tc.path)
		}
		if tc.status == 200 {
			require.JSONEq(t, `{"version":1,"pkce":"S256","wallets":true,"image_generation":true}`, w.Body.String())
		}
	}
	// A body on a desktop models GET is rejected before bearer validation.
	malformed := httptest.NewRequest(http.MethodGet, "/v1/models", strings.NewReader("{}"))
	malformed.Header.Set("Content-Type", "application/json")
	malformed.Header.Set("Authorization", "Bearer agd1.invalid")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, malformed)
	require.Equal(t, http.StatusBadRequest, w.Code)
	require.Contains(t, w.Body.String(), "DESKTOP_INVALID_REQUEST")
	require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	require.Equal(t, 2, jwtCalls)
	require.Equal(t, 2, gatewayCalls)
}
