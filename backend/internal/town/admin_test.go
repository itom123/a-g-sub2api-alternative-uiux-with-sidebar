package town

import (
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// Both the list and the overview keep to active accounts, administrators among them since 8 December
// 2026 (they play their own towns too); the search stays a bound value.
const adminScopePattern = `u\.deleted_at IS NULL AND \(\$1=''`

var adminTargetQuery = regexp.QuoteMeta(`SELECT email FROM users WHERE id=$1 AND deleted_at IS NULL`)

func adminFixture(t *testing.T) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	ladder, err := LoadLadder()
	require.NoError(t, err)
	svc := &Service{cfg: Config{Enabled: true}, store: Store{DB: db}, ladder: ladder, now: func() time.Time { return time.Date(2026, 12, 7, 0, 0, 0, 0, shanghai) }}
	h := NewHandler(svc, func(*gin.Context) (int64, bool) { return 42, true }, func(*gin.Context) bool { return true })
	r := gin.New()
	h.RegisterAdmin(r.Group("/admin/town"))
	return r, mock, func() { _ = db.Close() }
}

func get(r *gin.Engine, path string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
	return w
}

func TestAdminOverviewReadOnlyScope(t *testing.T) {
	r, mock, done := adminFixture(t)
	defer done()
	mock.ExpectQuery(`SELECT count\(\*\).*` + adminScopePattern).WithArgs("needle").WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))
	mock.ExpectQuery(`SELECT u.id,u.email,.*`+adminScopePattern+`.*LIMIT 50 OFFSET \$2`).WithArgs("needle", 50).
		WillReturnRows(sqlmock.NewRows([]string{"id", "email", "name", "tier", "points", "condition", "ready", "catching", "summary", "advanced"}).AddRow(9, "private@example.test", "Town", 1, 260, "thriving", true, false, []byte(`{"homes":40}`), nil))
	mock.ExpectQuery(`SELECT user_id, bucket_date.*WHERE user_id=ANY`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"user_id", "bucket_date", "requests", "cny", "input", "output", "write", "read"}))
	w := get(r, "/admin/town?page=2&search=needle")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"userId":9`)
	require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	// No town exists: inspection must return without an INSERT, stale update or scheduled tick, and names the
	// customer as the account stands now.
	mock.ExpectQuery(adminTargetQuery).WithArgs(int64(9)).WillReturnRows(sqlmock.NewRows([]string{"email"}).AddRow("now@example.test"))
	mock.ExpectQuery(`SELECT .* FROM towns WHERE user_id = \$1`).WithArgs(int64(9)).WillReturnError(sql.ErrNoRows)
	w = get(r, "/admin/town/9")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"ready":false`)
	require.Contains(t, w.Body.String(), `"customer":{"userId":9,"email":"now@example.test"}`)
	for _, id := range []string{"42", "99"} {
		// Administrator and deleted/absent customer targets are indistinguishable to this endpoint.
		n := int64(42)
		if id == "99" {
			n = 99
		}
		mock.ExpectQuery(adminTargetQuery).WithArgs(n).WillReturnError(sql.ErrNoRows)
		require.Equal(t, 404, get(r, "/admin/town/"+id+"/save").Code)
		mock.ExpectQuery(adminTargetQuery).WithArgs(n).WillReturnError(sql.ErrNoRows)
		require.Equal(t, 404, get(r, "/admin/town/"+id).Code)
	}
	require.Equal(t, 400, get(r, "/admin/town?search="+strings.Repeat("x", 161)).Code)
	require.Equal(t, 400, get(r, "/admin/town/overview?search="+strings.Repeat("x", 161)).Code)
	require.NoError(t, mock.ExpectationsWereMet())
}

func overviewRows() *sqlmock.Rows {
	at := time.Date(2026, 12, 7, 20, 41, 0, 0, time.UTC)
	earlier := at.Add(-3 * time.Hour)
	return sqlmock.NewRows([]string{"id", "tier", "points", "condition", "ready", "catching", "summary", "advanced"}).
		AddRow(1, 3, 20000, "thriving", true, false, []byte(`{"homes":120,"residents":480,"buildings":40,"problems":2}`), at).
		AddRow(2, 1, 400, "hungry", true, false, []byte(`{"homes":20,"residents":60,"buildings":6}`), earlier).
		AddRow(3, 0, 12, "famine", true, true, []byte(`{"homes":3,"residents":9,"buildings":1,"problems":1}`), nil).
		AddRow(4, 0, 0, "founding", false, false, []byte(`{}`), nil)
}

func TestAdminOverviewStatesItsScope(t *testing.T) {
	r, mock, done := adminFixture(t)
	defer done()
	// The county is everybody (search ''), read once, bounded; the matched scope repeats the same scan with the term.
	mock.ExpectQuery(`SELECT u.id,COALESCE\(t.tier,0\).*`+adminScopePattern+`.*ORDER BY u.id LIMIT \$2`).WithArgs("", adminOverviewCap+1).WillReturnRows(overviewRows())
	mock.ExpectQuery(`SELECT user_id, bucket_date.*WHERE user_id=ANY`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"user_id", "bucket_date", "requests", "cny", "input", "output", "write", "read"}))
	mock.ExpectQuery(`SELECT u.id,COALESCE\(t.tier,0\).*`+adminScopePattern+`.*ORDER BY u.id LIMIT \$2`).WithArgs("青", adminOverviewCap+1).
		WillReturnRows(sqlmock.NewRows([]string{"id", "tier", "points", "condition", "ready", "catching", "summary", "advanced"}).AddRow(2, 1, 400, "hungry", true, false, []byte(`{"homes":20}`), nil))
	mock.ExpectQuery(`SELECT user_id, bucket_date.*WHERE user_id=ANY`).WithArgs(sqlmock.AnyArg()).WillReturnRows(sqlmock.NewRows([]string{"user_id", "bucket_date", "requests", "cny", "input", "output", "write", "read"}))
	w := get(r, "/admin/town/overview?search=%E9%9D%92")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Equal(t, "private, no-store", w.Header().Get("Cache-Control"))
	var body struct {
		Data AdminTownOverview `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
	view := body.Data
	require.True(t, view.Enabled)
	require.Equal(t, "青", view.Search)
	// Twelve levels since ag-town-18 (owner, 8 December 2026).
	require.Equal(t, []float64{0, 150, 1500, 15000, 30000, 60000, 100000, 160000, 250000, 400000, 650000, 1e6}, view.TierFrom)
	county := view.County
	require.NotNil(t, county)
	require.True(t, county.Complete)
	require.Equal(t, 4, county.Customers)
	require.Equal(t, 3, county.Founded)
	require.Equal(t, 1, county.Unfounded)
	require.Equal(t, 1, county.CatchingUp)
	require.Equal(t, map[string]int{"thriving": 1, "hungry": 1, "famine": 1}, county.Conditions)
	require.Equal(t, []int{1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0}, county.Tiers, "one bin for each of the twelve levels")
	require.Equal(t, 3, county.StagesCounted)
	stages := 0
	for _, n := range county.Stages {
		stages += n
	}
	require.Equal(t, 3, stages, "every founded town has exactly one stage")
	require.Equal(t, 143, county.Homes)
	require.Equal(t, 549, county.Residents)
	require.Equal(t, 3, county.Problems)
	require.Equal(t, 20412.0, county.Points.Total)
	require.Equal(t, 400.0, county.Points.Median)
	require.Equal(t, 20000.0, county.Points.Max)
	require.NotNil(t, county.SettledLatest)
	require.NotNil(t, county.SettledOldest)
	require.True(t, county.SettledOldest.Before(*county.SettledLatest))
	// 12 → [0,15), 400 → [150,500), 20,000 → [15,000, 50,000).
	bins := map[float64]int{}
	for _, bin := range county.Points.Bins {
		bins[bin.From] = bin.Towns
	}
	require.Equal(t, map[float64]int{0: 1, 15: 0, 50: 0, 150: 1, 500: 0, 1500: 0, 5000: 0, 15000: 1, 50000: 0, 150000: 0, 500000: 0}, bins)
	require.Nil(t, county.Points.Bins[len(county.Points.Bins)-1].To, "the last bin is open")
	require.NotNil(t, view.Matched)
	require.Equal(t, 1, view.Matched.Customers)
	require.Equal(t, map[string]int{"hungry": 1}, view.Matched.Conditions)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAdminOverviewWithoutSearchHasNoMatchedScope(t *testing.T) {
	r, mock, done := adminFixture(t)
	defer done()
	// An empty county reads no usage days at all.
	mock.ExpectQuery(`SELECT u.id,COALESCE\(t.tier,0\)`).WithArgs("", adminOverviewCap+1).WillReturnRows(sqlmock.NewRows([]string{"id", "tier", "points", "condition", "ready", "catching", "summary", "advanced"}))
	w := get(r, "/admin/town/overview")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"matched":null`)
	require.Contains(t, w.Body.String(), `"customers":0`)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestSpreadOfQuantilesAndBins(t *testing.T) {
	spread := spreadOf([]float64{1, 2, 3, 4, 5, 6, 7, 8, 9, 600000})
	require.Equal(t, 5.0, spread.Median)
	require.Equal(t, 9.0, spread.P90)
	require.Equal(t, 600000.0, spread.Max)
	require.Equal(t, 9, spread.Bins[0].Towns)
	require.Equal(t, 1, spread.Bins[len(spread.Bins)-1].Towns, "past the last edge counts in the open bin")
	empty := spreadOf(nil)
	require.Len(t, empty.Bins, len(pointsEdges))
	require.Zero(t, empty.Total)
}

func TestTownRoleBoundaries(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name, route          string
		admin, authenticated bool
		want                 int
	}{
		{"customer cannot list everybody", "/admin/town", false, true, 403},
		{"customer cannot read the county overview", "/admin/town/overview", false, true, 403},
		{"anonymous cannot read the county overview", "/admin/town/overview", true, false, 401},
		{"customer cannot inspect another save", "/admin/town/2/save", false, true, 403},
		{"anonymous cannot inspect", "/admin/town", true, false, 401},
		// Administrators play their own towns since 8 December 2026: the same answers as a customer's.
		{"admin opens their own town as a customer does", "/town", true, true, 200},
		{"customer opens their own town", "/town", false, true, 200},
		{"admin's own picture write is a customer's", "/town/picture", true, true, 404},
		{"customer's picture write", "/town/picture", false, true, 404},
		{"admin state", "/town/state", true, true, 200},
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
