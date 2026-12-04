package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// Internal extensions reuse the ordinary AG login and its revocable session.
// No extension-specific public authentication endpoints are exposed.
type GlaudSessionHandler struct{ auth *AuthHandler }

func NewGlaudSessionHandler(auth *AuthHandler) *GlaudSessionHandler {
	return &GlaudSessionHandler{auth: auth}
}
func ProvideGlaudSessionHandler(auth *AuthHandler) *GlaudSessionHandler {
	return NewGlaudSessionHandler(auth)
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
