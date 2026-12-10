package handler

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/requestcorrelation"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

const (
	glaudJobPattern    = "[0-9]{8}T[0-9]{6}Z-[a-f0-9]{6}"
	glaudUploadPattern = "[a-f0-9]{32}"
	glaudChunkLimit    = 4 << 20
	glaudJSONLimit     = 64 << 10
)

var (
	glaudWorkspaceID = regexp.MustCompile(`^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$`)
	glaudJobID       = regexp.MustCompile("^" + glaudJobPattern + "$")
	glaudUploadID    = regexp.MustCompile("^" + glaudUploadPattern + "$")
	glaudRequestID   = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,80}$`)
)

// Only these relative resource paths are meaningful to the signed adapter.
var glaudWorkerRoute = regexp.MustCompile("^(?:storage|inventory|workspace|jobs|uploads|jobs/" + glaudJobPattern +
	"(?:/speakers|/export/(?:md|txt|docx))?|uploads/" + glaudUploadPattern + "(?:/complete)?)$")

type glaudMediaAuthority interface {
	Workspace(context.Context, int64) (string, error)
	State(context.Context, int64) (service.GlaudState, error)
	TrimExpiredRequests(context.Context) error
}

type GlaudMediaHandler struct {
	authority glaudMediaAuthority
	db        *sql.DB
	base      string
	key       []byte
	client    *http.Client
}

// The worker adapter listens on UK-02 loopback. A pinned-host SSH forward opens
// a loopback socket on the panel host. Browser headers never select the transport.
func NewGlaudMediaHandler(authority *service.GlaudService, db *sql.DB) *GlaudMediaHandler {
	h := &GlaudMediaHandler{authority: authority, db: db}
	u, err := url.Parse(os.Getenv("GLAUD_WORKER_URL"))
	if err != nil || u.Scheme != "http" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		(u.Path != "" && u.Path != "/") || (u.Hostname() != "127.0.0.1" && u.Hostname() != "::1") || u.Port() == "" {
		return h
	}
	key, err := hex.DecodeString(os.Getenv("GLAUD_WORKER_KEY"))
	if err != nil || len(key) != 32 {
		return h
	}
	h.base = "http://" + u.Host
	h.key = key
	h.client = &http.Client{
		Transport:     &http.Transport{DialContext: (&net.Dialer{Timeout: 5 * time.Second}).DialContext, MaxIdleConnsPerHost: 8, IdleConnTimeout: time.Minute, ResponseHeaderTimeout: 90 * time.Second},
		Timeout:       2 * time.Minute,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return h
}

func (h *GlaudMediaHandler) Register(group *gin.RouterGroup) {
	group.GET("/storage", h.handle)
	group.GET("/jobs", h.handle)
	group.GET("/jobs/:id", h.handle)
	group.DELETE("/jobs/:id", h.handle)
	group.POST("/jobs/:id/speakers", h.handle)
	group.GET("/jobs/:id/export/:format", h.handle)
	group.POST("/uploads", h.handle)
	group.GET("/uploads/:id", h.handle)
	group.PUT("/uploads/:id", h.handle)
	group.DELETE("/uploads/:id", h.handle)
	group.POST("/uploads/:id/complete", h.handle)
}

func (h *GlaudMediaHandler) handle(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "Sign in to Glaud")
		return
	}
	ctx := c.Request.Context()
	workspace, err := h.authority.Workspace(ctx, subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if h.client == nil || !glaudWorkspaceID.MatchString(workspace) {
		requestcorrelation.JSON(c, 503, gin.H{"error": "worker-unavailable"})
		return
	}
	_, route, found := strings.Cut(c.Request.URL.Path, "/glaud/")
	if !found || c.Request.URL.RawQuery != "" || c.Request.URL.EscapedPath() != c.Request.URL.Path {
		requestcorrelation.JSON(c, 400, gin.H{"error": "invalid-route"})
		return
	}
	id := c.Param("id")
	if (strings.HasPrefix(route, "jobs/") && !glaudJobID.MatchString(id)) ||
		(strings.HasPrefix(route, "uploads/") && !glaudUploadID.MatchString(id)) {
		requestcorrelation.JSON(c, 404, gin.H{"error": "not-found"})
		return
	}
	if f := c.Param("format"); f != "" && f != "md" && f != "txt" && f != "docx" {
		requestcorrelation.JSON(c, 400, gin.H{"error": "bad-format"})
		return
	}
	method := c.Request.Method
	limit := int64(glaudJSONLimit)
	var offset, idem, lang string
	if method == http.MethodPut {
		limit = glaudChunkLimit
		offset = c.GetHeader("X-Upload-Offset")
		pos, e := strconv.ParseInt(offset, 10, 64)
		if e != nil || pos < 0 || strconv.FormatInt(pos, 10) != offset {
			requestcorrelation.JSON(c, 400, gin.H{"error": "bad-offset"})
			return
		}
	}
	if route == "uploads" && method == http.MethodPost {
		idem = c.GetHeader("Idempotency-Key")
		if !glaudRequestID.MatchString(idem) {
			requestcorrelation.JSON(c, 400, gin.H{"error": "bad-idempotency-key"})
			return
		}
	}
	if strings.HasSuffix(route, "/complete") {
		state, e := h.authority.State(ctx, subject.UserID)
		if e != nil {
			response.ErrorFrom(c, e)
			return
		}
		lang = state.Preferences.Language
	}
	if c.Request.ContentLength > limit {
		requestcorrelation.JSON(c, 413, gin.H{"error": "too-large"})
		return
	}
	// Each forwarded proof covers at most one 4 MiB chunk. The recording itself
	// never enters AG memory or disk in full.
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, limit+1))
	if err != nil {
		requestcorrelation.JSON(c, 400, gin.H{"error": "body-unreadable"})
		return
	}
	if int64(len(body)) > limit {
		requestcorrelation.JSON(c, 413, gin.H{"error": "too-large"})
		return
	}
	if method == http.MethodPost && len(body) == 0 {
		body = []byte("{}")
	}
	// Reading a slow browser upload can outlive the original grant.
	if method != http.MethodGet && !h.stillGranted(c, subject.UserID, workspace) {
		return
	}
	r, err := h.workerRequest(ctx, workspace, method, route, body, offset, idem, lang)
	if err != nil {
		requestcorrelation.JSON(c, 503, gin.H{"error": "worker-unavailable"})
		return
	}
	defer func() { _ = r.Body.Close() }()
	if r.StatusCode < 200 || r.StatusCode >= 300 {
		// A failed forward may return HTML from a relay. Only transmit short
		// machine-readable errors and preserve expected retry/status semantics.
		var out struct {
			Error string `json:"error"`
		}
		if r.StatusCode < 400 || r.StatusCode > 599 || json.NewDecoder(io.LimitReader(r.Body, 2048)).Decode(&out) != nil || out.Error == "" {
			requestcorrelation.JSON(c, 502, gin.H{"error": "worker-response"})
			return
		}
		requestcorrelation.JSON(c, r.StatusCode, gin.H{"error": out.Error})
		return
	}
	if method != http.MethodGet && method != http.MethodPut && h.db != nil {
		if err = h.syncInventory(ctx, workspace); err != nil {
			requestcorrelation.JSON(c, 503, gin.H{"error": "receipt-pending"})
			return
		}
	}
	if !h.stillGranted(c, subject.UserID, workspace) {
		return
	}
	if disp := r.Header.Get("Content-Disposition"); disp != "" {
		c.Header("Content-Disposition", disp)
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.DataFromReader(r.StatusCode, r.ContentLength, r.Header.Get("Content-Type"), r.Body, nil)
}

func (h *GlaudMediaHandler) workerRequest(ctx context.Context, workspace, method, route string, body []byte, offset, idem, lang string) (*http.Response, error) {
	workspaceRoute := glaudWorkspaceID.MatchString(workspace) && glaudWorkerRoute.MatchString(route)
	serviceProbe := workspace == "service" && method == http.MethodGet && route == "health"
	if h.client == nil || (!workspaceRoute && !serviceProbe) {
		return nil, errors.New("worker unavailable")
	}
	path := "/v1/" + workspace + "/" + route
	req, err := http.NewRequestWithContext(ctx, method, h.base+path, bytes.NewReader(body)) // #nosec G704 -- the constructor pins a loopback origin and the worker route and workspace are allowlisted above.
	if err != nil {
		return nil, err
	}
	nonceBytes := make([]byte, 16)
	if _, err = rand.Read(nonceBytes); err != nil {
		return nil, err
	}
	nonce := hex.EncodeToString(nonceBytes)
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	digest := fmt.Sprintf("%x", sha256.Sum256(body))
	signed := strings.Join([]string{"glaud-ag-v1", method, path, ts, nonce, strconv.Itoa(len(body)), offset, idem, lang, digest}, "\n")
	mac := hmac.New(sha256.New, h.key)
	_, _ = mac.Write([]byte(signed))
	req.Header.Set("X-Glaud-Time", ts)
	req.Header.Set("X-Glaud-Nonce", nonce)
	req.Header.Set("X-Glaud-Signature", hex.EncodeToString(mac.Sum(nil)))
	req.Header.Set("X-Glaud-Digest", digest)
	if offset != "" {
		req.Header.Set("X-Upload-Offset", offset)
	}
	if idem != "" {
		req.Header.Set("Idempotency-Key", idem)
	}
	if lang != "" {
		req.Header.Set("X-Glaud-Language", lang)
	}
	return h.client.Do(req) // #nosec G704 -- fixed loopback SSH transport, validated relative path, redirects disabled.
}

func (h *GlaudMediaHandler) stillGranted(c *gin.Context, id int64, expected string) bool {
	ws, e := h.authority.Workspace(c.Request.Context(), id)
	if e != nil {
		response.ErrorFrom(c, e)
		return false
	}
	if ws != expected {
		response.Forbidden(c, "Glaud access changed")
		return false
	}
	return true
}
