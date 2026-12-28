package routes

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/harness"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type harnessRouteKeys struct {
	harness.Keys
	exclusive bool
	checks    int
}

func (k *harnessRouteKeys) DesktopIdentity(_ context.Context, _ int64, gid int64) (int64, string, *service.Group, error) {
	k.checks++
	return 0, "", &service.Group{ID: gid, Status: service.StatusActive, Platform: service.PlatformComposite,
		IsExclusive: k.exclusive, SubscriptionType: service.SubscriptionTypeStandard}, nil
}

func TestHarnessOwnerRoutesRequirePrivateAdmissionBeforeExpiryAndStepUp(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv("HARNESS_MANAGED_GROUP_ID", "31")
	t.Setenv("HARNESS_MANAGED_PIN_PEPPER", strings.Repeat("synthetic-test-", 3))
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	cache := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: cache.Addr()})
	defer func() { _ = client.Close() }()
	t.Setenv("HARNESS_MANAGED_OWNER_IDS", "7")
	mock.ExpectExec("INSERT INTO harness_access_applications").WithArgs(int64(7)).WillReturnResult(sqlmock.NewResult(0, 1))
	keys := &harnessRouteKeys{}
	broker := harness.New(db, client, keys, nil)
	require.True(t, broker.Enabled())
	uid := int64(8)
	expectApproval := func(approved bool) {
		mock.ExpectQuery("JOIN harness_access_applications").WithArgs(uid).
			WillReturnRows(sqlmock.NewRows([]string{"approved"}).AddRow(approved))
	}
	stepUps := 0
	step := func(c *gin.Context) {
		stepUps++
		c.Next()
	}
	next := func(c *gin.Context) { c.Next() }
	// JWTAuth deliberately mirrors the real user middleware: no auth_method is set.
	jwt := middleware.JWTAuthMiddleware(func(c *gin.Context) {
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: uid})
		c.Set(string(middleware.ContextKeyUserRole), service.RoleUser)
		c.Next()
	})
	router := gin.New()
	RegisterManagedHarnessRoutes(router.Group("/api/v1"), broker, jwt, middleware.AuditLogMiddleware(next), middleware.StepUpAuthMiddleware(step), nil, nil, middleware.APIKeyAuthMiddleware(next), nil)
	get := func(path string, bindings ...string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, harness.BasePath+path, nil)
		for _, binding := range bindings {
			req.Header.Add("X-Harness-Owner", binding)
		}
		router.ServeHTTP(rec, req)
		return rec
	}
	post := func(owner string) int {
		rec := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, harness.BasePath+"/owner/invitations", strings.NewReader("{"))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("X-Harness-Owner", owner)
		router.ServeHTTP(rec, request)
		return rec.Code
	}
	expectApproval(false)
	require.Equal(t, 403, get("/owner/state").Code)
	expectApproval(false)
	require.Equal(t, 403, get("/owner/requests").Code)
	expectApproval(false)
	require.Equal(t, 403, post("8"))
	require.Zero(t, keys.checks)
	uid = 7
	mock.ExpectQuery("JOIN harness_access_applications").WithArgs(uid).WillReturnError(errors.New("approval unavailable"))
	require.Equal(t, 403, post("7"), "a configured owner still needs a current approval")
	require.Zero(t, keys.checks)
	expectApproval(true)
	require.Equal(t, 403, get("/owner/requests").Code, "public group is insufficient")
	expectApproval(true)
	require.Equal(t, 403, post("7"))
	require.Equal(t, 2, keys.checks)
	keys.exclusive = true
	before := keys.checks
	require.Equal(t, 403, get("/owner/state", "8").Code)
	require.Equal(t, 403, get("/owner/requests", "").Code)
	require.Equal(t, 403, get("/owner/requests", "7", "8").Code)
	require.Equal(t, before, keys.checks)
	require.Equal(t, 403, post("8"))
	require.Zero(t, stepUps)
	expectApproval(true)
	mock.ExpectExec("UPDATE harness_requests").WithArgs(uid).WillReturnError(errors.New("fixture database unavailable"))
	rec := get("/owner/state")
	require.Equal(t, 503, rec.Code)
	require.NotContains(t, rec.Body.String(), "fixture database unavailable")
	expectApproval(true)
	mock.ExpectExec("UPDATE harness_requests").WithArgs(uid).WillReturnError(errors.New("fixture database unavailable"))
	require.Equal(t, 503, get("/owner/requests", "7").Code)
	expectApproval(true)
	require.Equal(t, 400, post("7"))
	require.Equal(t, 1, stepUps)
	require.NoError(t, mock.ExpectationsWereMet())
}
