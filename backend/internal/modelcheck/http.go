package modelcheck

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

const maxJSONBody = 64 * 1024

type Backend interface {
	Page(ctx context.Context) (*Page, error)
	Week(ctx context.Context, id int64) (*Week, error)
	Detail(ctx context.Context, id int64, model string) (*Detail, error)
	Admin(ctx context.Context) (*AdminView, error)
	AdminRunDetail(ctx context.Context, id int64) (*AdminDetail, error)
	SetConfig(ctx context.Context, c Config) error
	RunNow(ctx context.Context, model string) error
	AccountsPage(ctx context.Context) (*AccountsView, error)
	AccountTest(ctx context.Context, id int64) (*AccountTestView, error)
	RunAccounts(ctx context.Context, ids []int64) error
	LeaveAccounts(ctx context.Context, ids []int64) error
	SetAccountPlan(ctx context.Context, plan AccountPlan) error
	Warnings(ctx context.Context) ([]Warning, error)
	StopRun(ctx context.Context) error
	SetHidden(ctx context.Context, id int64, hidden bool) error
	Visible(ctx context.Context) bool
}

type Invalid struct{ Reason string }

func (e Invalid) Error() string { return e.Reason }

type Handler struct {
	backend Backend
	isAdmin func(*gin.Context) bool
}

func NewHandler(b Backend, isAdmin func(*gin.Context) bool) *Handler {
	return &Handler{backend: b, isAdmin: isAdmin}
}

func (h *Handler) RegisterUser(g *gin.RouterGroup) {
	g.GET("", h.userPage)
	g.GET("/weeks/:id", h.userWeek)
	g.GET("/weeks/:id/models/:model", h.userDetail)
}

func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("", h.adminPage)
	g.PUT("/config", h.setConfig)
	g.POST("/run", h.runNow)
	g.POST("/stop", h.stopRun)
	g.GET("/accounts", h.accounts)
	g.GET("/accounts/tests/:id", h.accountTest)
	g.GET("/accounts/warnings", h.warnings)
	g.PUT("/accounts/plan", h.setAccountPlan)
	g.POST("/accounts/run", h.queueAccounts(Backend.RunAccounts))
	g.POST("/accounts/leave", h.queueAccounts(Backend.LeaveAccounts))
	g.PUT("/runs/:id", h.setHidden)
	g.GET("/runs/:id", h.adminRunDetail)
}

// HideFromCustomers stands before the check for administrators. To a customer the administrators' addresses of this feature
// must look like all of its addresses: not found, instead of forbidden.
func (h *Handler) HideFromCustomers(c *gin.Context) {
	if strings.Contains(c.FullPath(), "/admin/model-check") {
		c.Writer = &hidingWriter{ResponseWriter: c.Writer, hide: func() bool { return !h.isAdministrator(c) }}
	}
}

type hidingWriter struct {
	gin.ResponseWriter
	hide   func() bool
	hidden bool
}

func (w *hidingWriter) WriteHeader(code int) {
	if code == http.StatusForbidden && w.hide() {
		code, w.hidden = http.StatusNotFound, true
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *hidingWriter) Write(body []byte) (int, error) {
	if !w.hidden {
		return w.ResponseWriter.Write(body)
	}
	if _, err := w.ResponseWriter.Write([]byte(`{"code":404,"message":"Not found"}`)); err != nil {
		return 0, err
	}
	return len(body), nil
}

func (h *Handler) userPage(c *gin.Context) {
	if !h.userAllowed(c) {
		return
	}
	page, err := h.backend.Page(c.Request.Context())
	if err != nil {
		userError(c, err)
		return
	}
	if page == nil {
		response.InternalError(c, "Model check unavailable")
		return
	}
	admin := h.isAdministrator(c)
	page.AdminOnly = admin && !h.backend.Visible(c.Request.Context())
	response.Success(c, page)
}

func (h *Handler) userWeek(c *gin.Context) {
	if !h.userAllowed(c) {
		return
	}
	id, ok := userID(c)
	if !ok {
		response.NotFound(c, "Not found")
		return
	}
	week, err := h.backend.Week(c.Request.Context(), id)
	if err != nil {
		userError(c, err)
		return
	}
	if week == nil {
		response.NotFound(c, "Not found")
		return
	}
	response.Success(c, week)
}

func (h *Handler) userDetail(c *gin.Context) {
	if !h.userAllowed(c) {
		return
	}
	id, ok := userID(c)
	if !ok {
		response.NotFound(c, "Not found")
		return
	}
	detail, err := h.backend.Detail(c.Request.Context(), id, c.Param("model"))
	if err != nil {
		userError(c, err)
		return
	}
	if detail == nil {
		response.NotFound(c, "Not found")
		return
	}
	response.Success(c, detail)
}

func (h *Handler) adminPage(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	view, err := h.backend.Admin(c.Request.Context())
	if err != nil {
		adminError(c, err)
		return
	}
	if view == nil {
		response.Error(c, http.StatusServiceUnavailable, "Model check unavailable")
		return
	}
	response.Success(c, view)
}

func (h *Handler) setConfig(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	var config *Config
	if err := decodeJSON(c, &config); err != nil || config == nil {
		response.BadRequest(c, "Invalid configuration")
		return
	}
	if err := h.backend.SetConfig(c.Request.Context(), *config); err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, nil)
}

func (h *Handler) runNow(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	var request struct {
		Model *string `json:"model"`
	}
	if err := decodeJSON(c, &request); err != nil || request.Model == nil || strings.TrimSpace(*request.Model) == "" {
		response.BadRequest(c, "Invalid model")
		return
	}
	if err := h.backend.RunNow(c.Request.Context(), strings.TrimSpace(*request.Model)); err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, nil)
}

func (h *Handler) accounts(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	view, err := h.backend.AccountsPage(c.Request.Context())
	if err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, view)
}

func (h *Handler) accountTest(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	id, ok := adminID(c)
	if !ok {
		response.BadRequest(c, "Invalid test id")
		return
	}
	test, err := h.backend.AccountTest(c.Request.Context(), id)
	if err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, test)
}

func (h *Handler) warnings(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	list, err := h.backend.Warnings(c.Request.Context())
	if err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, list)
}

func (h *Handler) setAccountPlan(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	var plan *AccountPlan
	if err := decodeJSON(c, &plan); err != nil || plan == nil {
		response.BadRequest(c, "Invalid plan")
		return
	}
	if err := h.backend.SetAccountPlan(c.Request.Context(), *plan); err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, nil)
}

func (h *Handler) queueAccounts(change func(Backend, context.Context, []int64) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !h.adminAllowed(c) {
			return
		}
		var request struct {
			Accounts []int64 `json:"accounts"`
		}
		if err := decodeJSON(c, &request); err != nil || len(request.Accounts) == 0 || len(request.Accounts) > maxOwn {
			response.BadRequest(c, "Invalid accounts")
			return
		}
		if err := change(h.backend, c.Request.Context(), request.Accounts); err != nil {
			adminError(c, err)
			return
		}
		response.Success(c, nil)
	}
}

func (h *Handler) stopRun(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	if err := validateOptionalJSON(c); err != nil {
		response.BadRequest(c, "Invalid request body")
		return
	}
	if err := h.backend.StopRun(c.Request.Context()); err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, nil)
}

func (h *Handler) setHidden(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	id, ok := adminID(c)
	if !ok {
		response.BadRequest(c, "Invalid run id")
		return
	}
	var request struct {
		Hidden *bool `json:"hidden"`
	}
	if err := decodeJSON(c, &request); err != nil || request.Hidden == nil {
		response.BadRequest(c, "Invalid hidden value")
		return
	}
	if err := h.backend.SetHidden(c.Request.Context(), id, *request.Hidden); err != nil {
		adminError(c, err)
		return
	}
	response.Success(c, nil)
}

func (h *Handler) adminRunDetail(c *gin.Context) {
	if !h.adminAllowed(c) {
		return
	}
	id, ok := adminID(c)
	if !ok {
		response.BadRequest(c, "Invalid run id")
		return
	}
	detail, err := h.backend.AdminRunDetail(c.Request.Context(), id)
	if err != nil {
		adminError(c, err)
		return
	}
	if detail == nil {
		response.NotFound(c, "Not found")
		return
	}
	response.Success(c, detail)
}

func (h *Handler) userAllowed(c *gin.Context) bool {
	noStore(c)
	if h.backend == nil {
		if h.isAdministrator(c) {
			response.Error(c, http.StatusServiceUnavailable, "Model check unavailable")
		} else {
			response.NotFound(c, "Not found")
		}
		return false
	}
	if !h.isAdministrator(c) && !h.backend.Visible(c.Request.Context()) {
		response.NotFound(c, "Not found")
		return false
	}
	return true
}

func (h *Handler) adminAllowed(c *gin.Context) bool {
	noStore(c)
	if !h.isAdministrator(c) {
		response.Forbidden(c, "Administrator access required")
		return false
	}
	if h.backend == nil {
		response.Error(c, http.StatusServiceUnavailable, "Model check unavailable")
		return false
	}
	return true
}

func (h *Handler) isAdministrator(c *gin.Context) bool {
	return h.isAdmin != nil && h.isAdmin(c)
}

func noStore(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
}

func userID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	return id, err == nil && id > 0
}

func adminID(c *gin.Context) (int64, bool) {
	return userID(c)
}

func decodeJSON(c *gin.Context, value any) error {
	body := http.MaxBytesReader(c.Writer, c.Request.Body, maxJSONBody)
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		if err == nil {
			return errors.New("multiple JSON values")
		}
		return err
	}
	return nil
}

func validateOptionalJSON(c *gin.Context) error {
	if c.Request.Body == nil || c.Request.Body == http.NoBody {
		return nil
	}
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxJSONBody))
	decoder.DisallowUnknownFields()
	var empty struct{}
	if err := decoder.Decode(&empty); err != nil {
		if err == io.EOF {
			return nil
		}
		return err
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		if err == nil {
			return errors.New("multiple JSON values")
		}
		return err
	}
	return nil
}

func userError(c *gin.Context, err error) {
	if errors.Is(err, ErrNotFound) {
		response.NotFound(c, "Not found")
		return
	}
	response.InternalError(c, "Model check unavailable")
}

func adminError(c *gin.Context, err error) {
	if reason, ok := invalidError(err); ok {
		if reason == "" {
			reason = "Invalid request"
		}
		response.BadRequest(c, reason)
		return
	}
	switch {
	case errors.Is(err, ErrNotFound):
		response.NotFound(c, "Not found")
	case errors.Is(err, ErrBusy):
		response.Error(c, http.StatusConflict, "A model check is already open")
	default:
		response.InternalError(c, "Model check unavailable")
	}
}

func invalidError(err error) (string, bool) {
	var invalid Invalid
	if errors.As(err, &invalid) {
		return invalid.Reason, true
	}
	var invalidPointer *Invalid
	if errors.As(err, &invalidPointer) && invalidPointer != nil {
		return invalidPointer.Reason, true
	}
	return "", false
}
