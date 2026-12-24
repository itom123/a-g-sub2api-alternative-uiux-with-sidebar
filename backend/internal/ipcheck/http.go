package ipcheck

import (
	"context"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// Where the check and its route are served; middleware.Logger leaves both out of the access log.
const (
	Path      = "/api/v1/ip-check"
	RoutePath = Path + "/route"
)

// Handler serves GET /api/v1/ip-check and /api/v1/ip-check/route: the report and the route for the address the request came
// from, and nothing else.
type Handler struct {
	Checker  *Checker
	ClientIP func(*gin.Context) string
}

func (h Handler) Self(c *gin.Context)  { answer(c, h, h.Checker.Check) }
func (h Handler) Route(c *gin.Context) { answer(c, h, h.Checker.Route) }

func answer[T any](c *gin.Context, h Handler, ask func(context.Context, string) T) {
	c.Header("Cache-Control", "private, no-store")
	c.Header("X-Robots-Tag", "noindex")
	c.Header("Referrer-Policy", "no-referrer")
	response.Success(c, ask(c.Request.Context(), h.ClientIP(c)))
}
