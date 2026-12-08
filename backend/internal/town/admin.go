package town

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// RegisterAdmin must also be mounted inside the application's admin-authenticated route group.
// The handler independently checks the trusted session role, including when mounted in isolation.
func (h *Handler) RegisterAdmin(g *gin.RouterGroup) {
	g.GET("", h.AdminList)
	g.GET("/overview", h.AdminOverview)
	g.GET("/atlas", h.AdminAtlas)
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

// adminScope is every active customer (never an administrator, never a deleted account) with their town when they
// have one. $1 is the search: empty for everybody, else a case-insensitive part of the address or the town's name.
const adminScope = ` FROM users u LEFT JOIN towns t ON t.user_id=u.id WHERE u.deleted_at IS NULL AND u.role<>'admin' AND ($1='' OR u.email ILIKE '%'||$1||'%' OR t.name ILIKE '%'||$1||'%')`

// adminSearch reads the bounded search term shared by the list and the overview.
func adminSearch(c *gin.Context) (string, bool) {
	search := c.Query("search")
	if len(search) > 160 {
		response.BadRequest(c, "Search is too long")
		return "", false
	}
	return search, true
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

// adminProsperity is the prosperity reading the oversight shows for one row: the list and the overview's stage tally
// both use it, so a stage counted in the tally is the stage its row shows.
func (h *Handler) adminProsperity(days []DayUse, points float64, condition string, summary json.RawMessage, settled bool) *ProsperityView {
	activity := h.svc.ladder.EngagementOf(days, h.svc.now())
	up := Upkept{Started: points > 0, Fed: condition == "thriving", Vitality: 1, Kept: h.svc.ladder.HomesFor(points)}
	return h.svc.ladder.prosperity(activity, up, summary, settled)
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
	search, ok := adminSearch(c)
	if !ok {
		return
	}
	items := []AdminTown{}
	result := gin.H{"enabled": h.svc.Enabled(), "items": items, "total": 0, "page": page, "pageSize": 50}
	if !h.svc.Enabled() {
		response.Success(c, result)
		return
	}
	var total int
	if err = h.svc.store.DB.QueryRowContext(c.Request.Context(), `SELECT count(*)`+adminScope, search).Scan(&total); err != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	rows, err := h.svc.store.DB.QueryContext(c.Request.Context(), `SELECT u.id,u.email,COALESCE(t.name,''),COALESCE(t.tier,0),COALESCE(t.points,0),COALESCE(t.condition,'founding'),t.save_gz IS NOT NULL,COALESCE(NOT t.caught_up,false),COALESCE(t.summary,'{}'::jsonb),t.advanced_at`+adminScope+` ORDER BY t.points DESC NULLS LAST,u.id LIMIT 50 OFFSET $2`, search, (page-1)*50)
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
		item.Prosperity = h.adminProsperity(days[item.UserID], item.Points, item.Condition, item.Summary, item.Ready && !item.CatchingUp)
	}
	result["items"], result["total"] = items, total
	response.Success(c, result)
}

// The overview reads at most this many customers per scope, and works out prosperity stages for at most this many
// founded towns; past either bound the response says how much it covers instead of presenting a part as the whole.
const (
	adminOverviewCap = 20000
	adminStagesCap   = 2000
)

// pointsEdges are the overview histogram's bins: half-decades on the 150 · 10ⁿ ladder, so the tier thresholds the
// engine has used since v8 (150, 1,500, 15,000) fall on bin edges. The last bin is open-ended.
var pointsEdges = []float64{0, 15, 50, 150, 500, 1500, 5000, 15000, 50000, 150000, 500000}

// PointsBin counts the towns whose lifetime points fall in [From, To); To is absent on the last, open bin.
type PointsBin struct {
	From  float64  `json:"from"`
	To    *float64 `json:"to"`
	Towns int      `json:"towns"`
}

// PointsSpread is the lifetime points of the founded towns in a scope.
type PointsSpread struct {
	Total  float64     `json:"total"`
	Median float64     `json:"median"`
	P90    float64     `json:"p90"`
	Max    float64     `json:"max"`
	Bins   []PointsBin `json:"bins"`
}

// TownAggregate is one scope of customers at a glance. Customers counts every active customer in the scope;
// Founded those whose town has a save; the tallies and sums cover founded towns only.
type TownAggregate struct {
	Customers  int            `json:"customers"`
	Founded    int            `json:"founded"`
	Unfounded  int            `json:"unfounded"`
	CatchingUp int            `json:"catchingUp"`
	Conditions map[string]int `json:"conditions"`
	Tiers      []int          `json:"tiers"`
	Stages     map[string]int `json:"stages"`
	// StagesCounted is how many founded towns the stage tally covers (all of them, unless past adminStagesCap).
	StagesCounted int          `json:"stagesCounted"`
	Points        PointsSpread `json:"points"`
	Homes         int          `json:"homes"`
	Residents     int          `json:"residents"`
	Buildings     int          `json:"buildings"`
	// Problems sums the "!" markers waiting for the towns' officials.
	Problems      int        `json:"problems"`
	SettledLatest *time.Time `json:"settledLatest,omitempty"`
	SettledOldest *time.Time `json:"settledOldest,omitempty"`
	// Complete is false when the scope held more customers than the overview reads.
	Complete bool `json:"complete"`
}

// AdminTownOverview is the county (every active customer) and, when a search is applied, the customers it matches.
type AdminTownOverview struct {
	Enabled     bool           `json:"enabled"`
	GeneratedAt time.Time      `json:"generatedAt"`
	Search      string         `json:"search"`
	TierFrom    []float64      `json:"tierFrom"`
	County      *TownAggregate `json:"county"`
	Matched     *TownAggregate `json:"matched"`
}

// AdminOverview summarises the county so the page can say what each figure covers: the whole county, the customers
// a search matched, or the 50 rows on screen. Read-only; one scan of the list's own scope per aggregate.
func (h *Handler) AdminOverview(c *gin.Context) {
	if !h.admin(c) {
		return
	}
	search, ok := adminSearch(c)
	if !ok {
		return
	}
	view := AdminTownOverview{Enabled: h.svc.Enabled(), GeneratedAt: h.svc.now().UTC(), Search: search, TierFrom: []float64{}}
	if !view.Enabled {
		response.Success(c, view)
		return
	}
	for _, tier := range h.svc.ladder.Tiers {
		view.TierFrom = append(view.TierFrom, tier.From)
	}
	county, err := h.aggregate(c.Request.Context(), "")
	if err != nil {
		response.InternalError(c, "Town overview unavailable")
		return
	}
	view.County = county
	if search != "" {
		if view.Matched, err = h.aggregate(c.Request.Context(), search); err != nil {
			response.InternalError(c, "Town overview unavailable")
			return
		}
	}
	response.Success(c, view)
}

type overviewRow struct {
	id         int64
	tier       int
	points     float64
	condition  string
	ready      bool
	catchingUp bool
	summary    json.RawMessage
	advanced   *time.Time
}

func (h *Handler) aggregate(ctx context.Context, search string) (*TownAggregate, error) {
	rows, err := h.svc.store.DB.QueryContext(ctx, `SELECT u.id,COALESCE(t.tier,0),COALESCE(t.points,0),COALESCE(t.condition,'founding'),t.save_gz IS NOT NULL,COALESCE(NOT t.caught_up,false),COALESCE(t.summary,'{}'::jsonb),t.advanced_at`+adminScope+` ORDER BY u.id LIMIT $2`, search, adminOverviewCap+1)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	all := []overviewRow{}
	for rows.Next() {
		var r overviewRow
		if err := rows.Scan(&r.id, &r.tier, &r.points, &r.condition, &r.ready, &r.catchingUp, &r.summary, &r.advanced); err != nil {
			return nil, err
		}
		all = append(all, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}
	out := &TownAggregate{Conditions: map[string]int{}, Stages: map[string]int{}, Tiers: make([]int, max(1, len(h.svc.ladder.Tiers))), Complete: len(all) <= adminOverviewCap}
	if len(all) > adminOverviewCap {
		all = all[:adminOverviewCap]
	}
	out.Customers = len(all)
	founded := []overviewRow{}
	for _, r := range all {
		if !r.ready {
			out.Unfounded++
			continue
		}
		founded = append(founded, r)
	}
	out.Founded = len(founded)
	points := make([]float64, 0, len(founded))
	for _, r := range founded {
		out.Conditions[r.condition]++
		out.Tiers[min(len(out.Tiers)-1, max(0, r.tier))]++
		if r.catchingUp {
			out.CatchingUp++
		}
		var summary Summary
		_ = json.Unmarshal(r.summary, &summary)
		out.Homes += summary.Homes
		out.Residents += summary.Residents
		out.Buildings += summary.Buildings
		out.Problems += summary.Problems
		if r.advanced != nil {
			at := r.advanced.UTC()
			if out.SettledLatest == nil || at.After(*out.SettledLatest) {
				out.SettledLatest = &at
			}
			if out.SettledOldest == nil || at.Before(*out.SettledOldest) {
				oldest := at
				out.SettledOldest = &oldest
			}
		}
		points = append(points, math.Max(0, r.points))
	}
	out.Points = spreadOf(points)
	// Stages: the same reading as each row's (adminProsperity), for the founded towns up to adminStagesCap.
	counted := founded
	if len(counted) > adminStagesCap {
		counted = counted[:adminStagesCap]
	}
	ids := make([]int64, 0, len(counted))
	for _, r := range counted {
		ids = append(ids, r.id)
	}
	days, err := h.svc.store.DaysMany(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, r := range counted {
		out.Stages[h.adminProsperity(days[r.id], r.points, r.condition, r.summary, !r.catchingUp).Stage]++
	}
	out.StagesCounted = len(counted)
	return out, nil
}

// spreadOf is the total, quantiles and histogram of a set of lifetime points.
func spreadOf(points []float64) PointsSpread {
	spread := PointsSpread{Bins: make([]PointsBin, len(pointsEdges))}
	for i, from := range pointsEdges {
		spread.Bins[i].From = from
		if i+1 < len(pointsEdges) {
			to := pointsEdges[i+1]
			spread.Bins[i].To = &to
		}
	}
	if len(points) == 0 {
		return spread
	}
	sorted := append([]float64(nil), points...)
	sort.Float64s(sorted)
	at := func(q float64) float64 { return sorted[int(math.Floor(q*float64(len(sorted)-1)))] }
	for _, p := range sorted {
		spread.Total += p
		bin := sort.Search(len(pointsEdges), func(i int) bool { return pointsEdges[i] > p }) - 1
		spread.Bins[max(0, bin)].Towns++
	}
	spread.Total = math.Round(spread.Total*100) / 100
	spread.Median, spread.P90, spread.Max = at(0.5), at(0.9), sorted[len(sorted)-1]
	return spread
}

// adminTarget reads the customer an administrator asked for: active and not an administrator, else 404 alike (an
// administrator, a deleted account and an unknown id are indistinguishable).
func (h *Handler) adminTarget(c *gin.Context) (int64, string, bool) {
	if !h.admin(c) {
		return 0, "", false
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid customer")
		return 0, "", false
	}
	if !h.svc.Enabled() {
		response.NotFound(c, "Town unavailable")
		return 0, "", false
	}
	var email string
	err = h.svc.store.DB.QueryRowContext(c.Request.Context(), `SELECT email FROM users WHERE id=$1 AND deleted_at IS NULL AND role<>'admin'`, id).Scan(&email)
	if errors.Is(err, sql.ErrNoRows) {
		response.NotFound(c, "Customer not found")
		return 0, "", false
	}
	if err != nil {
		response.InternalError(c, "Town unavailable")
		return 0, "", false
	}
	return id, email, true
}

// AdminCustomer names whose town an administrator is reading, as the account stands now.
type AdminCustomer struct {
	UserID int64  `json:"userId"`
	Email  string `json:"email"`
}

// AdminTownDetail is the customer's own town view (read-only, never created here) with the customer it belongs to.
type AdminTownDetail struct {
	TownView
	Customer AdminCustomer `json:"customer"`
}

func (h *Handler) AdminGet(c *gin.Context) {
	id, email, ok := h.adminTarget(c)
	if !ok {
		return
	}
	view, err := h.svc.townView(c.Request.Context(), id, false)
	if err != nil {
		response.InternalError(c, "Town unavailable")
		return
	}
	response.Success(c, AdminTownDetail{TownView: view, Customer: AdminCustomer{UserID: id, Email: email}})
}

func (h *Handler) AdminSave(c *gin.Context) {
	id, _, ok := h.adminTarget(c)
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
