package modelcheck

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type modelCheckHTTPTestBackend struct {
	visible bool

	page           *Page
	pageErr        error
	week           *Week
	weekErr        error
	detail         *Detail
	detailErr      error
	admin          *AdminView
	adminErr       error
	adminDetail    *AdminDetail
	adminDetailErr error
	accountErr     error
	configErr      error
	runErr         error
	stopErr        error
	hiddenErr      error

	pageCalls        int
	weekCalls        int
	detailCalls      int
	adminCalls       int
	configCalls      int
	runCalls         int
	stopCalls        int
	hiddenCalls      int
	adminDetailCalls int
	accountCalls     int
}

func newModelCheckHTTPTestBackend() *modelCheckHTTPTestBackend {
	return &modelCheckHTTPTestBackend{
		visible:     true,
		page:        &Page{Weeks: []Week{}},
		week:        &Week{Models: []WeekModel{}},
		detail:      &Detail{Questions: []QuestionView{}, Replies: []NumbersView{}},
		admin:       &AdminView{Runs: []AdminRun{}, Keys: []KeyView{}, Entries: []string{}, KnownModels: []string{}, Efforts: []string{}},
		adminDetail: &AdminDetail{Replies: []AdminReply{}},
	}
}

func (f *modelCheckHTTPTestBackend) Page(context.Context) (*Page, error) {
	f.pageCalls++
	return f.page, f.pageErr
}

func (f *modelCheckHTTPTestBackend) Week(context.Context, int64) (*Week, error) {
	f.weekCalls++
	return f.week, f.weekErr
}

func (f *modelCheckHTTPTestBackend) Detail(context.Context, int64, string) (*Detail, error) {
	f.detailCalls++
	return f.detail, f.detailErr
}

func (f *modelCheckHTTPTestBackend) Admin(context.Context) (*AdminView, error) {
	f.adminCalls++
	return f.admin, f.adminErr
}

func (f *modelCheckHTTPTestBackend) AdminRunDetail(context.Context, int64) (*AdminDetail, error) {
	f.adminDetailCalls++
	return f.adminDetail, f.adminDetailErr
}

func (f *modelCheckHTTPTestBackend) SetConfig(context.Context, Config) error {
	f.configCalls++
	return f.configErr
}

func (f *modelCheckHTTPTestBackend) RunNow(context.Context, string) error {
	f.runCalls++
	return f.runErr
}

func (f *modelCheckHTTPTestBackend) AccountsPage(context.Context) (*AccountsView, error) {
	f.accountCalls++
	return &AccountsView{Accounts: []AccountView{}}, f.accountErr
}

func (f *modelCheckHTTPTestBackend) AccountTest(context.Context, int64) (*AccountTestView, error) {
	f.accountCalls++
	return &AccountTestView{}, f.accountErr
}

func (f *modelCheckHTTPTestBackend) RunAccounts(context.Context, []int64) error {
	f.accountCalls++
	return f.accountErr
}

func (f *modelCheckHTTPTestBackend) LeaveAccounts(context.Context, []int64) error {
	f.accountCalls++
	return f.accountErr
}

func (f *modelCheckHTTPTestBackend) SetAccountPlan(context.Context, AccountPlan) error {
	f.accountCalls++
	return f.accountErr
}

func (f *modelCheckHTTPTestBackend) Warnings(context.Context) ([]Warning, error) {
	f.accountCalls++
	return []Warning{}, f.accountErr
}

func (f *modelCheckHTTPTestBackend) StopRun(context.Context) error {
	f.stopCalls++
	return f.stopErr
}

func (f *modelCheckHTTPTestBackend) SetHidden(context.Context, int64, bool) error {
	f.hiddenCalls++
	return f.hiddenErr
}

func (f *modelCheckHTTPTestBackend) Visible(context.Context) bool { return f.visible }

func TestUserAccessAndPrivacy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	paths := []string{"/model-check", "/model-check/weeks/1", "/model-check/weeks/1/models/model-a"}
	for _, visible := range []bool{true, false} {
		for _, admin := range []bool{false, true} {
			for _, path := range paths {
				backend := newModelCheckHTTPTestBackend()
				backend.visible = visible
				w := serveModelCheckHTTPTest(t, backend, admin, false, http.MethodGet, path, nil)
				want := http.StatusOK
				if !visible && !admin {
					want = http.StatusNotFound
				}
				require.Equal(t, want, w.Code, "visible=%v admin=%v path=%s", visible, admin, path)
				require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
				if !visible && !admin {
					require.Equal(t, `{"code":404,"message":"Not found"}`, strings.TrimSpace(w.Body.String()))
					require.Zero(t, backend.pageCalls+backend.weekCalls+backend.detailCalls)
				}
			}
		}
	}
}

func TestVisitorGetsAuthStubResponse(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	h := NewHandler(newModelCheckHTTPTestBackend(), func(*gin.Context) bool { return false })
	authStub := func(c *gin.Context) {
		c.AbortWithStatus(http.StatusUnauthorized)
	}
	h.RegisterUser(r.Group("/model-check", authStub))
	for _, path := range []string{"/model-check", "/model-check/weeks/1", "/model-check/weeks/1/models/model-a"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		require.Equal(t, http.StatusUnauthorized, w.Code, path)
	}
}

// The order of routes/admin.go: the hiding stands before the check, which refuses customers with 403 and visitors with 401.
func TestAdminAddressesLookMissingToCustomers(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for role, want := range map[string]int{"visitor": 401, "customer": 404, "admin": 200, "admin without step-up": 403} {
		h := NewHandler(newModelCheckHTTPTestBackend(), func(*gin.Context) bool { return strings.HasPrefix(role, "admin") })
		r := gin.New()
		admin := r.Group("/api/v1/admin", h.HideFromCustomers, func(c *gin.Context) {
			switch role {
			case "visitor":
				c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"message": "Authorization required"})
			case "customer", "admin without step-up":
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"message": "Admin access required"})
			}
		})
		h.RegisterAdmin(admin.Group("/model-check"))
		admin.GET("/other", func(c *gin.Context) { c.Status(http.StatusOK) })
		for _, address := range []string{"GET /model-check", "GET /model-check/runs/1", "PUT /model-check/runs/1", "PUT /model-check/config", "POST /model-check/run", "POST /model-check/stop"} {
			method, path, _ := strings.Cut(address, " ")
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(method, "/api/v1/admin"+path, strings.NewReader("{}")))
			if role == "admin" {
				require.NotContains(t, []int{401, 403, 404}, w.Code, address)
				continue
			}
			require.Equal(t, want, w.Code, "%s %s", role, address)
			if role == "customer" {
				require.Equal(t, `{"code":404,"message":"Not found"}`, w.Body.String())
			}
		}
		if role == "customer" {
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/admin/other", nil))
			require.Equal(t, http.StatusForbidden, w.Code, "other addresses keep their answer")
		}
	}
}

func TestEveryAdminAddressRequiresAdministrator(t *testing.T) {
	paths := []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/admin/model-check", ""},
		{http.MethodPut, "/admin/model-check/config", `{}`},
		{http.MethodPost, "/admin/model-check/run", `{"model":"model-a"}`},
		{http.MethodPost, "/admin/model-check/stop", ""},
		{http.MethodPut, "/admin/model-check/runs/1", `{"hidden":true}`},
		{http.MethodGet, "/admin/model-check/runs/1", ""},
		{http.MethodGet, "/admin/model-check/accounts", ""},
		{http.MethodGet, "/admin/model-check/accounts/tests/1", ""},
		{http.MethodGet, "/admin/model-check/accounts/warnings", ""},
		{http.MethodPut, "/admin/model-check/accounts/plan", `{"enabled":true,"every":24,"strange":24,"own":{}}`},
		{http.MethodPost, "/admin/model-check/accounts/run", `{"accounts":[1]}`},
		{http.MethodPost, "/admin/model-check/accounts/leave", `{"accounts":[1]}`},
	}
	for _, route := range paths {
		w := serveModelCheckHTTPTest(t, newModelCheckHTTPTestBackend(), false, true, route.method, route.path, strings.NewReader(route.body))
		require.Equal(t, http.StatusForbidden, w.Code, route.path)
		require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	}
}

func TestNilBackendStatusDependsOnRole(t *testing.T) {
	user := serveModelCheckHTTPTest(t, nil, false, true, http.MethodGet, "/model-check", nil)
	require.Equal(t, http.StatusNotFound, user.Code)
	admin := serveModelCheckHTTPTest(t, nil, true, true, http.MethodGet, "/admin/model-check", nil)
	require.Equal(t, http.StatusServiceUnavailable, admin.Code)
	adminOnUserRoute := serveModelCheckHTTPTest(t, nil, true, true, http.MethodGet, "/model-check", nil)
	require.Equal(t, http.StatusServiceUnavailable, adminOnUserRoute.Code)
}

func TestAdminRoutesDecodeStrictJSON(t *testing.T) {
	backend := newModelCheckHTTPTestBackend()
	unknown := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPost, "/admin/model-check/run", strings.NewReader(`{"model":"model-a","extra":1}`))
	require.Equal(t, http.StatusBadRequest, unknown.Code)
	require.Zero(t, backend.runCalls)

	tooLarge := `{"model":"` + strings.Repeat("a", maxJSONBody) + `"}`
	large := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPost, "/admin/model-check/run", strings.NewReader(tooLarge))
	require.Equal(t, http.StatusBadRequest, large.Code)
	require.Zero(t, backend.runCalls)

	badConfig := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPut, "/admin/model-check/config", strings.NewReader(`{"unknown":true}`))
	require.Equal(t, http.StatusBadRequest, badConfig.Code)
	require.Zero(t, backend.configCalls)

	badHidden := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPut, "/admin/model-check/runs/1", strings.NewReader(`{"hidden":true,"extra":false}`))
	require.Equal(t, http.StatusBadRequest, badHidden.Code)
	require.Zero(t, backend.hiddenCalls)

	for path, body := range map[string]string{"POST /admin/model-check/accounts/run": `{"accounts":[]}`, "PUT /admin/model-check/accounts/plan": `{"every":24,"extra":1}`} {
		method, path, _ := strings.Cut(path, " ")
		require.Equal(t, http.StatusBadRequest, serveModelCheckHTTPTest(t, backend, true, true, method, path, strings.NewReader(body)).Code)
	}
	require.Zero(t, backend.accountCalls)
	plan := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPut, "/admin/model-check/accounts/plan", strings.NewReader(`{"enabled":true,"every":24,"strange":6,"own":{"4":0}}`))
	require.Equal(t, http.StatusOK, plan.Code, plan.Body.String())

	badStop := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPost, "/admin/model-check/stop", strings.NewReader(`{"extra":false}`))
	require.Equal(t, http.StatusBadRequest, badStop.Code)
	require.Zero(t, backend.stopCalls)
}

func TestAdminErrorsAndInvalidConfiguration(t *testing.T) {
	backend := newModelCheckHTTPTestBackend()
	backend.configErr = Invalid{Reason: "choose the internal key first"}
	w := serveModelCheckHTTPTest(t, backend, true, true, http.MethodPut, "/admin/model-check/config", strings.NewReader(`{}`))
	require.Equal(t, http.StatusBadRequest, w.Code)
	require.Contains(t, w.Body.String(), "choose the internal key first")

	backend.runErr = ErrBusy
	w = serveModelCheckHTTPTest(t, backend, true, true, http.MethodPost, "/admin/model-check/run", strings.NewReader(`{"model":"model-a"}`))
	require.Equal(t, http.StatusConflict, w.Code)

	backend.weekErr = errors.New("provider address must stay private")
	w = serveModelCheckHTTPTest(t, backend, false, true, http.MethodGet, "/model-check/weeks/1", nil)
	require.Equal(t, http.StatusInternalServerError, w.Code)
	require.NotContains(t, w.Body.String(), "provider address")
}

func serveModelCheckHTTPTest(t *testing.T, backend Backend, admin, _ bool, method, path string, body *strings.Reader) *httptest.ResponseRecorder {
	t.Helper()
	r := gin.New()
	h := NewHandler(backend, func(*gin.Context) bool { return admin })
	h.RegisterUser(r.Group("/model-check"))
	h.RegisterAdmin(r.Group("/admin/model-check"))
	w := httptest.NewRecorder()
	var requestBody bytes.Buffer
	if body != nil {
		_, err := requestBody.ReadFrom(body)
		require.NoError(t, err)
	}
	var request *http.Request
	if body == nil {
		request = httptest.NewRequest(method, path, nil)
	} else {
		request = httptest.NewRequest(method, path, &requestBody)
	}
	r.ServeHTTP(w, request)
	return w
}
