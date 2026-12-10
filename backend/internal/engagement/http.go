package engagement

import (
	"errors"
	"strconv"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// Handler serves the administrators' page. It checks the trusted session role itself, so it is
// safe even when mounted outside the admin group.
type Handler struct {
	svc     *Service
	isAdmin func(*gin.Context) bool
}

// NewHandler serves svc to administrators.
func NewHandler(svc *Service, isAdmin func(*gin.Context) bool) *Handler {
	return &Handler{svc: svc, isAdmin: isAdmin}
}

// RegisterAdmin adds the routes to an admin group.
func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("/overview", h.Overview)
	g.POST("/refresh", h.Refresh)
	g.GET("/customers/:id", h.Customer)
}

func (h *Handler) admin(c *gin.Context) bool {
	c.Header("Cache-Control", "private, no-store")
	if h.isAdmin == nil || !h.isAdmin(c) {
		response.Forbidden(c, "Administrator access required")
		return false
	}
	return true
}

func (h *Handler) fail(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrDisabled):
		response.Error(c, 503, "engagement forecasting is switched off")
	case errors.Is(err, ErrNotFound):
		response.NotFound(c, "customer not modelled")
	default:
		response.InternalError(c, "engagement unavailable")
	}
}

// Overview is GET /admin/engagement/overview.
func (h *Handler) Overview(c *gin.Context) {
	if !h.admin(c) {
		return
	}
	view, err := h.svc.Overview(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}
	response.Success(c, view)
}

// Refresh is POST /admin/engagement/refresh (?refit=1 refits the population models too).
func (h *Handler) Refresh(c *gin.Context) {
	if !h.admin(c) {
		return
	}
	view, err := h.svc.Refresh(c.Request.Context(), c.Query("refit") == "1")
	if err != nil {
		h.fail(c, err)
		return
	}
	response.Success(c, view)
}

// Customer is GET /admin/engagement/customers/:id.
func (h *Handler) Customer(c *gin.Context) {
	if !h.admin(c) {
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "invalid customer id")
		return
	}
	detail, err := h.svc.Customer(c.Request.Context(), id)
	if err != nil {
		h.fail(c, err)
		return
	}
	response.Success(c, detail)
}
