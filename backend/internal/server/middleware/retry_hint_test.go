//go:build unit

package middleware

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOriginAuthRetryHintsAreBranchSpecificForBothGrammars(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, google := range []bool{false, true} {
		for _, tc := range []struct {
			name       string
			change     func(*service.APIKey, *config.Config)
			err        error
			credential string
			status     int
			stop       bool
			path       string
		}{
			{name: "missing", credential: "", status: 401},
			{name: "oversized", credential: strings.Repeat("a", service.MaxAPIKeyCredentialBytes+1), status: 401},
			{name: "not found", credential: "synthetic", err: service.ErrAPIKeyNotFound, status: 401},
			{name: "disabled", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { k.Status = service.StatusAPIKeyDisabled }, status: 401},
			{name: "unknown status", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { k.Status = "unknown-internal" }, status: 401},
			{name: "expired status", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { k.Status = service.StatusAPIKeyExpired }, status: 403},
			{name: "expired comparison", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { past := time.Now().Add(-time.Hour); k.ExpiresAt = &past }, status: 403},
			{name: "total comparison", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { k.Quota = 1; k.QuotaUsed = 1 }, status: 429, stop: true},
			{name: "total status and comparison", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) {
				k.Status = service.StatusAPIKeyQuotaExhausted
				k.Quota = 1
				k.QuotaUsed = 1
			}, status: 429, stop: true},
			{name: "stale quota status alone", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { k.Status = service.StatusAPIKeyQuotaExhausted }, status: 429},
			{name: "final balance", credential: "synthetic", change: func(k *service.APIKey, _ *config.Config) { k.User.Balance = 0 }, status: 403},
			{name: "simple balance bypass", credential: "synthetic", change: func(k *service.APIKey, cfg *config.Config) { k.User.Balance = 0; cfg.RunMode = config.RunModeSimple }, status: 200},
			{name: "simple quota bypass", credential: "synthetic", change: func(k *service.APIKey, cfg *config.Config) {
				k.Quota = 1
				k.QuotaUsed = 1
				cfg.RunMode = config.RunModeSimple
			}, status: 200},
			{name: "auth overload", credential: "synthetic", err: service.ErrAPIKeyAuthOverloaded, status: 503},
			{name: "lookup failure", credential: "synthetic", err: errors.New("synthetic database unavailable"), status: 500},
			{name: "valid", credential: "synthetic", status: 200},
			{name: "deprecated query", credential: "", path: "/t?api_key=synthetic", status: 400},
		} {
			t.Run(tc.name+map[bool]string{false: "/native", true: "/google"}[google], func(t *testing.T) {
				groupID := int64(1)
				key := &service.APIKey{ID: 1, UserID: 1, Key: "synthetic", Status: service.StatusAPIKeyActive, GroupID: &groupID,
					User:  &service.User{ID: 1, Status: service.StatusActive, Balance: 100},
					Group: &service.Group{ID: 1, Status: service.StatusActive, Platform: service.PlatformAnthropic, SubscriptionType: service.SubscriptionTypeStandard}}
				cfg := &config.Config{RunMode: config.RunModeStandard}
				if tc.change != nil {
					tc.change(key, cfg)
				}
				repo := &stubApiKeyRepo{getByKey: func(context.Context, string) (*service.APIKey, error) { return key, tc.err }}
				svc := service.NewAPIKeyService(repo, nil, nil, nil, nil, nil, cfg)
				router := gin.New()
				if google {
					router.Use(APIKeyAuthWithSubscriptionGoogle(svc, nil, cfg))
				} else {
					router.Use(gin.HandlerFunc(NewAPIKeyAuthMiddleware(svc, nil, cfg)))
				}
				router.GET("/t", func(c *gin.Context) { c.JSON(200, gin.H{"ok": true}) })
				path := tc.path
				if path == "" {
					path = "/t"
				}
				req := httptest.NewRequest(http.MethodGet, path, nil)
				if tc.credential != "" {
					req.Header.Set("Authorization", "Bearer "+tc.credential)
				}
				w := httptest.NewRecorder()
				router.ServeHTTP(w, req)
				require.Equal(t, tc.status, w.Code, w.Body.String())
				want := ""
				if tc.stop {
					want = "false"
				}
				require.Equal(t, want, w.Header().Get("x-should-retry"))
				require.Empty(t, w.Header().Get("retry-after-ms"))
				require.True(t, json.Valid(w.Body.Bytes()))
				require.NotContains(t, w.Body.String(), `"retryable"`)
				require.NotContains(t, w.Body.String(), `"phase"`)
			})
		}
	}
}

func TestOriginAllowlistRetryHintPreservesAllFourNativeGrammars(t *testing.T) {
	for _, path := range []string{"/v1/messages", "/v1/chat/completions", "/v1/responses", "/v1beta/models/*modelAction"} {
		for _, blocked := range []bool{false, true} {
			router := gin.New()
			key := allowlistAPIKey(blocked, "allowed")
			router.Use(func(c *gin.Context) { c.Set(string(ContextKeyAPIKey), key); c.Next() })
			router.Use(GroupModelAllowlist())
			router.POST(path, func(c *gin.Context) { c.String(200, "synthetic-ok") })
			url := strings.Replace(path, "*modelAction", "blocked:generateContent", 1)
			req := httptest.NewRequest("POST", url, strings.NewReader(`{"model":"blocked"}`))
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			if blocked {
				require.Equal(t, 404, w.Code, w.Body.String())
				require.Empty(t, w.Header().Get("x-should-retry"))
				require.True(t, json.Valid(w.Body.Bytes()))
			} else {
				require.Equal(t, 200, w.Code)
				require.Equal(t, "synthetic-ok", w.Body.String())
				require.Empty(t, w.Header().Get("x-should-retry"))
			}
		}
	}
}

func TestAuthDailyQuotaStopsButRollingSubscriptionWindowsKeepRetries(t *testing.T) {
	for _, google := range []bool{false, true} {
		for _, window := range []string{"daily", "weekly", "monthly"} {
			t.Run(window+map[bool]string{false: "/native", true: "/google"}[google], func(t *testing.T) {
				now, limit := time.Now(), 1.0
				group := &service.Group{ID: 77, Name: "synthetic-sub", Status: service.StatusActive,
					Platform: service.PlatformAnthropic, Hydrated: true, SubscriptionType: service.SubscriptionTypeSubscription}
				sub := &service.UserSubscription{ID: 601, UserID: 999, GroupID: group.ID,
					Status: service.SubscriptionStatusActive, ExpiresAt: now.Add(24 * time.Hour),
					DailyWindowStart: &now, WeeklyWindowStart: &now, MonthlyWindowStart: &now}
				switch window {
				case "daily":
					group.DailyLimitUSD, sub.DailyUsageUSD = &limit, limit
				case "weekly":
					group.WeeklyLimitUSD, sub.WeeklyUsageUSD = &limit, limit
				case "monthly":
					group.MonthlyLimitUSD, sub.MonthlyUsageUSD = &limit, limit
				}
				key := &service.APIKey{ID: 501, UserID: 999, Key: "synthetic", Status: service.StatusAPIKeyActive,
					GroupID: &group.ID, Group: group, User: &service.User{ID: 999, Role: service.RoleUser, Status: service.StatusActive, Balance: 10}}
				cfg := &config.Config{RunMode: config.RunModeStandard}
				svc := service.NewAPIKeyService(&stubApiKeyRepo{getByKey: func(context.Context, string) (*service.APIKey, error) { return key, nil }}, nil, nil, nil, nil, nil, cfg)
				subs := service.NewSubscriptionService(nil, fakeGoogleSubscriptionRepo{
					getActive: func(context.Context, int64, int64) (*service.UserSubscription, error) {
						clone := *sub
						return &clone, nil
					},
					updateStatus:   func(context.Context, int64, string) error { return nil },
					activateWindow: func(context.Context, int64, time.Time, time.Time) error { return nil },
					resetDaily:     func(context.Context, int64, time.Time) error { return nil },
					resetWeekly:    func(context.Context, int64, time.Time) error { return nil },
					resetMonthly:   func(context.Context, int64, time.Time) error { return nil },
				}, nil, nil, cfg)
				t.Cleanup(subs.Stop)
				r := gin.New()
				if google {
					r.Use(APIKeyAuthWithSubscriptionGoogle(svc, subs, cfg))
				} else {
					r.Use(gin.HandlerFunc(NewAPIKeyAuthMiddleware(svc, subs, cfg)))
				}
				r.GET("/t", func(c *gin.Context) { c.String(200, "unexpected admission") })
				req := httptest.NewRequest("GET", "/t", nil)
				req.Header.Set("Authorization", "Bearer synthetic")
				w := httptest.NewRecorder()
				r.ServeHTTP(w, req)
				require.Equal(t, 429, w.Code, w.Body.String())
				want := ""
				if window == "daily" {
					want = "false"
				}
				require.Equal(t, want, w.Header().Get("x-should-retry"))
				require.Empty(t, w.Header().Get("retry-after-ms"))
			})
		}
	}
}
