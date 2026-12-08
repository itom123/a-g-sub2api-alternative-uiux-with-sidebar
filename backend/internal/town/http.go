package town

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// maxPicture is the largest picture of a town the page may keep (a 1200×630 JPEG is 100–200 KB).
const maxPicture = 512 << 10

// Handler serves a customer's own town; nothing here can read another customer's.
type Handler struct {
	svc     *Service
	userID  func(*gin.Context) (int64, bool)
	isAdmin func(*gin.Context) bool
}

// NewHandler serves the town for the signed-in customer (userID reads them from the request).
func NewHandler(svc *Service, userID func(*gin.Context) (int64, bool), admin ...func(*gin.Context) bool) *Handler {
	h := &Handler{svc: svc, userID: userID}
	if len(admin) > 0 {
		h.isAdmin = admin[0]
	}
	return h
}

// Register adds the town's routes to a signed-in group.
func (h *Handler) Register(g *gin.RouterGroup) {
	g.GET("", h.Get)
	g.GET("/state", h.State)
	g.GET("/save", h.SaveFile)
	g.GET("/region", h.Region)
	g.GET("/atlas", h.Atlas)
	g.GET("/atlas/route", h.AtlasRoute)
	g.GET("/picture", h.GetPicture)
	g.PUT("/picture", h.PutPicture)
	h.registerDealings(g)
}

func (h *Handler) user(c *gin.Context) (int64, bool) {
	c.Header("Cache-Control", "private, no-store")
	id, ok := h.userID(c)
	if !ok || id <= 0 {
		response.Unauthorized(c, "User not authenticated")
		return 0, false
	}
	if h.isAdmin != nil && h.isAdmin(c) {
		response.Forbidden(c, "Administrators use Town oversight")
		return 0, false
	}
	return id, true
}

// Get is the town page's data: GET /api/v1/town
func (h *Handler) Get(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	view, err := h.svc.MyTown(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "town unavailable")
		return
	}
	response.Success(c, view)
}

// State is the light check for the sidebar: GET /api/v1/town/state
func (h *Handler) State(c *gin.Context) {
	if h.isAdmin != nil && h.isAdmin(c) {
		id, ok := h.userID(c)
		if !ok || id <= 0 {
			response.Unauthorized(c, "User not authenticated")
			return
		}
		c.Header("Cache-Control", "private, no-store")
		response.Success(c, StateView{Enabled: h.svc.Enabled()})
		return
	}
	id, ok := h.user(c)
	if !ok {
		return
	}
	view, err := h.svc.State(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "town unavailable")
		return
	}
	response.Success(c, view)
}

// SaveFile is the town itself for the viewer, gzipped JSON: GET /api/v1/town/save
func (h *Handler) SaveFile(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	save, _, err := h.svc.Save(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "town unavailable")
		return
	}
	if len(save) == 0 {
		response.NotFound(c, "town not founded yet")
		return
	}
	// The validator is the save's own content (each customer's town differs), so one customer's
	// cached copy can never stand for another's, whatever their versions.
	sum := sha256.Sum256(save)
	etag := `"town-` + hex.EncodeToString(sum[:12]) + `"`
	c.Header("Cache-Control", "private, no-cache")
	c.Header("ETag", etag)
	if c.GetHeader("If-None-Match") == etag {
		c.Status(http.StatusNotModified)
		return
	}
	c.Header("Content-Encoding", "gzip")
	c.Header("Vary", "Accept-Encoding")
	c.Data(http.StatusOK, "application/json", save)
}

// Region is the shared map, anonymous but for the customer's own town: GET /api/v1/town/region
func (h *Handler) Region(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	view, err := h.svc.Region(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "region unavailable")
		return
	}
	response.Success(c, view)
}

// pictureType is the kind of a picture the page sent, or "" when it is not one AG keeps.
func pictureType(b []byte) string {
	switch {
	case len(b) >= 3 && b[0] == 0xff && b[1] == 0xd8 && b[2] == 0xff:
		return "image/jpeg"
	case len(b) >= 8 && bytes.Equal(b[:8], []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}):
		return "image/png"
	case len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WEBP":
		return "image/webp"
	}
	return ""
}

// PutPicture keeps the picture the customer's browser drew of their town, for their dashboard
// card. Private: only they can read it back. PUT /api/v1/town/picture
func (h *Handler) PutPicture(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	if !h.svc.Enabled() {
		response.NotFound(c, "town disabled")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, maxPicture))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		response.Error(c, http.StatusRequestEntityTooLarge, "picture too large")
		return
	}
	if err != nil {
		response.BadRequest(c, "unreadable picture")
		return
	}
	kind := pictureType(body)
	if kind == "" {
		response.BadRequest(c, "not a JPEG, PNG or WebP picture")
		return
	}
	if err := h.svc.store.SavePicture(c.Request.Context(), id, body, kind); err != nil {
		response.InternalError(c, "picture not kept")
		return
	}
	response.Success(c, gin.H{"kept": true, "at": time.Now().UTC()})
}

// GetPicture is the kept picture of the customer's own town. GET /api/v1/town/picture
func (h *Handler) GetPicture(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	picture, kind, at, err := h.svc.store.Picture(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "picture unavailable")
		return
	}
	if len(picture) == 0 || pictureType(picture) != kind {
		response.NotFound(c, "no picture yet")
		return
	}
	c.Header("Cache-Control", "private, max-age=60")
	c.Header("Last-Modified", at.UTC().Format(http.TimeFormat))
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(http.StatusOK, kind, picture)
}
