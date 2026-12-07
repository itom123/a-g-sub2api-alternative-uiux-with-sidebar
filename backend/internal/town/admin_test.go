package town

import (
	"database/sql"
	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestAdminOverviewReadOnlyScope(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	ladder, err := LoadLadder()
	require.NoError(t, err)
	svc := &Service{cfg: Config{Enabled: true}, store: Store{DB: db}, ladder: ladder, now: func() time.Time { return time.Date(2026, 12, 7, 0, 0, 0, 0, shanghai) }}
	h := NewHandler(svc, func(*gin.Context) (int64, bool) { return 42, true }, func(*gin.Context) bool { return true })
	r := gin.New()
	h.RegisterAdmin(r.Group("/admin/town"))
	request := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		return w
	}
	// Both overview queries must apply the active-customer restriction; search remains a bound value.
	scope := `u\.deleted_at IS NULL AND u\.role<>'admin'`
	mock.ExpectQuery(`SELECT count\(\*\).*` + scope).WithArgs("needle").WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))
	mock.ExpectQuery(`SELECT u.id,u.email,.*`+scope+`.*LIMIT 50 OFFSET \$2`).WithArgs("needle", 50).
		WillReturnRows(sqlmock.NewRows([]string{"id", "email", "name", "tier", "points", "condition", "ready", "catching", "summary", "advanced"}).AddRow(9, "private@example.test", "Town", 1, 260, "thriving", true, false, []byte(`{"homes":40}`), nil))
	mock.ExpectQuery(`SELECT user_id, bucket_date.*WHERE user_id=ANY`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"user_id", "bucket_date", "requests", "cny", "input", "output", "write", "read"}))
	w := request("/admin/town?page=2&search=needle")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"userId":9`)
	require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	// No town exists: inspection must return without an INSERT, stale update or scheduled tick.
	target := regexp.QuoteMeta(`SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND deleted_at IS NULL AND role<>'admin')`)
	mock.ExpectQuery(target).WithArgs(int64(9)).WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
	mock.ExpectQuery(`SELECT .* FROM towns WHERE user_id = \$1`).WithArgs(int64(9)).WillReturnError(sql.ErrNoRows)
	w = request("/admin/town/9")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"ready":false`)
	for _, id := range []string{"42", "99"} {
		// Administrator and deleted/absent customer targets are indistinguishable to this endpoint.
		n := int64(42)
		if id == "99" {
			n = 99
		}
		mock.ExpectQuery(target).WithArgs(n).WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(false))
		require.Equal(t, 404, request("/admin/town/"+id+"/save").Code)
	}
	require.Equal(t, 400, request("/admin/town?search="+strings.Repeat("x", 161)).Code)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestTownRoleBoundaries(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name, route          string
		admin, authenticated bool
		want                 int
	}{
		{"customer cannot list everybody", "/admin/town", false, true, 403},
		{"customer cannot inspect another save", "/admin/town/2/save", false, true, 403},
		{"anonymous cannot inspect", "/admin/town", true, false, 401},
		{"admin has no personal town view", "/town", true, true, 403},
		{"admin has no personal picture write", "/town/picture", true, true, 403},
		{"admin state does not create a town", "/town/state", true, true, 200},
		{"bounded admin pagination", "/admin/town?page=99999999", true, true, 400},
		{"invalid target", "/admin/town/-1/save", true, true, 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := NewHandler(nil, func(*gin.Context) (int64, bool) { return 42, tc.authenticated }, func(*gin.Context) bool { return tc.admin })
			r := gin.New()
			h.Register(r.Group("/town"))
			h.RegisterAdmin(r.Group("/admin/town"))
			method := "GET"
			if tc.route == "/town/picture" {
				method = "PUT"
			}
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(method, tc.route, nil))
			require.Equal(t, tc.want, w.Code, w.Body.String())
		})
	}
}
