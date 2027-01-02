package modelcheck

import (
	"context"
	"crypto/rand"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Saved number replies of three models in the library.
//
//go:embed testdata/numbers.json
var savedNumbers []byte

// testDB is a fresh schema on a disposable local PostgreSQL with migration 916 and just enough of the other tables.
func testDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("MODEL_CHECK_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set MODEL_CHECK_TEST_DATABASE_URL to a disposable local PostgreSQL")
	}
	u, err := url.Parse(dsn)
	require.NoError(t, err)
	require.Contains(t, []string{"localhost", "127.0.0.1", "::1"}, u.Hostname())
	admin, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	t.Cleanup(func() { _ = admin.Close() })
	b := make([]byte, 6)
	_, err = rand.Read(b)
	require.NoError(t, err)
	schema := "model_check_" + hex.EncodeToString(b)
	_, err = admin.Exec("CREATE SCHEMA " + schema)
	require.NoError(t, err)
	t.Cleanup(func() { _, _ = admin.Exec("DROP SCHEMA " + schema + " CASCADE") })
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := sql.Open("postgres", u.String())
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	migration, err := os.ReadFile("../../migrations/916_fork_model_check.sql")
	require.NoError(t, err)
	for range 2 { // the migration may run again
		_, err = db.Exec(string(migration))
		require.NoError(t, err)
	}
	_, err = db.Exec(`CREATE TABLE users (id BIGINT PRIMARY KEY, role TEXT, status TEXT, deleted_at TIMESTAMPTZ);
		CREATE TABLE api_keys (id BIGINT PRIMARY KEY, user_id BIGINT, name TEXT, key TEXT, group_id BIGINT, status TEXT, expires_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ);
		CREATE TABLE usage_logs (account_id BIGINT, requested_model TEXT, api_key_id BIGINT, created_at TIMESTAMPTZ);
		INSERT INTO users VALUES (1,'admin','active'), (2,'user','active');
		INSERT INTO api_keys VALUES (7,1,'weekly check','internal',3,'active'), (8,2,'a customer','other',3,'active'), (9,1,'old','old',3,'disabled'), (10,1,'no group','x',NULL,'active')`)
	require.NoError(t, err)
	return db
}

type memorySettings struct {
	mu sync.Mutex
	m  map[string]string
}

func (s *memorySettings) Get(_ context.Context, key string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.m[key], nil
}

func (s *memorySettings) Set(_ context.Context, key, value string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.m[key] = value
	return nil
}

// gateway plays our gateway. Each model name has its own behaviour.
type gateway struct {
	store   Store
	numbers map[string][]struct{ Text string }

	mu     sync.Mutex
	asked  map[string]int  // "model prompt" -> times
	models map[string]int  // requests of each model
	handed map[string]bool // model + text of a reply with numbers that is out
	broken map[string]int  // model -> HTTP status for every request
	slow   map[string]int  // model -> HTTP status for its third question, always
	after  func(total int)
	onAsk  func(r *http.Request)
	total  int
}

// mismatch is another model of the library, for the cases in which a name does not match.
const mismatch = "gpt-5.6-luna"

func (g *gateway) as(model string) string {
	switch {
	case strings.HasPrefix(model, "gpt-"):
		return mismatch
	case strings.HasPrefix(model, "deepseek"):
		return "deepseek-v4.1-flash-1214"
	}
	return "claude-opus-5.6"
}

// reply hands out the saved replies of a model one after the other, and starts again when all are out. No two replies of
// one round are the same: the check takes an exact replay for no result.
func (g *gateway) reply(model string) string {
	g.mu.Lock()
	defer g.mu.Unlock()
	list := g.numbers[g.as(model)]
	for range 2 {
		for _, saved := range list {
			if !g.handed[model+saved.Text] {
				g.handed[model+saved.Text] = true
				return saved.Text
			}
		}
		for _, saved := range list {
			delete(g.handed, model+saved.Text)
		}
	}
	return ""
}

func (g *gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Model    string
		Messages []struct{ Content string }
		Input    []struct{ Content string }
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || r.Header.Get("Authorization") != "Bearer internal" {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	prompt := ""
	for _, m := range append(body.Messages, body.Input...) {
		prompt = m.Content
	}
	g.mu.Lock()
	g.asked[body.Model+" "+prompt]++
	g.models[body.Model]++
	g.total++
	total, status := g.total, g.broken[body.Model]
	g.mu.Unlock()
	if g.onAsk != nil {
		g.onAsk(r)
	}
	if status != 0 {
		w.WriteHeader(status)
		return
	}
	text := ""
	if run, err := g.store.Open(r.Context()); err == nil && run != nil {
		for i, q := range run.Questions {
			if q.Prompt == prompt && i == 2 && g.slow[body.Model] != 0 {
				w.WriteHeader(g.slow[body.Model])
				return
			}
			if q.Prompt == prompt {
				text = "I thought about it.\nANSWER: " + q.Answer
				if body.Model == "gpt-6.3-astra" && i%2 == 1 {
					text = "ANSWER: no idea"
				}
			}
		}
	}
	if text == "" {
		text = g.reply(body.Model)
	}
	quoted, _ := json.Marshal(text)
	w.Header().Set("Content-Type", "text/event-stream")
	if r.URL.Path == "/v1/responses" {
		_, _ = fmt.Fprintf(w, "data: {\"type\":\"response.output_text.delta\",\"delta\":%s}\n\n", quoted)
		_, _ = fmt.Fprintf(w, "data: {\"type\":\"response.completed\",\"response\":{\"model\":%q,\"usage\":{\"input_tokens\":100,\"output_tokens\":1000,\"output_tokens_details\":{\"reasoning_tokens\":900}}}}\n\n", body.Model)
	} else {
		_, _ = fmt.Fprintf(w, "data: {\"type\":\"message_start\",\"message\":{\"model\":%q,\"usage\":{\"input_tokens\":100}}}\n\n", body.Model)
		_, _ = fmt.Fprintf(w, "data: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":%s}}\n\n", quoted)
		_, _ = fmt.Fprint(w, "data: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":1000}}\n\ndata: {\"type\":\"message_stop\"}\n\n")
	}
	if g.after != nil {
		g.after(total)
	}
}

var tuesday = time.Date(2027, 1, 5, 19, 0, 30, 0, time.UTC)

// house is a whole installation: database, gateway, settings and the messages to the administrators.
type house struct {
	t        *testing.T
	db       *sql.DB
	gate     *gateway
	url      string
	settings *memorySettings
	now      time.Time
	room     func(model string) bool
	accounts Accounts // nil: none to test

	mu   sync.Mutex
	told []string
}

func newHouse(t *testing.T, models ...string) *house {
	h := &house{t: t, db: testDB(t), settings: &memorySettings{m: map[string]string{}}, now: tuesday, room: func(string) bool { return true }}
	h.open()
	cfg := DefaultConfig()
	cfg.Enabled, cfg.KeyID, cfg.Models = true, 7, nil
	for _, m := range models {
		cfg.Models = append(cfg.Models, Choice{Model: m, Effort: "high"})
	}
	at := h.now
	h.now = at.Add(-24 * time.Hour)
	require.NoError(t, h.service().SetConfig(t.Context(), cfg))
	h.now = at
	// The library was looked at today, so that no test asks GitHub.
	require.NoError(t, h.settings.Set(t.Context(), settingLibrary, `{"checked_at":"2027-01-05T00:00:00Z","commit":"x"}`))
	return h
}

// open puts a new gateway into the house.
func (h *house) open() {
	h.gate = &gateway{store: Store{h.db}, asked: map[string]int{}, models: map[string]int{}, handed: map[string]bool{}, broken: map[string]int{}, slow: map[string]int{}}
	require.NoError(h.t, json.Unmarshal(savedNumbers, &h.gate.numbers))
	server := httptest.NewServer(h.gate)
	h.t.Cleanup(server.Close)
	h.url = server.URL
}

func (h *house) service() *Service {
	return New(Deps{
		Store: Store{h.db}, Books: NewBooks(library.Store{Dir: h.t.TempDir()}, library.Source{}, slog.New(slog.NewTextHandler(io.Discard, nil))), Settings: h.settings,
		Visible: func(context.Context) bool { return false },
		Room: func(_ context.Context, group int64, model string) (bool, error) {
			require.EqualValues(h.t, 3, group)
			return h.room(model), nil
		},
		Accounts: h.accounts,
		Names:    func(context.Context, int64) []string { return nil },
		Tell: func(_ context.Context, render func(string) string) {
			h.mu.Lock()
			defer h.mu.Unlock()
			h.told = append(h.told, render("en"))
		},
		BaseURL: h.url, Client: http.DefaultClient,
		Now: func() time.Time { h.mu.Lock(); defer h.mu.Unlock(); return h.now },
		// A long wait moves the clock of the house and takes no time.
		Sleep: func(ctx context.Context, d time.Duration) {
			if d >= accountWait {
				h.mu.Lock()
				h.now = h.now.Add(d)
				h.mu.Unlock()
			}
			sleep(ctx, min(d, 5*time.Millisecond))
		},
		Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
}

func (h *house) last() *Run {
	runs, err := Store{h.db}.Ended(h.t.Context(), false, 1)
	require.NoError(h.t, err)
	require.NotEmpty(h.t, runs)
	run, err := Store{h.db}.Get(h.t.Context(), runs[0].ID)
	require.NoError(h.t, err)
	return run
}

// One whole automatic week: a match, a model that answers like another one, a model that the library does not know, and a
// model whose provider is down.
func TestWeek(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6", "gpt-6.3-astra", "house-model-1", "claude-sonnet-5-6", "deepseek-flash", "deepseek-v4-flash")
	h.gate.broken["claude-sonnet-5-6"] = http.StatusServiceUnavailable
	h.gate.slow["deepseek-flash"] = http.StatusGatewayTimeout
	h.gate.slow["deepseek-v4-flash"] = http.StatusBadGateway
	s := h.service()
	s.pass(t.Context())
	run := h.last()
	require.Equal(t, Finished, run.State)
	require.Equal(t, Weekly, run.Kind)
	require.Equal(t, time.Date(2027, 1, 5, 19, 0, 0, 0, time.UTC), run.DueAt.UTC())
	require.Equal(t, quiz.Generate(uint64(run.Seed)), run.Questions)

	opus, astra, own, down := run.Results[0], run.Results[1], run.Results[2], run.Results[3]
	require.Equal(t, fingerprint.Match, opus.Outcome)
	require.Greater(t, opus.Confidence, 0.99)
	require.Equal(t, 1, opus.Rounds)
	require.Equal(t, 12, opus.Right())
	require.Len(t, opus.Drawing.Now, highest)
	require.Len(t, opus.Drawing.Expected, highest)
	require.Empty(t, opus.Drawing.Other)
	require.Equal(t, 15*1000, opus.Output)

	require.Equal(t, fingerprint.Unconfirmed, astra.Outcome)
	require.Equal(t, mismatch, astra.Closest)
	require.Greater(t, astra.ClosestBy, 0.99)
	require.Less(t, astra.Confidence, 0.01)
	require.Equal(t, 3, astra.Rounds)
	require.Equal(t, mismatch, astra.Drawing.Other)
	require.Len(t, astra.Drawing.OtherNow, highest)
	require.Equal(t, 6, astra.Right())
	require.Equal(t, 12, astra.Answered())
	require.Equal(t, 21*900, *astra.Thinking)

	require.Equal(t, fingerprint.NotInLibrary, own.Outcome)
	require.Zero(t, own.Rounds)
	require.Equal(t, 12, own.Right())
	require.Equal(t, 12, h.gate.models["house-model-1"], "no numbers are asked of a model without an entry")

	require.Equal(t, fingerprint.Incomplete, down.Outcome)
	require.Equal(t, StopFailures, down.Stop)
	require.Zero(t, down.Answered())
	require.LessOrEqual(t, h.gate.models["claude-sonnet-5-6"], failuresToStop+requestsAtOnce-1)

	// A question that got no answer is not a wrong answer. A lost connection is tried once more, a slow answer is not.
	late, lost := run.Results[4], run.Results[5]
	require.Equal(t, "rrurrrrrrrrr", late.Marks)
	require.Equal(t, "rrurrrrrrrrr", lost.Marks)
	require.Empty(t, late.Stop)
	require.Equal(t, 1, h.gate.asked["deepseek-flash "+run.Questions[2].Prompt])
	require.Equal(t, 2, h.gate.asked["deepseek-v4-flash "+run.Questions[2].Prompt])

	require.Len(t, h.told, 1)
	require.Contains(t, h.told[0], "gpt-6.3-astra: not confirmed, closer to "+mismatch+" >99%")
	require.Contains(t, h.told[0], "claude-sonnet-5-6: not completed")
	require.NotContains(t, h.told[0], "opus")

	// The same week is not run again, neither by this process nor by another one.
	before := h.gate.total
	s.pass(t.Context())
	h.service().pass(t.Context())
	require.Equal(t, before, h.gate.total)
	h.now = tuesday.AddDate(0, 0, 7)
	h.gate.broken = map[string]int{}
	s.pass(t.Context())
	next := h.last()
	require.NotEqual(t, run.ID, next.ID)
	require.NotEqual(t, run.Seed, next.Seed)
}

// The server stops in the middle and starts again: nothing that was answered is asked twice.
func TestRestart(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6", "deepseek-flash")
	ctx, stop := context.WithCancel(t.Context())
	h.gate.after = func(total int) {
		if total == 11 {
			stop()
		}
	}
	h.service().pass(ctx)
	open, err := Store{h.db}.Open(t.Context())
	require.NoError(t, err)
	require.Equal(t, Running, open.State)
	saved, err := Store{h.db}.Replies(t.Context(), open.ID, "")
	require.NoError(t, err)
	require.NotEmpty(t, saved)
	require.Less(t, len(saved), 30)
	first := map[string]int{}
	// A new gateway: requests of the stopped server can still arrive at the old one. A reply that got lost is not out.
	h.open()
	for _, r := range saved {
		h.gate.handed[r.Model+r.Text] = true
		if r.Part == PartQuestion {
			first[r.Model+" "+open.Questions[r.Slot].Prompt] = 1
		}
	}

	h.service().pass(t.Context())
	run := h.last()
	require.Equal(t, open.ID, run.ID)
	require.Equal(t, Finished, run.State)
	for key := range first {
		require.Zero(t, h.gate.asked[key], "asked again: %s", key)
	}
	for _, res := range run.Results {
		require.Equal(t, fingerprint.Match, res.Outcome, res.Model)
		require.Equal(t, 12, res.Right(), res.Model)
		require.Equal(t, 15*1000, res.Output, res.Model)
	}
	require.Empty(t, h.told, "a clean week is not worth a message")
	replies, err := Store{h.db}.Replies(t.Context(), run.ID, "")
	require.NoError(t, err)
	require.Len(t, replies, 30)
	// Only what is missing is asked: requests that were on their way when the server stopped, and the rest.
	require.Equal(t, 30-len(saved), h.gate.total)
}

// The check runs inside the gateway. A crash in one of its goroutines ends the run and nothing else.
func TestCrashEndsOnlyTheRun(t *testing.T) {
	for _, at := range []int32{1, 2, 5} { // while it picks a model; at the first request; in the middle
		h := newHouse(t, "claude-opus-5-6")
		var calls atomic.Int32
		h.room = func(string) bool {
			if calls.Add(1) == at {
				panic("a fault in the check")
			}
			return true
		}
		h.service().pass(t.Context())
		run := h.last()
		require.Equal(t, Failed, run.State, at)
		require.Contains(t, run.Note, "crashed")
		require.Len(t, h.told, 1, "the administrators hear of it")
	}
}

// Odd replies reach the scoring code of dubias as they are. None may crash it.
func TestOddRepliesAreScoredOrRefused(t *testing.T) {
	lib, err := library.BuiltIn()
	require.NoError(t, err)
	list := func(n int, f func(i int) int) string {
		words := make([]string, n)
		for i := range words {
			words[i] = strconv.Itoa(f(i))
		}
		return strings.Join(words, ", ")
	}
	for name, text := range map[string]string{
		"always one number": list(300, func(int) int { return 7 }),
		"two in turn":       list(300, func(i int) int { return 1 + i%2*354 }),
		"counting up":       list(300, func(i int) int { return 1 + i }),
		"counting down":     list(300, func(i int) int { return 355 - i }),
		"outside the range": list(300, func(i int) int { return i * 1000 }),
		"the fewest":        list(165, func(i int) int { return 1 + i*37%355 }),
		"no numbers":        strings.Repeat("no ", 300),
		"nothing":           "",
	} {
		replies := make([]Reply, slots)
		for i := range replies {
			replies[i] = Reply{Part: PartNumbers, Round: 1, Slot: i, Status: ask.OK, Text: text, Challenge: json.RawMessage(`{"expected_count":300}`)}
		}
		require.NotPanics(t, func() {
			s, err := score(lib, replies, 1)
			judge(&Result{}, Choice{Model: "claude-opus-5-6"}, lib, []scored{s}, replies)
			t.Logf("%s: valid %d, replay %v, %v", name, s.Valid, s.Replay, err)
		}, name)
	}
}

// Two processes look at the same plan at the same moment.
func TestNeverTwice(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	var group sync.WaitGroup
	for range 4 {
		s := h.service()
		group.Go(func() { s.pass(t.Context()) })
	}
	group.Wait()
	require.Equal(t, 15, h.gate.total)
	var runs int
	require.NoError(t, h.db.QueryRow(`SELECT COUNT(*) FROM model_check_runs`).Scan(&runs))
	require.Equal(t, 1, runs)
}

func TestStopAndRunNow(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	h.now = tuesday.Add(-time.Hour)
	s := h.service()
	s.pass(t.Context())
	require.Zero(t, h.gate.total, "not yet its time")

	require.Error(t, s.RunNow(t.Context(), " "))
	require.NoError(t, s.RunNow(t.Context(), "deepseek-flash"))
	require.ErrorIs(t, s.RunNow(t.Context(), "claude-opus-5-6"), ErrBusy)
	stopped := make(chan struct{})
	h.gate.after = func(total int) {
		if total == 5 {
			assert.NoError(t, s.StopRun(t.Context()))
			close(stopped)
		}
	}
	h.gate.onAsk = func(*http.Request) { // later requests wait, so that they cannot all be answered before the stop
		h.gate.mu.Lock()
		late := h.gate.total > 5
		h.gate.mu.Unlock()
		if late {
			<-stopped
		}
	}
	s.pass(t.Context())
	run := h.last()
	require.Equal(t, Stopped, run.State)
	require.Equal(t, Single, run.Kind)
	require.Less(t, h.gate.total, 10)
	require.ErrorIs(t, s.StopRun(t.Context()), ErrNotFound)
	require.Empty(t, h.told)

	page, err := s.Page(t.Context())
	require.NoError(t, err)
	require.Empty(t, page.Weeks, "customers never see a single run")
	_, err = s.Week(t.Context(), run.ID)
	require.ErrorIs(t, err, ErrNotFound)
	require.ErrorIs(t, s.SetHidden(t.Context(), run.ID, true), ErrNotFound)
}

// Customers come first: without room, and in the release window, no request starts.
func TestWaits(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6", "deepseek-flash")
	var looks int
	h.room = func(model string) bool {
		h.mu.Lock()
		defer h.mu.Unlock()
		if model == "deepseek-flash" {
			return true
		}
		looks++ // Claude gets busy for good after its first requests.
		return looks < 5
	}
	h.service().pass(t.Context())
	run := h.last()
	require.Equal(t, Finished, run.State)
	require.Equal(t, StopNoRoom, run.Results[0].Stop)
	require.Less(t, run.Results[0].Answered(), 12)
	require.Equal(t, 12, run.Results[1].Right())
	require.Len(t, h.told, 1)

	require.False(t, inRelease(time.Date(2027, 1, 5, 21, 19, 0, 0, time.UTC)))
	require.True(t, inRelease(time.Date(2027, 1, 5, 21, 20, 0, 0, time.UTC)))
	require.True(t, inRelease(time.Date(2027, 1, 5, 22, 34, 0, 0, time.UTC)))
	require.False(t, inRelease(time.Date(2027, 1, 5, 22, 35, 0, 0, time.UTC)))
}

func TestBudgetStopsTheModel(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	cfg, err := h.service().config(t.Context())
	require.NoError(t, err)
	cfg.ModelBudget, cfg.RunBudget = 9_000, 9_000
	require.NoError(t, h.service().SetConfig(t.Context(), cfg))
	h.service().pass(t.Context())
	res := h.last().Results[0]
	require.Equal(t, StopBudget, res.Stop)
	require.LessOrEqual(t, res.Output, 9_000)
	require.Equal(t, fingerprint.Match, res.Outcome)
	require.Positive(t, res.Answered())
	require.Less(t, res.Answered(), 12)
}

func TestMissedWeek(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	h.now = tuesday.Add(30 * time.Hour)
	h.service().pass(t.Context())
	require.Equal(t, Skipped, h.last().State)
	require.Zero(t, h.gate.total)
	require.Len(t, h.told, 1)
	h.service().pass(t.Context())
	require.Len(t, h.told, 1, "told once")
}

func TestKeyMustBelongToAnAdministrator(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	store := Store{h.db}
	for id, words := range map[int64]string{8: "administrator", 9: "not active", 10: "no group", 11: "does not exist"} {
		_, err := store.Key(t.Context(), id)
		require.ErrorContains(t, err, words)
	}
	keys, err := store.Keys(t.Context())
	require.NoError(t, err)
	require.Equal(t, []KeyView{{ID: 7, Name: "weekly check"}}, keys)

	_, err = h.db.Exec(`UPDATE api_keys SET status = 'disabled' WHERE id = 7`)
	require.NoError(t, err)
	h.service().pass(t.Context())
	require.Equal(t, Failed, h.last().State)
	require.Contains(t, h.told[0], "not active")
	require.Zero(t, h.gate.total)
}

// A result of a hidden week is out of reach for customers, and comes back unchanged.
func TestHideAWeek(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	s := h.service()
	s.pass(t.Context())
	id := h.last().ID
	page, err := s.Page(t.Context())
	require.NoError(t, err)
	require.Len(t, page.Weeks, 1)
	require.NotNil(t, page.Week)
	require.Len(t, page.Week.Models[0].Drawing.Now, highest)
	require.Nil(t, page.Weeks[0].Models[0].Drawing)
	d, err := s.Detail(t.Context(), id, "claude-opus-5-6")
	require.NoError(t, err)
	require.Len(t, d.Questions, 12)
	require.Len(t, d.Replies, 3)

	require.NoError(t, s.SetHidden(t.Context(), id, true))
	page, err = s.Page(t.Context())
	require.NoError(t, err)
	require.Empty(t, page.Weeks)
	require.Nil(t, page.Week)
	_, err = s.Week(t.Context(), id)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = s.Detail(t.Context(), id, "claude-opus-5-6")
	require.ErrorIs(t, err, ErrNotFound)
	view, err := s.Admin(t.Context())
	require.NoError(t, err)
	require.True(t, view.Runs[0].Hidden)
	require.NoError(t, s.SetHidden(t.Context(), id, false))
	_, err = s.Week(t.Context(), id)
	require.NoError(t, err)
}

func TestPurse(t *testing.T) {
	run := &Run{ModelBudget: 20_000, RunBudget: 30_000, Models: []Choice{{Model: "a"}, {Model: "b"}}}
	p := newPurse(run, []Reply{{Model: "a", Usage: ask.Usage{Output: 1000}}, {Model: "a", Status: ask.Timeout, Took: time.Minute}, {Model: "a", Status: ask.Busy, Took: time.Second}})
	got, stop := p.take(t.Context(), "a", 32_000)
	require.Empty(t, stop)
	require.Equal(t, 20_000-1000-lostAnswer, got, "a lost answer counts, a refused request does not")

	// Nothing is left for a, but its request is still on its way: the next one waits for what comes back.
	back := make(chan int)
	go func() { n, _ := p.take(t.Context(), "a", 32_000); back <- n }()
	select {
	case <-back:
		t.Fatal("did not wait")
	case <-time.After(20 * time.Millisecond):
	}
	p.put("a", got, 500)
	require.Equal(t, got-500, <-back)
	p.put("a", got-500, got-500)
	_, stop = p.take(t.Context(), "a", 32_000)
	require.Equal(t, StopBudget, stop)

	got, stop = p.take(t.Context(), "b", 32_000)
	require.Empty(t, stop)
	require.Equal(t, 30_000-20_000, got)
	p.put("b", got, got)
	_, stop = p.take(t.Context(), "b", 32_000)
	require.Equal(t, StopRunBudget, stop)
}

func TestConfig(t *testing.T) {
	good := DefaultConfig()
	require.NoError(t, good.Check())
	for name, change := range map[string]func(*Config){
		"release window": func(c *Config) { c.Hour, c.Minute = 21, 30 },
		"no key":         func(c *Config) { c.Enabled = true },
		"no model":       func(c *Config) { c.Models = nil },
		"twice":          func(c *Config) { c.Models = append(c.Models, c.Models[0]) },
		"effort":         func(c *Config) { c.Models[0].Effort = "huge" },
		"name":           func(c *Config) { c.Models[0].Model = "a b" },
		"budget":         func(c *Config) { c.ModelBudget = 10 },
		"run budget":     func(c *Config) { c.RunBudget = c.ModelBudget - 1 },
		"day":            func(c *Config) { c.Weekday = 7 },
	} {
		c := DefaultConfig()
		change(&c)
		require.Error(t, c.Check(), name)
	}
	last, next := good.Due(tuesday)
	require.Equal(t, tuesday.Truncate(time.Hour), last)
	require.Equal(t, last.AddDate(0, 0, 7), next)
	last, _ = good.Due(tuesday.Add(-time.Hour))
	require.Equal(t, time.Date(2026, 12, 29, 19, 0, 0, 0, time.UTC), last)
}
