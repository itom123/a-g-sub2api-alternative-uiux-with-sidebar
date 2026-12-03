package handler

import (
	"context"
	"net/http"
	"strconv"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type GlaudHandler struct{ svc *service.GlaudService }

func NewGlaudHandler(svc *service.GlaudService) *GlaudHandler { return &GlaudHandler{svc: svc} }

func glaudSubject(c *gin.Context) (int64, bool) {
	s, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok || s.UserID <= 0 {
		response.Unauthorized(c, "An AG session is required")
		return 0, false
	}
	if _, machine := middleware.MachineCredentialReason(c); machine {
		response.Forbidden(c, "A browser session is required")
		return 0, false
	}
	c.Header("Cache-Control", "no-store")
	return s.UserID, true
}
func glaudBody(c *gin.Context, target any) bool {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
	if err := c.ShouldBindJSON(target); err != nil {
		response.BadRequest(c, "Invalid Glaud request")
		return false
	}
	return true
}
func (h *GlaudHandler) State(c *gin.Context) {
	id, ok := glaudSubject(c)
	if !ok {
		return
	}
	state, err := h.svc.State(c.Request.Context(), id)
	if !response.ErrorFrom(c, err) {
		response.Success(c, state)
	}
}
func (h *GlaudHandler) Request(c *gin.Context) {
	id, ok := glaudSubject(c)
	if !ok {
		return
	}
	var input struct {
		Reason string `json:"reason"`
	}
	if !glaudBody(c, &input) {
		return
	}
	state, err := h.svc.Request(c.Request.Context(), id, input.Reason)
	if !response.ErrorFrom(c, err) {
		response.Success(c, state)
	}
}
func (h *GlaudHandler) Preferences(c *gin.Context) {
	id, ok := glaudSubject(c)
	if !ok {
		return
	}
	var input service.GlaudPreferences
	if !glaudBody(c, &input) {
		return
	}
	prefs, err := h.svc.SavePreferences(c.Request.Context(), id, input)
	if !response.ErrorFrom(c, err) {
		response.Success(c, prefs)
	}
}
func (h *GlaudHandler) Admin(c *gin.Context) {
	id, ok := glaudSubject(c)
	if !ok {
		return
	}
	data, err := h.svc.Admin(c.Request.Context(), id)
	if !response.ErrorFrom(c, err) {
		response.Success(c, data)
	}
}
func (h *GlaudHandler) Capacity(c *gin.Context) {
	id, ok := glaudSubject(c)
	if !ok {
		return
	}
	var input struct {
		Capacity int `json:"capacity"`
	}
	if !glaudBody(c, &input) {
		return
	}
	if !response.ErrorFrom(c, h.svc.Capacity(c.Request.Context(), id, input.Capacity)) {
		response.Success(c, gin.H{"success": true})
	}
}
func (h *GlaudHandler) decide(c *gin.Context, run func(context.Context, int64, int64, string) error) {
	adminID, ok := glaudSubject(c)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid AG user ID")
		return
	}
	var input struct {
		Revision string `json:"revision" binding:"required,max=80"`
	}
	if !glaudBody(c, &input) {
		return
	}
	if !response.ErrorFrom(c, run(c.Request.Context(), adminID, id, input.Revision)) {
		response.Success(c, gin.H{"success": true})
	}
}
func (h *GlaudHandler) Approve(c *gin.Context)    { h.decide(c, h.svc.Approve) }
func (h *GlaudHandler) Reject(c *gin.Context)     { h.decide(c, h.svc.Reject) }
func (h *GlaudHandler) Revoke(c *gin.Context)     { h.decide(c, h.svc.Revoke) }
func (h *GlaudHandler) RetryEmail(c *gin.Context) { h.decide(c, h.svc.RetryEmail) }
