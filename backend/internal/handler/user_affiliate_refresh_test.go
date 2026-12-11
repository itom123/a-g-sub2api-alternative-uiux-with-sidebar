//go:build unit

package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type affiliateRefreshRepoStub struct {
	service.AffiliateRepository
	userIDs []int64
	err     error
}

func (r *affiliateRefreshRepoStub) ResetUserAffCode(_ context.Context, userID int64) (string, error) {
	r.userIDs = append(r.userIDs, userID)
	return "NEW234567ABC", r.err
}

func TestUserRefreshAffiliateCode(t *testing.T) {
	for _, tc := range []struct {
		name   string
		userID int64
		err    error
		status int
	}{
		{"own code only", 42, nil, http.StatusOK},
		{"unauthenticated", 0, nil, http.StatusUnauthorized},
		{"missing profile", 42, service.ErrUserNotFound, http.StatusNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &affiliateRefreshRepoStub{err: tc.err}
			h := &UserHandler{affiliateService: service.NewAffiliateService(repo, nil, nil, nil)}
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/user/aff/refresh?user_id=99", strings.NewReader(`{"user_id":99}`))
			c.Request.Header.Set("Content-Type", "application/json")
			if tc.userID > 0 {
				c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: tc.userID})
			}
			h.RefreshAffiliateCode(c)
			require.Equal(t, tc.status, w.Code)
			if tc.userID == 0 {
				require.Empty(t, repo.userIDs)
			} else {
				require.Equal(t, []int64{42}, repo.userIDs, "request must never choose another user's code")
			}
			if tc.status == http.StatusOK {
				require.JSONEq(t, `{"code":0,"message":"success","data":{"aff_code":"NEW234567ABC"}}`, w.Body.String())
			} else {
				require.NotContains(t, w.Body.String(), "NEW234567ABC")
			}
		})
	}
}
