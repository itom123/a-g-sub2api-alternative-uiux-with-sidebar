//go:build unit

package handler

import (
	"database/sql"
	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"testing"
)

func TestOpenClawFeatureMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, grant := range []string{"missing", "revoked", "approved", "database-error"} {
		t.Run(grant, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			require.NoError(t, err)
			defer db.Close()
			q := mock.ExpectQuery("SELECT self_service_enabled").WithArgs(int64(42))
			switch grant {
			case "missing":
				q.WillReturnError(sql.ErrNoRows)
			case "database-error":
				q.WillReturnError(sql.ErrConnDone)
			default:
				q.WillReturnRows(sqlmock.NewRows([]string{"self_service_enabled"}).AddRow(grant == "approved"))
			}
			h := NewOpenClawHandler(service.NewOpenClawService(db, nil))
			router := gin.New()
			router.Use(func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42}) })
			called := false
			router.POST("/business", h.RequireFeatureAccess, func(c *gin.Context) { called = true; c.Status(204) })
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest("POST", "/business", nil))
			require.Equal(t, grant == "approved", called)
			if grant == "approved" {
				require.Equal(t, 204, rec.Code)
			} else {
				require.GreaterOrEqual(t, rec.Code, 400)
			}
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}
