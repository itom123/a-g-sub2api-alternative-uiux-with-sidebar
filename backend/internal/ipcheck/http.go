package ipcheck

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// Handler serves GET /api/v1/ip-check: the report for the address the request came from, and nothing else.
type Handler struct {
	Checker  *Checker
	ClientIP func(*gin.Context) string
}

func (h Handler) Self(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	response.Success(c, h.Checker.Check(c.Request.Context(), h.ClientIP(c)))
}
