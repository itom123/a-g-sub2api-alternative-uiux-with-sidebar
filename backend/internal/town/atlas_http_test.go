package town

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestAtlasHTTPReadOnlyScopeAndRouteOrigin(t *testing.T) {
	s, db, ids, p := atlasFixture(t)
	tx, err := db.BeginTx(t.Context(), &sql.TxOptions{ReadOnly: true})
	require.NoError(t, err)
	defer func() { _ = tx.Rollback() }()
	reader := NewService(db, Config{})
	reader.cfg = s.cfg
	reader.store.txReader = tx
	reader.atlas = p
	reader.now = s.now
	actor, role := int64(1), "user"
	h := NewHandler(reader, func(*gin.Context) (int64, bool) { return actor, actor > 0 }, func(*gin.Context) bool { return role == "admin" })
	r := gin.New()
	h.Register(r.Group("/town"))
	h.RegisterAdmin(r.Group("/admin/town"))
	get := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		require.Contains(t, w.Header().Get("Cache-Control"), "no-store")
		return w
	}
	w := get("/town/atlas")
	require.Equal(t, 200, w.Code)
	require.NotContains(t, w.Body.String(), "quantity")
	require.NotContains(t, w.Body.String(), "email")
	require.Equal(t, 403, get("/admin/town/atlas").Code)
	w = get("/town/atlas/route?to=" + ids[2] + "&from=" + ids[3] + "&weather=snow")
	require.Equal(t, 200, w.Code)
	var result struct {
		Data AtlasRoute `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &result))
	require.Equal(t, ids[1], result.Data.From)
	require.Equal(t, ids[2], result.Data.To)
	require.Equal(t, 400, get("/town/atlas/route?to=2").Code)
	actor, role = 9, "admin"
	require.Equal(t, 200, get("/admin/town/atlas").Code)
	// Administrators play their own towns since 8 December 2026: one without a town yet reads the atlas
	// as any such account does (nothing of its own), and has no route to plan.
	require.Equal(t, 200, get("/town/atlas").Code)
	require.Equal(t, 409, get("/town/atlas/route?to="+ids[1]).Code)
	actor, role = 0, ""
	require.Equal(t, 401, get("/town/atlas").Code)
	require.Equal(t, 401, get("/admin/town/atlas").Code)
	var n int
	require.NoError(t, tx.QueryRow(`SELECT count(*) FROM towns`).Scan(&n))
	require.Equal(t, 4, n, "reading the atlas, as overseer or as an account, never founds a town")
}
