package routes

import (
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

func TestHarnessOwnerRoutesAcceptOrdinaryJWTAndRejectStaleOwner(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv("HARNESS_MANAGED_GROUP_ID", "31")
	t.Setenv("HARNESS_MANAGED_PIN_PEPPER", strings.Repeat("synthetic-test-", 3))
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	cache := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: cache.Addr()})
	defer func() { _ = client.Close() }()
	broker := harness.New(db, client, &service.APIKeyService{}, nil)
	next := func(c *gin.Context) { c.Next() }
	// JWTAuth deliberately mirrors the real user middleware: no auth_method is set.
	jwt := middleware.JWTAuthMiddleware(func(c *gin.Context) {
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7})
		c.Set(string(middleware.ContextKeyUserRole), service.RoleUser)
		c.Next()
	})
	router := gin.New()
	RegisterManagedHarnessRoutes(router.Group("/api/v1"), broker, jwt, middleware.AuditLogMiddleware(next), middleware.StepUpAuthMiddleware(next), nil, nil, middleware.APIKeyAuthMiddleware(next), nil)
	mock.ExpectExec("UPDATE harness_requests").WithArgs(int64(7)).WillReturnError(errors.New("fixture database unavailable"))
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, harness.BasePath+"/owner/state", nil))
	require.Equal(t, 503, rec.Code, "a regular authenticated customer reaches their own broker, not an admin/owner denial")
	require.NotContains(t, rec.Body.String(), "fixture database unavailable")
	rec = httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, harness.BasePath+"/owner/invitations", strings.NewReader("{}"))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Harness-Owner", "8")
	router.ServeHTTP(rec, request)
	require.Equal(t, 403, rec.Code)
	require.NoError(t, mock.ExpectationsWereMet())
}
