package town

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func (h *Handler) Atlas(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	v, err := h.svc.WorldAtlas(c.Request.Context(), id, false)
	if err != nil {
		response.InternalError(c, "town world unavailable")
		return
	}
	response.Success(c, v)
}
func (h *Handler) AtlasRoute(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	to := c.Query("to")
	if _, err := uuid.Parse(to); err != nil {
		response.BadRequest(c, "Invalid town destination")
		return
	}
	v, err := h.svc.WorldRoute(c.Request.Context(), id, to)
	if err != nil {
		dealingFailed(c, err)
		return
	}
	response.Success(c, v)
}
func (h *Handler) AdminAtlas(c *gin.Context) {
	if !h.admin(c) {
		return
	}
	v, err := h.svc.WorldAtlas(c.Request.Context(), 0, true)
	if err != nil {
		response.InternalError(c, "town world unavailable")
		return
	}
	response.Success(c, v)
}
