package handler

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/handler/dto"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// GlaudSessionHandler shares AG's token issuer and account lifecycle. Its email
// challenges and administrative grants have independent purposes and lifetimes.
type GlaudSessionHandler struct {
	grants glaudMembershipReader
	auth   *AuthHandler
	users  service.UserRepository
	mail   glaudLoginMailer
	cache  service.GlaudSessionCache
}
type glaudMembershipReader interface {
	Workspace(context.Context, int64) (string, error)
}
type glaudLoginMailer interface {
	EnqueueGlaudLoginCode(string, string) error
}

func NewGlaudSessionHandler(grants glaudMembershipReader, auth *AuthHandler, users service.UserRepository, mail glaudLoginMailer, cache service.GlaudSessionCache) *GlaudSessionHandler {
	return &GlaudSessionHandler{grants: grants, auth: auth, users: users, mail: mail, cache: cache}
}

func ProvideGlaudSessionHandler(grants *service.GlaudService, auth *AuthHandler, users service.UserRepository, mail *service.EmailQueueService, cache service.GlaudSessionCache) *GlaudSessionHandler {
	return NewGlaudSessionHandler(grants, auth, users, mail, cache)
}

const glaudCodeTTL = 10 * time.Minute

func (h *GlaudSessionHandler) digest(purpose, value string) string {
	mac := hmac.New(sha256.New, []byte(h.auth.cfg.JWT.Secret))
	fmt.Fprintf(mac, "ag:glaud:%s\x00%s", purpose, value)
	return hex.EncodeToString(mac.Sum(nil))
}

func (h *GlaudSessionHandler) loginMember(ctx context.Context, email string) *service.User {
	user, err := h.users.GetByEmail(ctx, email)
	if err != nil || user == nil || !user.IsActive() || user.DeletedAt != nil || (user.IsAdmin() && !user.TotpEnabled) || !strings.EqualFold(user.Email, email) {
		return nil
	}
	if _, err = h.grants.Workspace(ctx, user.ID); err != nil || h.auth.ensureBackendModeAllowsUser(ctx, user) != nil {
		return nil
	}
	return user
}

func (h *GlaudSessionHandler) codeDigest(user *service.User, code string) string {
	return h.digest("login", fmt.Sprintf("%d\x00%s\x00%s\x00%s", user.ID, strings.ToLower(user.Email), user.PasswordHash, code))
}

func (h *GlaudSessionHandler) StartLogin(c *gin.Context) {
	var req SendVerifyCodeRequest
	if !service.GlaudEnabled() {
		response.NotFound(c, "Email sign-in unavailable")
		return
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Enter a valid email address")
		return
	}
	ctx := c.Request.Context()
	if err := h.auth.authService.VerifyCaptcha(ctx, captchaProof(req.TurnstileToken, req.TencentCaptchaTicket, req.TencentCaptchaRandstr), ip.GetClientIP(c)); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	key := "glaud:login:" + h.digest("address", email)
	fresh, err := h.cache.Claim(ctx, key+":cooldown", time.Minute)
	if err != nil {
		response.Error(c, 503, "Email sign-in unavailable")
		return
	}
	if fresh {
		if user := h.loginMember(ctx, email); user != nil {
			code, err := service.GenerateEmailCode()
			if err != nil {
				response.Error(c, 503, "Email sign-in unavailable")
				return
			}
			if err = h.cache.StoreCode(ctx, key, h.codeDigest(user, code), glaudCodeTTL); err != nil {
				response.Error(c, 503, "Email sign-in unavailable")
				return
			}
			if err = h.mail.EnqueueGlaudLoginCode(user.Email, code); err != nil {
				// Clear this challenge only if it still belongs to this send.
				_, _ = h.cache.ConsumeCode(ctx, key, h.codeDigest(user, code))
				response.Error(c, 503, "Email sign-in unavailable")
				return
			}
		}
	}
	response.Success(c, gin.H{"countdown": 60})
}

func (h *GlaudSessionHandler) FinishLogin(c *gin.Context) {
	if !service.GlaudEnabled() {
		response.NotFound(c, "Email sign-in unavailable")
		return
	}
	var req struct {
		Email string `json:"email" binding:"required,email,max=254"`
		Code  string `json:"code" binding:"required,len=6,numeric"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Enter the six-digit email code")
		return
	}
	ctx := c.Request.Context()
	email := strings.ToLower(strings.TrimSpace(req.Email))
	user := h.loginMember(ctx, email)
	if user == nil {
		response.Unauthorized(c, "Invalid or expired email code")
		return
	}
	key := "glaud:login:" + h.digest("address", email)
	ok, err := h.cache.ConsumeCode(ctx, key, h.codeDigest(user, req.Code))
	if err != nil {
		response.Error(c, 503, "Email sign-in unavailable")
		return
	}
	if !ok {
		response.Unauthorized(c, "Invalid or expired email code")
		return
	}
	if user.TotpEnabled {
		if user.TotpSecretEncrypted == nil {
			response.Error(c, 503, "Authenticator verification unavailable")
			return
		}
		token := uuid.NewString()
		if err := h.cache.Set(ctx, "glaud:login-mfa:"+token, email+"\n"+h.codeDigest(user, "mfa:"+*user.TotpSecretEncrypted), 5*time.Minute); err != nil {
			response.Error(c, 503, "Authenticator verification unavailable")
			return
		}
		response.Success(c, TotpLoginResponse{Requires2FA: true, RequiresPassword: user.IsAdmin(), TempToken: token, UserEmailMasked: service.MaskEmail(user.Email)})
		return
	}
	h.issueMemberSession(c, user)
}

func (h *GlaudSessionHandler) FinishLoginMFA(c *gin.Context) {
	if !service.GlaudEnabled() {
		response.NotFound(c, "Email sign-in unavailable")
		return
	}
	var req struct {
		Login2FARequest
		Password string `json:"password" binding:"max=256"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || len(req.TempToken) != 36 {
		response.BadRequest(c, "Invalid challenge")
		return
	}
	ctx := c.Request.Context()
	key := "glaud:login-mfa:" + req.TempToken
	value, err := h.cache.Get(ctx, key)
	email, binding, found := strings.Cut(value, "\n")
	if err != nil || !found || email == "" {
		response.Unauthorized(c, "Invalid or expired challenge")
		return
	}
	user := h.loginMember(ctx, email)
	if user == nil || !user.TotpEnabled || user.TotpSecretEncrypted == nil || !hmac.Equal([]byte(binding), []byte(h.codeDigest(user, "mfa:"+*user.TotpSecretEncrypted))) {
		response.Unauthorized(c, "Invalid or expired challenge")
		return
	}
	if user.IsAdmin() && !h.verifyAdminPassword(c, user, req.Password) {
		return
	}
	if err = h.auth.totpService.VerifyCode(ctx, user.ID, req.TotpCode); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if consumed, err := h.cache.Consume(ctx, key); err != nil || consumed != value {
		response.Unauthorized(c, "Challenge expired")
		return
	}
	h.issueMemberSession(c, user)
}

func (h *GlaudSessionHandler) issueMemberSession(c *gin.Context, user *service.User) {
	ctx := c.Request.Context()
	pair, err := h.auth.authService.GenerateTokenPair(ctx, user, "")
	if err != nil {
		response.Error(c, 503, "Session service unavailable")
		return
	}
	h.auth.authService.RecordSuccessfulLogin(ctx, user.ID)
	response.Success(c, AuthResponse{AccessToken: pair.AccessToken, RefreshToken: pair.RefreshToken, ExpiresIn: pair.ExpiresIn, TokenType: "Bearer", User: dto.UserFromService(user)})
}

func (h *GlaudSessionHandler) RequireBrowserSession(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	_, machine := middleware.MachineCredentialReason(c)
	if !ok || machine {
		middleware.AbortWithError(c, 403, "GLAUD_BROWSER_REQUIRED", "Use an AG browser session")
		return
	}
	live, err := h.auth.authService.HasActiveBrowserSession(c.Request.Context(), subject.UserID, c.GetString(middleware.ContextKeySessionID))
	if err != nil {
		middleware.AbortWithError(c, 503, "SESSION_UNAVAILABLE", "Session verification unavailable")
		return
	}
	if !live {
		middleware.AbortWithError(c, 401, "SESSION_EXPIRED", "Sign in again")
		return
	}
	c.Next()
}

// Always read current account state, require a revocable browser session and
// bind assurance to the specific authenticator and password of this account.
func (h *GlaudSessionHandler) adminSession(c *gin.Context) (*service.User, string) {
	if !service.GlaudEnabled() {
		middleware.AbortWithError(c, 503, "GLAUD_DISABLED", "Glaud is unavailable")
		return nil, ""
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	sid := c.GetString(middleware.ContextKeySessionID)
	if !ok || sid == "" || c.GetString("auth_method") != service.AuditAuthMethodJWT {
		middleware.AbortWithError(c, 403, "GLAUD_BROWSER_REQUIRED", "Use an administrator browser session")
		return nil, ""
	}
	user, err := h.users.GetByID(c.Request.Context(), subject.UserID)
	if err != nil || user == nil || !user.IsActive() || user.DeletedAt != nil || !user.IsAdmin() || !user.TotpEnabled || user.TotpSecretEncrypted == nil {
		middleware.AbortWithError(c, 403, "GLAUD_ADMIN_REQUIRED", "An active administrator with an authenticator is required")
		return nil, ""
	}
	return user, "glaud:admin:" + h.digest("assurance", fmt.Sprintf("%d\x00%s\x00%s\x00%s", user.ID, sid, user.PasswordHash, *user.TotpSecretEncrypted))
}

func (h *GlaudSessionHandler) verifyAdminPassword(c *gin.Context, user *service.User, password string) bool {
	ctx := c.Request.Context()
	attempts := fmt.Sprintf("glaud:admin-attempts:%d", user.ID)
	n, err := h.cache.Attempts(ctx, attempts)
	if err != nil {
		response.Error(c, 503, "Verification unavailable")
		return false
	}
	if n > 8 {
		response.Error(c, 429, "Too many attempts. Try again in five minutes.")
		return false
	}
	if !user.CheckPassword(password) {
		response.Forbidden(c, "Verification failed")
		return false
	}
	return true
}

func (h *GlaudSessionHandler) VerifyAdmin(c *gin.Context) {
	user, key := h.adminSession(c)
	if user == nil {
		return
	}
	var req struct {
		Password string `json:"password" binding:"required,max=256"`
		Code     string `json:"code" binding:"required,len=6,numeric"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Enter your password and authenticator code")
		return
	}
	ctx := c.Request.Context()
	if !h.verifyAdminPassword(c, user, req.Password) {
		return
	}
	if err := h.auth.totpService.VerifyCode(ctx, user.ID, req.Code); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	oneTime := "glaud:admin-code:" + h.digest("authenticator", fmt.Sprintf("%d:%s", user.ID, req.Code))
	used, err := h.cache.Claim(ctx, oneTime, 2*time.Minute)
	if err != nil {
		response.Error(c, 503, "Verification unavailable")
		return
	}
	if !used {
		response.Forbidden(c, "Use the next authenticator code")
		return
	}
	if err := h.cache.Set(ctx, key, "verified", service.StepUpGrantTTL); err != nil {
		response.Error(c, 503, "Verification unavailable")
		return
	}
	response.Success(c, gin.H{"expires_in": int(service.StepUpGrantTTL.Seconds())})
}

func (h *GlaudSessionHandler) RequireAdminVerification(c *gin.Context) {
	user, key := h.adminSession(c)
	if user == nil {
		return
	}
	value, err := h.cache.Get(c.Request.Context(), key)
	if err != nil {
		middleware.AbortWithError(c, 503, "GLAUD_VERIFICATION_UNAVAILABLE", "Verification unavailable")
		return
	}
	if value != "verified" {
		middleware.AbortWithError(c, 403, "GLAUD_VERIFICATION_REQUIRED", "Verify your password and authenticator code")
		return
	}
	c.Next()
}
