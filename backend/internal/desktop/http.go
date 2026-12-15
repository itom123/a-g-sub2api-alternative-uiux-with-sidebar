package desktop

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/gatewaypolicy"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func fail(c *gin.Context, err error) {
	status, reason := http.StatusServiceUnavailable, "DESKTOP_UNAVAILABLE"
	switch {
	case errors.Is(err, errApproval):
		status, reason = 403, "DESKTOP_APPROVAL_REQUIRED"
	case errors.Is(err, errPaused):
		status, reason = 403, "DESKTOP_KEY_LOCKED"
	case errors.Is(err, errChanged):
		status, reason = 401, "DESKTOP_ASSIGNMENT_CHANGED"
	case errors.Is(err, errConflict):
		status, reason = 409, "DESKTOP_DEVICE_CONFLICT"
	case errors.Is(err, errRequest):
		status, reason = 400, "DESKTOP_INVALID_REQUEST"
	case errors.Is(err, errInvalid):
		status, reason = 401, "DESKTOP_EXPIRED"
	case errors.Is(err, errAccess), errors.Is(err, service.ErrGroupNotAllowed):
		status, reason = 403, "DESKTOP_GROUP_DENIED"
	case errors.Is(err, service.ErrAPIKeyCountExceeded):
		status, reason = 403, "DESKTOP_DEVICE_LIMIT"
	case errors.Is(err, service.ErrAPIKeyCreateLimited), errors.Is(err, service.ErrAPIKeyRateLimited):
		status, reason = 429, "DESKTOP_LIMIT"
	}
	c.AbortWithStatusJSON(status, gin.H{"code": status, "reason": reason, "message": reason})
}

func decode(c *gin.Context, v any) bool {
	if c.ContentType() != "application/json" {
		fail(c, errRequest)
		return false
	}
	reader := http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	dec := json.NewDecoder(reader)
	dec.DisallowUnknownFields()
	if dec.Decode(v) != nil || dec.Decode(&struct{}{}) != io.EOF {
		fail(c, errRequest)
		return false
	}
	return true
}

type groupSelection struct {
	ExpectedUserID int64 `json:"expected_user_id"`
	GroupID        int64 `json:"group_id"`
}

// Another tab may have replaced the session while consent was open.
func (req groupSelection) matchesDisplayedAccount(c *gin.Context, subject middleware.AuthSubject) bool {
	if req.ExpectedUserID <= 0 || req.GroupID <= 0 {
		fail(c, errRequest)
		return false
	}
	if req.ExpectedUserID != subject.UserID {
		c.AbortWithStatusJSON(http.StatusConflict, gin.H{
			"code": http.StatusConflict, "reason": "DESKTOP_ACCOUNT_CHANGED", "message": "DESKTOP_ACCOUNT_CHANGED",
		})
		return false
	}
	return true
}

func (b *Broker) Authorize(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		fail(c, errInvalid)
		return
	}
	var req struct {
		groupSelection
		WalletIDs     []int64 `json:"wallet_ids"`
		ImageGroupIDs []int64 `json:"image_group_ids"`
		Challenge     string  `json:"code_challenge"`
		Method        string  `json:"code_challenge_method"`
		Redirect      string  `json:"redirect_uri"`
	}
	if !decode(c, &req) {
		return
	}
	if req.Method != "S256" {
		fail(c, errRequest)
		return
	}
	if !req.matchesDisplayedAccount(c, subject) {
		return
	}
	middleware.SetAuditAction(c, "user.desktop.authorize")
	code, err := b.authorizeWithImages(c.Request.Context(), subject.UserID, req.GroupID, req.Challenge, req.Redirect, req.WalletIDs, req.ImageGroupIDs)
	if err != nil {
		fail(c, err)
		return
	}
	response.Success(c, gin.H{"code": code})
}

func (b *Broker) Token(c *gin.Context) {
	var req struct {
		Device   *deviceProof `json:"device"`
		Type     string       `json:"grant_type"`
		Code     string       `json:"code"`
		Verifier string       `json:"code_verifier"`
		Redirect string       `json:"redirect_uri"`
		Refresh  string       `json:"refresh_token"`
		Access   string       `json:"access_token"`
		GroupID  int64        `json:"group_id"`
	}
	if !decode(c, &req) {
		return
	}
	var s *session
	var err error
	switch {
	case req.Device != nil && req.Type != "authorization_code" && req.Type != "refresh_token":
		err = errRequest
	case req.Type == "wallet" && req.Code == "" && req.Verifier == "" && req.Redirect == "" && req.Refresh == "" && req.GroupID > 0 && req.Access != "":
		var id int64
		id, err = b.bindWallet(c.Request.Context(), req.Access, req.GroupID)
		if err == nil {
			c.JSON(http.StatusOK, gin.H{"group_id": req.GroupID, "key_id": id})
			return
		}
	case req.Access != "" || req.GroupID != 0:
		err = errRequest
	case req.Type == "authorization_code" && req.Refresh == "":
		s, err = b.exchangeDevice(c.Request.Context(), req.Code, req.Verifier, req.Redirect, req.Device)
	case req.Type == "refresh_token" && req.Code == "" && req.Verifier == "" && req.Redirect == "":
		s, err = b.rotateDevice(c.Request.Context(), req.Refresh, false, req.Device)
	default:
		err = errRequest
	}
	if err != nil {
		fail(c, err)
		return
	}
	c.JSON(200, s)
}
func (b *Broker) Revoke(c *gin.Context) {
	var req struct {
		Refresh string `json:"refresh_token"`
	}
	if !decode(c, &req) {
		return
	}
	_, err := b.change(c.Request.Context(), req.Refresh, true)
	if err != nil && !errors.Is(err, errInvalid) {
		fail(c, err)
		return
	}
	c.Status(204)
}

// A grant can read or pause its own keys but never change assignments.
func (b *Broker) Device(c *gin.Context) {
	token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	if !ok || len(c.Request.Header.Values("Authorization")) != 1 || c.Request.URL.RawQuery != "" {
		fail(c, errInvalid)
		return
	}
	var edit *deviceEdit
	if c.Request.Method == http.MethodPut {
		edit = &deviceEdit{}
		if !decode(c, edit) {
			return
		}
	}
	view, err := b.device(c.Request.Context(), token, edit)
	if err != nil {
		fail(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}

const deviceRequest = "ag.desktop.verified"

// IsDeviceRequest relies exclusively on the marker set after bearer validation.
func IsDeviceRequest(c *gin.Context) bool { return c.GetBool(deviceRequest) }

// Only the desktop's explicit bearer scheme is resolved. Ordinary keys take
// the existing path unchanged. Never dispatch directly to a model handler.
func (b *Broker) Gateway(auth middleware.APIKeyAuthMiddleware) middleware.APIKeyAuthMiddleware {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		token, ok := strings.CutPrefix(header, "Bearer "+accessPrefix)
		if !ok {
			auth(c)
			return
		}
		var catalog *service.DesktopCatalogScope
		if c.FullPath() == "/v1/models" {
			c.Header("Cache-Control", "private, no-store")
			if c.Request.ContentLength != 0 || len(c.Request.TransferEncoding) != 0 {
				fail(c, errRequest)
				return
			}
			catalog = &service.DesktopCatalogScope{}
		}
		switch c.Request.Method + " " + c.FullPath() {
		case "GET /v1/models", "GET /v1/usage", "POST /v1/chat/completions", "POST /v1/images/generations":
		default:
			fail(c, errAccess)
			return
		}
		if c.Request.URL.RawQuery != "" || c.GetHeader("X-Api-Key") != "" || c.GetHeader("X-Goog-Api-Key") != "" || len(c.Request.Header.Values("Authorization")) != 1 {
			fail(c, errRequest)
			return
		}
		key, err := b.resolveGateway(c.Request.Context(), accessPrefix+token, c.Request.Method == http.MethodGet, catalog)
		if err != nil {
			fail(c, err)
			return
		}
		if c.FullPath() == "/v1/images/generations" {
			if err = b.imageRequest(c, accessPrefix+token); err != nil {
				fail(c, err)
				return
			}
		}
		c.Set(deviceRequest, true)
		allowImages := b.imageModelsAllowed(c.Request.Context(), accessPrefix+token)
		c.Request = c.Request.WithContext(gatewaypolicy.WithImages(c.Request.Context(), allowImages))
		if c.Request.Method == http.MethodGet && c.FullPath() == "/v1/models" {
			c.Set("ag.desktop.image_models", allowImages)
			c.Set(service.DesktopCatalogScopeKey, catalog)
		}
		c.Request.Header.Set("Authorization", "Bearer "+key)
		defer c.Request.Header.Set("Authorization", header)
		auth(c)
	}
}
