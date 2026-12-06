package ipcheck

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// Path is where the check is served; middleware.Logger leaves it out of the access log.
const Path = "/api/v1/ip-check"

// Handler serves GET /api/v1/ip-check: the report for the address the request came from, and nothing else.
type Handler struct {
	Checker  *Checker
	ClientIP func(*gin.Context) string
}

func (h Handler) Self(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	c.Header("X-Robots-Tag", "noindex")
	c.Header("Referrer-Policy", "no-referrer")
	response.Success(c, h.Checker.Check(c.Request.Context(), h.ClientIP(c)))
}
