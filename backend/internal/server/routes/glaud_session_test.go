//go:build unit

package routes

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/pquerna/otp/totp"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type glaudLoginFixture struct {
	service.UserRepository
	user     *service.User
	approved bool
	sent     []string
}

func (f *glaudLoginFixture) GetByEmail(_ context.Context, email string) (*service.User, error) {
	if email != f.user.Email {
		return nil, service.ErrUserNotFound
	}
	return f.user, nil
}
func (f *glaudLoginFixture) GetByID(_ context.Context, id int64) (*service.User, error) {
	if id != f.user.ID {
		return nil, service.ErrUserNotFound
	}
	return f.user, nil
}
func (f *glaudLoginFixture) Workspace(context.Context, int64) (string, error) {
	if !f.approved {
		return "", errors.New("not approved")
	}
	return "fixture", nil
}
func (f *glaudLoginFixture) EnqueueGlaudLoginCode(_ string, code string) error {
	f.sent = append(f.sent, code)
	return nil
}

type glaudAuthSecrets struct{}

func (glaudAuthSecrets) Encrypt(s string) (string, error) { return s, nil }
func (glaudAuthSecrets) Decrypt(s string) (string, error) { return s, nil }

func TestGlaudAccountSessions(t *testing.T) {
	gin.SetMode(gin.TestMode)
	t.Setenv("GLAUD_ENABLED", "true")
	mr := miniredis.RunT(t)
	cache := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { cache.Close() })
	f := &glaudLoginFixture{user: &service.User{ID: 29, Email: "member@example.test", Role: service.RoleUser, Status: service.StatusActive}}
	require.NoError(t, f.user.SetPassword("member-secret"))
	cfg := &config.Config{JWT: config.JWTConfig{Secret: "only-a-fixture", ExpireHour: 1, RefreshTokenExpireDays: 7}}
	auth := service.NewAuthService(nil, f, nil, repository.NewRefreshTokenCache(cache), cfg, nil, nil, nil, nil, nil, nil, nil, nil)
	otp := service.NewTotpService(f, glaudAuthSecrets{}, repository.NewTotpCache(cache), nil, nil, nil)
	authHandler := handler.NewAuthHandler(cfg, auth, nil, nil, nil, nil, otp, nil)
	h := handler.NewGlaudSessionHandler(f, authHandler, f, f, repository.NewGlaudSessionCache(cache))
	call := func(method gin.HandlerFunc, body string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest("POST", "/fixture", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		method(c)
		return rec
	}
	start := func() { require.Equal(t, 200, call(h.StartLogin, `{"email":"member@example.test"}`).Code) }
	finish := func(code string) *httptest.ResponseRecorder {
		return call(h.FinishLogin, `{"email":"member@example.test","code":"`+code+`"}`)
	}
	start()
	require.Empty(t, f.sent)
	f.approved = true
	mr.FastForward(time.Minute)
	start()
	start()
	require.Len(t, f.sent, 1)
	for i := 0; i < 5; i++ {
		wrong := "000000"
		if wrong == f.sent[0] {
			wrong = "000001"
		}
		require.Equal(t, 401, finish(wrong).Code)
	}
	require.Equal(t, 401, finish(f.sent[0]).Code)
	mr.FastForward(time.Minute)
	start()
	mr.FastForward(11 * time.Minute)
	require.Equal(t, 401, finish(f.sent[1]).Code)
	start()
	res := finish(f.sent[2])
	require.Equal(t, 200, res.Code, res.Body.String())
	var session struct{ Data handler.AuthResponse }
	require.NoError(t, json.Unmarshal(res.Body.Bytes(), &session))
	require.NotEmpty(t, session.Data.RefreshToken)
	require.Equal(t, 401, finish(f.sent[2]).Code)
	claims, err := auth.ValidateToken(session.Data.AccessToken)
	require.NoError(t, err)
	active, err := auth.HasActiveBrowserSession(t.Context(), 29, claims.SessionID)
	require.NoError(t, err)
	require.True(t, active)
	require.NoError(t, auth.RevokeRefreshToken(t.Context(), session.Data.RefreshToken))
	active, err = auth.HasActiveBrowserSession(t.Context(), 29, claims.SessionID)
	require.NoError(t, err)
	require.False(t, active)

	otpKey, err := totp.Generate(totp.GenerateOpts{Issuer: "fixture", AccountName: f.user.Email})
	require.NoError(t, err)
	secret := otpKey.Secret()
	f.user.TotpEnabled = true
	f.user.TotpSecretEncrypted = &secret
	mr.FastForward(time.Minute)
	start()
	mfa := finish(f.sent[3])
	require.Equal(t, 200, mfa.Code)
	var challenge struct{ Data handler.TotpLoginResponse }
	require.NoError(t, json.Unmarshal(mfa.Body.Bytes(), &challenge))
	require.True(t, challenge.Data.Requires2FA)
	otpCode, err := totp.GenerateCode(secret, time.Now())
	require.NoError(t, err)
	body := `{"temp_token":"` + challenge.Data.TempToken + `","totp_code":"` + otpCode + `"}`
	f.approved = false
	require.Equal(t, 401, call(h.FinishLoginMFA, body).Code)
	f.approved = true
	require.Equal(t, 200, call(h.FinishLoginMFA, body).Code)
	require.Equal(t, 401, call(h.FinishLoginMFA, body).Code)
	f.user.Role = service.RoleAdmin
	mr.FastForward(time.Minute)
	start()
	require.Len(t, f.sent, 5)
	adminChallenge := finish(f.sent[4])
	require.NoError(t, json.Unmarshal(adminChallenge.Body.Bytes(), &challenge))
	require.True(t, challenge.Data.RequiresPassword)
	proofBody := map[string]string{"temp_token": challenge.Data.TempToken, "totp_code": otpCode}
	raw, err := json.Marshal(proofBody)
	require.NoError(t, err)
	require.Equal(t, 403, call(h.FinishLoginMFA, string(raw)).Code)
	proofBody["password"] = "member-secret"
	raw, err = json.Marshal(proofBody)
	require.NoError(t, err)
	require.Equal(t, 200, call(h.FinishLoginMFA, string(raw)).Code)

	admin := func(method gin.HandlerFunc, sid, authMethod, body string) int {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest("POST", "/admin/glaud", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 29})
		c.Set("auth_method", authMethod)
		c.Set(middleware.ContextKeySessionID, sid)
		method(c)
		return rec.Code
	}
	proof := `{"password":"member-secret","code":"` + otpCode + `"}`
	require.Equal(t, 403, admin(h.RequireAdminVerification, "session-a", "jwt", ""))
	require.Equal(t, 403, admin(h.VerifyAdmin, "session-a", "admin_api_key", proof))
	require.Equal(t, 403, admin(h.VerifyAdmin, "session-a", "jwt", strings.Replace(proof, "member-secret", "incorrect", 1)))
	require.Equal(t, 200, admin(h.VerifyAdmin, "session-a", "jwt", proof))
	require.Equal(t, 200, admin(h.RequireAdminVerification, "session-a", "jwt", ""))
	require.Equal(t, 403, admin(h.RequireAdminVerification, "session-b", "jwt", ""))
	require.Equal(t, 403, admin(h.VerifyAdmin, "session-b", "jwt", proof))
	mr.FastForward(service.StepUpGrantTTL)
	require.Equal(t, 403, admin(h.RequireAdminVerification, "session-a", "jwt", ""))
}
