package service

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

// modelStore is the settings table and the workspace list behind database/sql. A transaction holds the row lock until
// it ends and leaves nothing behind when it is rolled back.
type modelStore struct {
	mu       sync.Mutex
	row      sync.Mutex
	settings map[string]string
	cells    []openClawModelCell
	writes   int
}

func (d *modelStore) Connect(context.Context) (driver.Conn, error) { return &modelConn{store: d}, nil }
func (d *modelStore) Driver() driver.Driver                        { return nil }

type modelConn struct {
	store  *modelStore
	before map[string]string
}

func (c *modelConn) Prepare(string) (driver.Stmt, error) { return nil, errors.New("not used") }
func (c *modelConn) Close() error                        { return nil }
func (c *modelConn) Begin() (driver.Tx, error) {
	c.store.row.Lock()
	c.store.mu.Lock()
	defer c.store.mu.Unlock()
	c.before = maps.Clone(c.store.settings)
	return c, nil
}
func (c *modelConn) Commit() error { c.store.row.Unlock(); return nil }
func (c *modelConn) Rollback() error {
	c.store.mu.Lock()
	c.store.settings = c.before
	c.store.mu.Unlock()
	c.store.row.Unlock()
	return nil
}

func textArg(args []driver.NamedValue, index int) string {
	text, _ := args[index].Value.(string)
	return text
}

func (c *modelConn) ExecContext(_ context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	c.store.mu.Lock()
	defer c.store.mu.Unlock()
	key := textArg(args, 0)
	if strings.HasPrefix(query, "INSERT INTO settings") {
		if _, ok := c.store.settings[key]; !ok {
			c.store.settings[key] = ""
		}
		return driver.RowsAffected(1), nil
	}
	c.store.settings[key] = textArg(args, 1)
	c.store.writes++
	return driver.RowsAffected(1), nil
}

func (c *modelConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	c.store.mu.Lock()
	defer c.store.mu.Unlock()
	switch {
	case strings.HasPrefix(query, "SELECT value FROM settings"):
		if value, ok := c.store.settings[textArg(args, 0)]; ok {
			return &modelRows{columns: 1, rows: [][]driver.Value{{value}}}, nil
		}
		return &modelRows{columns: 1}, nil
	case strings.HasPrefix(query, "SELECT deletion_scheduled_at"):
		return &modelRows{columns: 1, rows: [][]driver.Value{{nil}}}, nil
	}
	rows := &modelRows{columns: 3}
	for i, cell := range c.store.cells {
		if len(args) == 0 || args[0].Value == int64(i+1) {
			rows.rows = append(rows.rows, []driver.Value{cell.tenant, cell.apiKeyID, map[bool]string{true: "running", false: "stopped"}[cell.live]})
		}
	}
	return rows, nil
}

type modelRows struct {
	columns int
	rows    [][]driver.Value
}

func (r *modelRows) Columns() []string { return make([]string, r.columns) }
func (r *modelRows) Close() error      { return nil }
func (r *modelRows) Next(dest []driver.Value) error {
	if len(r.rows) == 0 {
		return io.EOF
	}
	copy(dest, r.rows[0])
	r.rows = r.rows[1:]
	return nil
}

// modelFleet answers as the worker does (openclawworker/cell_models.go).
type modelFleet struct {
	OpenClawFleetClient
	mu     sync.Mutex
	cells  map[string]*OpenClawCellModels
	fail   map[string]error
	writes []string
}

func (f *modelFleet) Enabled() bool { return true }

func (f *modelFleet) Models(_ context.Context, tenant string, chats bool) (OpenClawCellModels, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	cell := *f.cells[tenant]
	if !chats {
		cell.Chats = nil
	}
	return cell, nil
}

func (f *modelFleet) ApplyModels(_ context.Context, tenant string, mapping OpenClawModelMapping) (OpenClawCellModels, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes = append(f.writes, tenant)
	if err := f.fail[tenant]; err != nil {
		return OpenClawCellModels{}, err
	}
	cell := f.cells[tenant]
	cell.Models = nil
	for _, model := range mapping.Models {
		cell.Models = append(cell.Models, model.Model)
	}
	if mapping.SetDefault || !slices.Contains(cell.Models, cell.Default) {
		cell.Default = mapping.DefaultModel
	}
	cell.Key = openClawKeyMark(mapping.APIKey)
	return OpenClawCellModels{Default: cell.Default, Models: cell.Models, Agents: cell.Agents, Key: cell.Key}, nil
}

func (f *modelFleet) defaults() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []string
	for _, tenant := range slices.Sorted(maps.Keys(f.cells)) {
		out = append(out, f.cells[tenant].Default)
	}
	return out
}

type modelKeys struct {
	APIKeyRepository
	keys map[int64]string
}

func (r *modelKeys) GetByID(_ context.Context, id int64) (*APIKey, error) {
	return &APIKey{ID: id, Key: r.keys[id]}, nil
}

type modelCatalog struct{ served []string }

func (c *modelCatalog) GetAvailableModels(context.Context, *int64, string) []string { return c.served }

type modelLab struct {
	*OpenClawService
	store   *modelStore
	fleet   *modelFleet
	group   *Group
	keys    *modelKeys
	catalog *modelCatalog
}

const (
	cellA = "u1-aaaaaaaaaaaa"
	cellB = "u2-bbbbbbbbbbbb"
	cellC = "u3-cccccccccccc"
)

// newModelLab has three workspaces that start with gpt-5.6-terra, except the third, whose user chose gpt-6-luna.
func newModelLab(t *testing.T) *modelLab {
	t.Helper()
	t.Setenv("OPENCLAW_MODEL_GATEWAY_BASE_URL", "https://gateway.example/v1")
	t.Setenv("OPENCLAW_MODEL_MAPPING_JSON", `{"default_model":"gpt-5.6-terra","models":[{"alias":"gpt-5.6","model":"gpt-5.6-sol"}]}`)
	lab := &modelLab{
		store:   &modelStore{settings: map[string]string{}, cells: []openClawModelCell{{cellA, 10, true}, {cellB, 11, true}, {cellC, 12, true}}},
		fleet:   &modelFleet{cells: map[string]*OpenClawCellModels{}, fail: map[string]error{}},
		group:   &Group{ID: 12, Name: OpenClawBillingGroupName, Platform: PlatformOpenAI, RateMultiplier: 0.3, Status: StatusActive, Description: OpenClawBillingGroupDescription, SubscriptionType: SubscriptionTypeStandard, MaxReasoningEffort: "max", MaxReasoningEffortOverLimit: ReasoningEffortOverLimitDowngrade},
		keys:    &modelKeys{keys: map[int64]string{10: "sk-first-workspace-key-0000", 11: "sk-second-workspace-key-000", 12: "sk-third-workspace-key-0000"}},
		catalog: &modelCatalog{served: slices.Clone(openClawFirstPool)},
	}
	for _, cell := range lab.store.cells {
		lab.fleet.cells[cell.tenant] = &OpenClawCellModels{Default: "gpt-5.6-terra", Models: slices.Clone(openClawFirstPool), Key: openClawKeyMark(lab.keys.keys[cell.apiKeyID])}
	}
	lab.fleet.cells[cellC].Default = "gpt-6-luna"
	db := sql.OpenDB(lab.store)
	t.Cleanup(func() { _ = db.Close() })
	lab.OpenClawService = NewOpenClawService(db, lab.fleet)
	lab.SetAPIKeyService(&APIKeyService{groupRepo: &openClawGroupRepoStub{byName: lab.group}, apiKeyRepo: lab.keys})
	lab.SetModelCatalog(lab.catalog)
	return lab
}

// pass runs one background pass that reads every cell anew.
func (l *modelLab) pass(t *testing.T) error {
	t.Helper()
	for _, cell := range l.store.cells {
		l.live.update(cell.tenant, func(live *openClawLiveCell) { live.triedAt = time.Time{} })
	}
	l.fleet.writes = nil
	return l.DeliverModels(context.Background())
}

func (l *modelLab) mustPass(t *testing.T) {
	t.Helper()
	if err := l.pass(t); err != nil {
		t.Fatal(err)
	}
}

func (l *modelLab) policy(t *testing.T) *openClawModelPolicy {
	t.Helper()
	policy, _, err := l.modelPolicy(context.Background(), l.group)
	if err != nil {
		t.Fatal(err)
	}
	return policy
}

func (l *modelLab) expectDefaults(t *testing.T, want ...string) {
	t.Helper()
	if got := l.fleet.defaults(); !slices.Equal(got, want) {
		t.Fatalf("defaults = %v, want %v", got, want)
	}
}

func TestOpenClawModelsOfAReleaseReachEveryWorkspaceByThemselves(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	if len(lab.fleet.writes) != 0 {
		t.Fatalf("the first pass wrote workspaces that already hold the models: %v", lab.fleet.writes)
	}
	lab.catalog.served = append(lab.catalog.served, "gpt-6.3-astra", "gpt-image-2", "codex-auto-review", "gpt-5.4")
	lab.mustPass(t)
	for tenant, cell := range lab.fleet.cells {
		if !slices.Contains(cell.Models, "gpt-6.3-astra") {
			t.Fatalf("%s did not get the new model: %v", tenant, cell.Models)
		}
		for _, unwanted := range []string{"gpt-image-2", "codex-auto-review", "gpt-5.4"} {
			if slices.Contains(cell.Models, unwanted) {
				t.Fatalf("%s offers %s", tenant, unwanted)
			}
		}
	}
	// Nobody's default moved, and an old model is there to be switched on.
	lab.expectDefaults(t, "gpt-5.6-terra", "gpt-5.6-terra", "gpt-6-luna")
	view, err := lab.FleetModels(context.Background())
	if err != nil || !slices.Contains(view.Models, OpenClawFleetModel{ID: "gpt-5.4"}) || !slices.Contains(view.Models, OpenClawFleetModel{ID: "gpt-6.3-astra", On: true}) || view.DefaultModel != "gpt-5.6-terra" {
		t.Fatalf("fleet models = %+v, %v", view, err)
	}

	// An account that rests withdraws nothing, and an unchanged fleet is not written.
	lab.catalog.served = []string{"gpt-5.6-terra"}
	writes := lab.store.writes
	lab.mustPass(t)
	if len(lab.fleet.writes) != 0 || lab.store.writes != writes {
		t.Fatalf("an unchanged fleet was written: %v, %d settings writes", lab.fleet.writes, lab.store.writes-writes)
	}
}

func TestOpenClawFleetDefaultReachesFollowersOnly(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	view, err := lab.SetFleetModels(context.Background(), openClawFirstPool, "gpt-6.2-sol", OpenClawDefaultForFollowers)
	if err != nil || view.DefaultModel != "gpt-6.2-sol" {
		t.Fatalf("saved = %+v, %v", view, err)
	}
	select {
	case <-lab.live.kicked():
	default:
		t.Fatal("saving did not start the delivery")
	}
	lab.mustPass(t)
	lab.expectDefaults(t, "gpt-6.2-sol", "gpt-6.2-sol", "gpt-6-luna")
	if owed := lab.policy(t).Owed; len(owed) != 0 {
		t.Fatalf("still owed: %v", owed)
	}
	// Later choices inside a workspace stay: AG does not push the default again.
	lab.fleet.cells[cellA].Default = "gpt-6.1-sol"
	lab.mustPass(t)
	lab.expectDefaults(t, "gpt-6.1-sol", "gpt-6.2-sol", "gpt-6-luna")
}

func TestOpenClawFleetDefaultForAllReplacesEveryChoice(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	if err := lab.SetWorkspaceModels(context.Background(), 2, withoutModels(openClawFirstPool, []string{"gpt-6.2-sol"}), ""); err != nil {
		t.Fatal(err)
	}
	if _, err := lab.SetFleetModels(context.Background(), openClawFirstPool, "gpt-6.2-sol", OpenClawDefaultForAll); err != nil {
		t.Fatal(err)
	}
	lab.mustPass(t)
	lab.expectDefaults(t, "gpt-6.2-sol", "gpt-6.2-sol", "gpt-6.2-sol")
}

// Two changes before the first one arrived: a follower still ends at the last one.
func TestOpenClawFollowersCatchUpWithTheLastDefault(t *testing.T) {
	lab := newModelLab(t)
	lab.store.cells[1].live = false
	lab.mustPass(t)
	for _, model := range []string{"gpt-6.2-sol", "gpt-6.1-sol"} {
		if _, err := lab.SetFleetModels(context.Background(), openClawFirstPool, model, OpenClawDefaultForFollowers); err != nil {
			t.Fatal(err)
		}
	}
	lab.mustPass(t)
	lab.expectDefaults(t, "gpt-6.1-sol", "gpt-5.6-terra", "gpt-6-luna")
	lab.store.cells[1].live = true
	lab.mustPass(t)
	lab.expectDefaults(t, "gpt-6.1-sol", "gpt-6.1-sol", "gpt-6-luna")
}

func TestOpenClawFollowerWhoChoseAMomentAgoKeepsTheChoice(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	if _, err := lab.SetFleetModels(context.Background(), openClawFirstPool, "gpt-6.2-sol", OpenClawDefaultForFollowers); err != nil {
		t.Fatal(err)
	}
	// AG's last reading of this workspace is older than its user's choice.
	lab.fleet.cells[cellA].Default = "gpt-6.1-sol"
	if err := lab.DeliverModels(context.Background()); err != nil {
		t.Fatal(err)
	}
	lab.expectDefaults(t, "gpt-6.1-sol", "gpt-6.2-sol", "gpt-6-luna")
}

func TestOpenClawModelSwitchedOffForEverybody(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	view, err := lab.SetFleetModels(context.Background(), withoutModels(openClawFirstPool, []string{"gpt-6-luna"}), "gpt-5.6-terra", OpenClawDefaultForFollowers)
	if err != nil || !slices.Contains(view.Models, OpenClawFleetModel{ID: "gpt-6-luna"}) {
		t.Fatalf("saved = %+v, %v", view, err)
	}
	lab.mustPass(t)
	for tenant, cell := range lab.fleet.cells {
		if slices.Contains(cell.Models, "gpt-6-luna") {
			t.Fatalf("%s still offers the model", tenant)
		}
	}
	lab.expectDefaults(t, "gpt-5.6-terra", "gpt-5.6-terra", "gpt-5.6-terra")
}

func TestOpenClawWorkspaceModels(t *testing.T) {
	lab := newModelLab(t)
	ctx := context.Background()
	lab.mustPass(t)
	if err := lab.SetWorkspaceModels(ctx, 1, []string{"OpenAI/GPT-6.2-Sol", "gpt-6-luna"}, "gpt-6.2-sol"); err != nil {
		t.Fatal(err)
	}
	if cell := lab.fleet.cells[cellA]; cell.Default != "gpt-6.2-sol" || !sameOpenClawModels(cell.Models, []string{"gpt-6.2-sol", "gpt-6-luna"}) {
		t.Fatalf("cell = %+v", cell)
	}
	// What the page shows is what the cell answered.
	item := OpenClawAdminInstance{OpenClawInstance: OpenClawInstance{TenantSlug: cellA}}
	item.applyModelPolicy(lab.group, lab.policy(t), &lab.live)
	if item.DefaultModel != "gpt-6.2-sol" || item.ModelSync != OpenClawModelSyncSynced || !item.ModelsCustomized || item.ModelsReadAt == nil || item.FleetDefaultModel != "gpt-5.6-terra" || len(item.AvailableModels) != len(openClawFirstPool) {
		t.Fatalf("item = %+v", item)
	}
	// A narrowed workspace still gets the models of a new release.
	lab.catalog.served = append(lab.catalog.served, "gpt-6.3-astra")
	lab.mustPass(t)
	if !sameOpenClawModels(lab.fleet.cells[cellA].Models, []string{"gpt-6.2-sol", "gpt-6-luna", "gpt-6.3-astra"}) {
		t.Fatalf("models = %v", lab.fleet.cells[cellA].Models)
	}
	if err := lab.ClearWorkspaceModels(ctx, 1); err != nil {
		t.Fatal(err)
	}
	if cell := lab.fleet.cells[cellA]; cell.Default != "gpt-5.6-terra" || len(cell.Models) != len(openClawFirstPool)+1 {
		t.Fatalf("after returning to the fleet: %+v", cell)
	}
	for name, tc := range map[string]struct {
		models       []string
		defaultModel string
		want         error
	}{
		"nothing on":          {nil, "", ErrOpenClawModelsEmpty},
		"not in the pool":     {[]string{"claude-fable-5"}, "", ErrOpenClawModelsUnknown},
		"default is off":      {[]string{"gpt-6-luna"}, "gpt-6.2-sol", ErrOpenClawModelsUnknown},
		"switched off for it": {[]string{"gpt-5.4"}, "", ErrOpenClawModelsUnknown},
	} {
		if err := lab.SetWorkspaceModels(ctx, 1, tc.models, tc.defaultModel); !errors.Is(err, tc.want) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	if _, err := lab.SetFleetModels(ctx, openClawFirstPool, "gpt-6.2-sol", ""); !errors.Is(err, ErrOpenClawModelsScope) {
		t.Fatalf("a default without a reach: %v", err)
	}
}

func TestOpenClawStoppedWorkspaceGetsItsModelsWhenItRuns(t *testing.T) {
	lab := newModelLab(t)
	lab.store.cells[0].live = false
	lab.mustPass(t)
	if err := lab.SetWorkspaceModels(context.Background(), 1, openClawFirstPool, "gpt-6.2-sol"); err != nil {
		t.Fatal(err)
	}
	if len(lab.fleet.writes) != 0 {
		t.Fatal("a stopped workspace was written")
	}
	lab.store.cells[0].live = true
	lab.mustPass(t)
	lab.expectDefaults(t, "gpt-6.2-sol", "gpt-5.6-terra", "gpt-6-luna")
}

// A change that breaks a workspace stops at the first one.
func TestOpenClawDeliveryStopsAtTheFirstBrokenWorkspace(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	lab.fleet.fail[cellA] = errors.New("the cell did not keep its models")
	lab.catalog.served = append(lab.catalog.served, "gpt-6.3-astra")
	if err := lab.pass(t); err == nil || !slices.Equal(lab.fleet.writes, []string{cellA}) {
		t.Fatalf("err = %v, writes = %v", err, lab.fleet.writes)
	}
	policy := lab.policy(t)
	if state := lab.live.syncState(cellA, policy.workspaceOffer(lab.group, cellA), false); state != OpenClawModelSyncFailed {
		t.Fatalf("state = %q", state)
	}
	// The broken one rests; the next one is tried, then the others.
	lab.mustPass(t)
	if !slices.Equal(lab.fleet.writes, []string{cellB, cellC}) {
		t.Fatalf("writes = %v", lab.fleet.writes)
	}
	delete(lab.fleet.fail, cellA)
	lab.live.update(cellA, func(live *openClawLiveCell) { live.failedAt = live.failedAt.Add(-openClawDeliveryRetry) })
	lab.mustPass(t)
	if state := lab.live.syncState(cellA, policy.workspaceOffer(lab.group, cellA), false); state != OpenClawModelSyncSynced {
		t.Fatalf("state after the retry = %q", state)
	}
}

func TestOpenClawBusyOrOutdatedWorkerIsNoFailure(t *testing.T) {
	for _, status := range []int{http.StatusConflict, http.StatusBadRequest} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(status) }))
		t.Cleanup(server.Close)
		lab := newModelLab(t)
		lab.OpenClawService.fleet = NewHTTPOpenClawFleetClient(server.URL, strings.Repeat("t", 32))
		err := lab.SetWorkspaceModels(context.Background(), 1, openClawFirstPool, "gpt-6.2-sol")
		if want := map[int]error{http.StatusConflict: ErrOpenClawCellBusy, http.StatusBadRequest: ErrOpenClawWorkerOutdated}[status]; !errors.Is(err, want) {
			t.Fatalf("HTTP %d = %v", status, err)
		}
		if !lab.live.get(cellA).failedAt.IsZero() || lab.policy(t).Owed[cellA].Model != "gpt-6.2-sol" {
			t.Fatalf("HTTP %d lost the choice or reported a failed write", status)
		}
	}
}

// The page shows what users do inside a workspace, the chats included, without AG having written anything.
func TestOpenClawPageFollowsTheWorkspace(t *testing.T) {
	lab := newModelLab(t)
	ctx := context.Background()
	picked := []OpenClawChatModel{{Agent: "main", Model: "gpt-6-luna", Count: 2}}
	lab.fleet.cells[cellA].Chats = picked
	lab.fleet.cells[cellA].Agents = []OpenClawAgentModel{{ID: "writer", Model: "gpt-6.2-sol"}}
	show := func() OpenClawAdminInstance {
		item := OpenClawAdminInstance{OpenClawInstance: OpenClawInstance{TenantSlug: cellA}}
		item.applyModelPolicy(lab.group, lab.policy(t), &lab.live)
		return item
	}
	if item := show(); item.ModelSync != OpenClawModelSyncUnread || item.DefaultModel != "" || item.Chats == nil {
		t.Fatalf("before a reading: %+v", item)
	}
	lab.mustPass(t)
	if item := show(); item.DefaultModel != "gpt-5.6-terra" || len(item.Chats) != 0 {
		t.Fatalf("after a pass: %+v", item)
	}
	// The pass was a moment ago, but it did not ask for the chats.
	if err := lab.RefreshLiveModels(ctx, true); err != nil {
		t.Fatal(err)
	}
	lab.fleet.cells[cellA].Default = "gpt-6.1-sol"
	lab.mustPass(t)
	if item := show(); item.DefaultModel != "gpt-6.1-sol" || !slices.Equal(item.Chats, picked) || len(item.Agents) != 1 || item.ModelSync != OpenClawModelSyncSynced {
		t.Fatalf("after the user's choice: %+v", item)
	}
	if len(lab.fleet.writes) != 0 {
		t.Fatal("reading wrote to a workspace")
	}
}

// The background pass is on by default, so with a worker from before it (which answers 400 to actions it does not know)
// it must only ask, whatever an administrator has saved: no apply-models, and no configure as a fallback.
func TestOpenClawPassWritesNothingThroughAnOlderWorker(t *testing.T) {
	var mu sync.Mutex
	asked := map[string]int{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		asked[r.URL.Path[strings.LastIndex(r.URL.Path, "/")+1:]]++
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer server.Close()
	lab := newModelLab(t)
	lab.catalog.served = append(lab.catalog.served, "gpt-6.3-astra")
	lab.OpenClawService.fleet = NewHTTPOpenClawFleetClient(server.URL, strings.Repeat("t", 32))
	for range 2 {
		if err := lab.pass(t); !errors.Is(err, ErrOpenClawWorkerOutdated) {
			t.Fatalf("pass = %v", err)
		}
		if _, err := lab.SetFleetModels(context.Background(), openClawFirstPool, "gpt-6.2-sol", OpenClawDefaultForAll); err != nil {
			t.Fatal(err)
		}
	}
	mu.Lock()
	defer mu.Unlock()
	if len(asked) != 1 || asked["models"] != 6 {
		t.Fatalf("requests to the worker = %v, want only six readings", asked)
	}
}

func TestOpenClawReplacedBillingKeyIsDelivered(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	lab.keys.keys[11] = "sk-replaced-workspace-key-0"
	lab.mustPass(t)
	if !slices.Equal(lab.fleet.writes, []string{cellB}) {
		t.Fatalf("writes = %v", lab.fleet.writes)
	}
}

func TestOpenClawConcurrentAdministratorsLoseNothing(t *testing.T) {
	lab := newModelLab(t)
	lab.mustPass(t)
	var wait sync.WaitGroup
	for i := range 3 {
		wait.Go(func() {
			if err := lab.SetWorkspaceModels(context.Background(), int64(i+1), withoutModels(openClawFirstPool, []string{"gpt-5.6"}), "gpt-6.2-sol"); err != nil {
				t.Error(err)
			}
		})
	}
	wait.Wait()
	if policy := lab.policy(t); len(policy.Workspaces) != 3 || len(policy.Owed) != 0 {
		t.Fatalf("policy = %+v", policy)
	}
	lab.expectDefaults(t, "gpt-6.2-sol", "gpt-6.2-sol", "gpt-6.2-sol")
}

// What was in force before the policy existed stays in force; a damaged policy withdraws nothing.
func TestOpenClawModelPolicyStartsFromWhatWasInForce(t *testing.T) {
	lab := newModelLab(t)
	lab.store.settings["openclaw_workspace_models"] = `{"` + cellB + `":{"models":["gpt-5.6-terra","gpt-6-luna"],"default_model":"gpt-6-luna"}}`
	policy := lab.policy(t)
	if offer := policy.workspaceOffer(lab.group, cellB); !sameOpenClawModels(offer, []string{"gpt-5.6-terra", "gpt-6-luna"}) {
		t.Fatalf("offer = %v", offer)
	}
	if offer := policy.fleetOffer(lab.group); !sameOpenClawModels(offer, openClawFirstPool) || policy.defaultOf(lab.group, offer) != "gpt-5.6-terra" {
		t.Fatalf("fleet = %v, default %q", offer, policy.defaultOf(lab.group, offer))
	}

	lab.store.settings[openClawModelPolicySetting] = "{"
	if err := lab.pass(t); err == nil || len(lab.fleet.writes) != 0 {
		t.Fatalf("damaged policy: err = %v, writes = %v", err, lab.fleet.writes)
	}
	if _, err := lab.SetFleetModels(context.Background(), openClawFirstPool, "gpt-6.2-sol", OpenClawDefaultForAll); err == nil || lab.store.settings[openClawModelPolicySetting] != "{" {
		t.Fatal("a damaged policy was overwritten")
	}
}

// The gateway admits exactly the group's allowlist, so an enabled one bounds and orders the offer.
func TestOpenClawOfferFollowsTheGroupAllowlist(t *testing.T) {
	policy := &openClawModelPolicy{Pool: openClawFirstPool}
	group := &Group{DefaultMappedModel: "openai/GPT-6.2-Sol", ModelAllowlist: GroupModelAllowlist{Enabled: true, Models: []string{"gpt-6.2-sol", " gpt-5.6-sol ", "GPT-5.6-SOL", "gpt-7-preview", "gpt-6*"}}}
	models, source := policy.available(group)
	if want := []string{"gpt-6.2-sol", "gpt-5.6-sol", "gpt-7-preview", "gpt-6.2-astra", "gpt-6.1-sol", "gpt-6-sol", "gpt-6-luna"}; !slices.Equal(models, want) || source != OpenClawModelsFromGroup {
		t.Fatalf("models = %v (%s)", models, source)
	}
	if got := policy.defaultOf(group, models); got != "gpt-6.2-sol" {
		t.Fatalf("default = %q", got)
	}
	group.DefaultMappedModel = "gpt-4o"
	if got := policy.defaultOf(group, models); got != openClawPreferredDefaultModel {
		t.Fatalf("default = %q", got)
	}
	// An allowlist without a chat model of the pool must not block a workspace.
	group.ModelAllowlist.Models = []string{"claude-*"}
	if models, source = policy.available(group); !sameOpenClawModels(models, openClawFirstPool) || source != OpenClawModelsFallback {
		t.Fatalf("fallback = %v (%s)", models, source)
	}
}

func TestOpenClawModelMappingNeedsAGateway(t *testing.T) {
	key := strings.Repeat("x", 32)
	t.Setenv("OPENCLAW_MODEL_GATEWAY_BASE_URL", "")
	if _, enabled, err := openClawModelMapping(key, []string{"gpt-6-sol"}, ""); enabled || err != nil {
		t.Fatalf("enabled=%v err=%v", enabled, err)
	}
	t.Setenv("OPENCLAW_MODEL_GATEWAY_BASE_URL", "not a url")
	var item OpenClawAdminInstance
	item.applyModelPolicy(nil, &openClawModelPolicy{Pool: []string{"gpt-6-sol"}}, &openClawLiveModels{})
	if item.MappingEnabled || item.MappingError == "" || !slices.Equal(item.AllowedModels, []string{"gpt-6-sol"}) {
		t.Fatalf("mapping error hidden: %+v", item)
	}
	t.Setenv("OPENCLAW_MODEL_GATEWAY_BASE_URL", "https://gateway.example/v1/")
	mapping, enabled, err := openClawModelMapping(key, []string{"gpt-6-sol"}, "gpt-6-sol")
	if raw, _ := json.Marshal(mapping); !enabled || err != nil || strings.Contains(string(raw), "set_default") || mapping.GatewayURL != "https://gateway.example/v1" {
		t.Fatalf("mapping = %+v enabled=%v err=%v", mapping, enabled, err)
	}
	if _, _, err = openClawModelMapping("short", []string{"gpt-6-sol"}, ""); err == nil {
		t.Fatal("a mapping without a key was accepted")
	}
}

func TestOpenClawModelSyncCanBeStopped(t *testing.T) {
	for value, want := range map[string]bool{"": true, "1": true, "0": false, " 0 ": false} {
		t.Setenv("OPENCLAW_MODEL_SYNC_ENABLED", value)
		if got := openClawModelSyncEnabled(); got != want {
			t.Fatalf("OPENCLAW_MODEL_SYNC_ENABLED=%q: %v", value, got)
		}
	}
}
