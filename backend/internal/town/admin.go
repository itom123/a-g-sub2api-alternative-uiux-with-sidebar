package town

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// RegisterAdmin must also be mounted inside the application's admin-authenticated route group.
// The handler independently checks the trusted session role, including when mounted in isolation.
func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("", h.AdminList)
	g.GET("/:id", h.AdminGet)
	g.GET("/:id/save", h.AdminSave)
}

func (h *Handler) admin(c *gin.Context) bool {
	c.Header("Cache-Control", "private, no-store")
	id, ok := h.userID(c)
	if !ok || id <= 0 {
		response.Unauthorized(c, "User not authenticated")
		return false
	}
	if h.isAdmin == nil || !h.isAdmin(c) {
		response.Forbidden(c, "Administrator access required")
		return false
	}
	return true
}

type AdminTown struct {
	UserID     int64           `json:"userId"`
	Email      string          `json:"email"`
	Name       string          `json:"name"`
	Tier       int             `json:"tier"`
	Points     float64         `json:"points"`
	Condition  string          `json:"condition"`
	Ready      bool            `json:"ready"`
	CatchingUp bool            `json:"catchingUp"`
	Summary    json.RawMessage `json:"summary"`
	UpdatedAt  *time.Time      `json:"updatedAt,omitempty"`
	Prosperity *ProsperityView `json:"prosperity,omitempty"`
}

// AdminList contains active customers only, with bounded server-side search and pagination.
func (h *Handler) AdminList(c *gin.Context) {
	if !h.admin(c) {
		return
	}
	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 || page > 10000 {
		response.BadRequest(c, "Invalid page")
		return
	}
	search := c.Query("search")
	if len(search) > 160 {
		response.BadRequest(c, "Search is too long")
		return
	}
	items := []AdminTown{}
	result := gin.H{"enabled": h.svc.Enabled(), "items": items, "total": 0, "page": page, "pageSize": 50}
	if !h.svc.Enabled() {
		response.Success(c, result)
		return
	}
	const where = ` FROM users u LEFT JOIN towns t ON t.user_id=u.id WHERE u.deleted_at IS NULL AND u.role<>'admin' AND ($1='' OR u.email ILIKE '%'||$1||'%' OR t.name ILIKE '%'||$1||'%')`
	var total int
	if err = h.svc.store.DB.QueryRowContext(c.Request.Context(), `SELECT count(*)`+where, search).Scan(&total); err != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	rows, err := h.svc.store.DB.QueryContext(c.Request.Context(), `SELECT u.id,u.email,COALESCE(t.name,''),COALESCE(t.tier,0),COALESCE(t.points,0),COALESCE(t.condition,'founding'),t.save_gz IS NOT NULL,COALESCE(NOT t.caught_up,false),COALESCE(t.summary,'{}'::jsonb),t.advanced_at`+where+` ORDER BY t.points DESC NULLS LAST,u.id LIMIT 50 OFFSET $2`, search, (page-1)*50)
	if err != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var t AdminTown
		if err = rows.Scan(&t.UserID, &t.Email, &t.Name, &t.Tier, &t.Points, &t.Condition, &t.Ready, &t.CatchingUp, &t.Summary, &t.UpdatedAt); err != nil {
			response.InternalError(c, "Town overview unavailable")
			return
		}
		items = append(items, t)
	}
	if rows.Err() != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	if err := rows.Close(); err != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	ids := make([]int64, 0, len(items))
	for _, item := range items {
		ids = append(ids, item.UserID)
	}
	days, err := h.svc.store.DaysMany(c.Request.Context(), ids)
	if err != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	for index := range items {
		item := &items[index]
		activity := h.svc.ladder.EngagementOf(days[item.UserID], h.svc.now())
		up := Upkept{Started: item.Points > 0, Fed: item.Condition == "thriving", Vitality: 1, Kept: h.svc.ladder.HomesFor(item.Points)}
		item.Prosperity = h.svc.ladder.prosperity(activity, up, item.Summary, item.Ready && !item.CatchingUp)
	}
	result["items"], result["total"] = items, total
	response.Success(c, result)
}

func (h *Handler) adminTarget(c *gin.Context) (int64, bool) {
	if !h.admin(c) {
		return 0, false
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid customer")
		return 0, false
	}
	if !h.svc.Enabled() {
		response.NotFound(c, "Town unavailable")
		return 0, false
	}
	var exists bool
	err = h.svc.store.DB.QueryRowContext(c.Request.Context(), `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND deleted_at IS NULL AND role<>'admin')`, id).Scan(&exists)
	if err != nil {
		response.InternalError(c, "Town unavailable")
		return 0, false
	}
	if !exists {
		response.NotFound(c, "Customer not found")
		return 0, false
	}
	return id, true
}

func (h *Handler) AdminGet(c *gin.Context) {
	id, ok := h.adminTarget(c)
	if !ok {
		return
	}
	view, err := h.svc.townView(c.Request.Context(), id, false)
	if err != nil {
		response.InternalError(c, "Town unavailable")
		return
	}
	response.Success(c, view)
}

func (h *Handler) AdminSave(c *gin.Context) {
	id, ok := h.adminTarget(c)
	if !ok {
		return
	}
	save, _, err := h.svc.Save(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "Town unavailable")
		return
	}
	if len(save) == 0 {
		response.NotFound(c, "Town not founded yet")
		return
	}
	sum := sha256.Sum256(save)
	etag := `"town-` + hex.EncodeToString(sum[:12]) + `"`
	c.Header("Cache-Control", "private, no-cache")
	c.Header("ETag", etag)
	c.Header("Vary", "Accept-Encoding")
	if c.GetHeader("If-None-Match") == etag {
		c.Status(http.StatusNotModified)
		return
	}
	c.Header("Content-Encoding", "gzip")
	c.Data(http.StatusOK, "application/json", save)
}
