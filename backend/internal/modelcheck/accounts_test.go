package modelcheck

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// fakeAccounts are the accounts of a house. Each one sends its requests to the gateway of the tests.
type fakeAccounts struct {
	h      *house
	list   []service.ModelCheckAccount
	models map[int64][]string

	mu    sync.Mutex
	full  map[int64]bool
	other map[int64]bool // answers with another model than the one that was asked for
	down  map[int64]bool
	asked map[int64]int
}

func (f *fakeAccounts) List(context.Context) ([]service.ModelCheckAccount, func(int64, string) bool, error) {
	return slices.Clone(f.list), func(id int64, model string) bool { return slices.Contains(f.models[id], model) }, nil
}

func (f *fakeAccounts) HasRoom(_ context.Context, id int64, _ string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return !f.full[id], nil
}

func (f *fakeAccounts) Client(id int64) *http.Client {
	return &http.Client{Transport: fakeTransport{f, id}}
}

type fakeTransport struct {
	*fakeAccounts
	id int64
}

func (f fakeTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, err
	}
	f.mu.Lock()
	f.asked[f.id]++
	other, down := f.other[f.id], f.down[f.id]
	f.mu.Unlock()
	if down {
		return nil, errors.New("down")
	}
	if other { // the gateway of the tests answers every gpt name like another model of the library
		var m map[string]any
		if err := json.Unmarshal(body, &m); err != nil {
			return nil, err
		}
		m["model"] = "gpt-other"
		if body, err = json.Marshal(m); err != nil {
			return nil, err
		}
	}
	r = r.Clone(r.Context())
	target, err := url.Parse(f.h.url + r.URL.Path)
	if err != nil {
		return nil, err
	}
	r.URL, r.Host = target, ""
	r.Header.Set("Authorization", "Bearer internal")
	r.Body, r.ContentLength = io.NopCloser(bytes.NewReader(body)), int64(len(body))
	return http.DefaultTransport.RoundTrip(r)
}

// newAccounts is a house whose week is over, with four accounts: a good one, one that answers with another model, one
// that gets no customers, and one whose only model the library does not know.
func newAccounts(t *testing.T) (*house, *fakeAccounts) {
	h := newHouse(t, "claude-opus-5-6", "deepseek-flash", "house-model-1")
	f := &fakeAccounts{h: h, full: map[int64]bool{}, other: map[int64]bool{5: true}, down: map[int64]bool{}, asked: map[int64]int{}, models: map[int64][]string{
		4: {"claude-opus-5-6", "house-model-1"}, 5: {"claude-opus-5-6"}, 6: {"deepseek-flash"}, 7: {"house-model-1"},
	}}
	for id, name := range map[int64]string{4: "good", 5: "strange", 6: "new", 7: "unreadable"} {
		f.list = append(f.list, service.ModelCheckAccount{ID: id, Name: name, Platform: "p", Serving: id != 6})
	}
	slices.SortFunc(f.list, func(a, b service.ModelCheckAccount) int { return int(a.ID - b.ID) })
	h.service().pass(t.Context())
	require.Equal(t, Weekly, h.last().Kind)
	h.accounts, h.told = f, nil
	h.now = h.now.Add(time.Hour)
	h.dateRuns()
	return h, f
}

// dateRuns gives the runs the date of the house: the database writes the date of this PC.
func (h *house) dateRuns() {
	_, err := h.db.Exec(`UPDATE model_check_runs SET created_at = due_at`)
	require.NoError(h.t, err)
}

// nextWeek moves the clock. The library counts as looked at, so that no test asks GitHub.
func (h *house) nextWeek() {
	h.now = h.now.AddDate(0, 0, 7)
	require.NoError(h.t, h.settings.Set(h.t.Context(), settingLibrary, `{"checked_at":"`+h.now.Format(time.RFC3339)+`","commit":"x"}`))
}

func (h *house) pass(s *Service, times int) {
	for range times {
		s.pass(h.t.Context())
		h.dateRuns()
	}
}

// aboutAccounts are the messages about accounts. The week has its own ones.
func (h *house) aboutAccounts() (list []string) {
	for _, m := range h.told {
		if strings.HasPrefix(m, "Account test") {
			list = append(list, m)
		}
	}
	return list
}

func (h *house) accountRuns() []*Run {
	runs, err := Store{h.db}.OfAccounts(h.t.Context(), time.Time{})
	require.NoError(h.t, err)
	return runs
}

func TestEveryAccountIsTestedOnceAWeek(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.pass(s, 5)
	runs := h.accountRuns()
	require.Len(t, runs, 3, "one run for each account that can be read, and no second one")
	require.Equal(t, map[int64]int{4: 3, 5: 9, 6: 3}, f.asked, "numbers only, and three rounds only where they say something else")
	for i, id := range []int64{6, 5, 4} {
		require.Equal(t, id, runs[i].Account())
		require.Equal(t, Finished, runs[i].State)
		require.Empty(t, runs[i].Questions)
		require.Len(t, runs[i].Results, 1, "the library does not know the other model")
	}
	require.Equal(t, fingerprint.Match, runs[2].Results[0].Outcome)
	require.Equal(t, fingerprint.Unconfirmed, runs[1].Results[0].Outcome)
	require.Equal(t, []string{"Account test: a result changed · strange\nclaude-opus-5-6: not confirmed, closer to " + mismatch + " >99%"}, h.told)

	// Neither the customers' page nor the list of runs takes notice of them.
	page, err := s.Page(t.Context())
	require.NoError(t, err)
	require.Len(t, page.Weeks, 1)
	_, err = s.Week(t.Context(), runs[0].ID)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = s.Detail(t.Context(), runs[0].ID, "deepseek-flash")
	require.ErrorIs(t, err, ErrNotFound)
	view, err := s.Admin(t.Context())
	require.NoError(t, err)
	require.Len(t, view.Runs, 1)

	// A week later nothing is new: no message. Then the account answers like the others again.
	h.nextWeek()
	h.told = nil
	h.pass(s, 5)
	require.Len(t, h.accountRuns(), 6)
	require.Empty(t, h.aboutAccounts())
	h.nextWeek()
	f.other[5] = false
	h.pass(s, 5)
	require.Equal(t, []string{"Account test: a result changed · strange\nclaude-opus-5-6: matches again"}, h.aboutAccounts())
}

func TestAccountsPage(t *testing.T) {
	h, _ := newAccounts(t)
	s := h.service()
	_, err := h.db.Exec(`INSERT INTO usage_logs (account_id, requested_model, api_key_id, created_at)
		SELECT 5, 'claude-opus-5-6', 8, $1::timestamptz FROM generate_series(1, 9)
		UNION ALL SELECT 4, 'claude-opus-5-6', 8, $1::timestamptz UNION ALL SELECT 4, 'claude-opus-5-6', 7, $1::timestamptz
		UNION ALL SELECT 4, 'another-model', 8, $1::timestamptz UNION ALL SELECT 4, 'claude-opus-5-6', 8, $1::timestamptz - interval '8 days'`, h.now.Add(-time.Hour))
	require.NoError(t, err)
	before, err := s.AccountsPage(t.Context())
	require.NoError(t, err)
	require.Len(t, before.Accounts, 3)
	require.Empty(t, before.Accounts[0].Tests)
	require.Equal(t, []AccountModel{{Name: "claude-opus-5-6", Requests: 1}}, before.Accounts[0].Models, "our own key, other models and older requests do not count")
	require.Equal(t, []AccountModel{{Name: "claude-opus-5-6", Requests: 9}}, before.Accounts[1].Models)
	h.pass(s, 3)
	h.nextWeek()
	h.pass(s, 4)
	v, err := s.AccountsPage(t.Context())
	require.NoError(t, err)
	require.False(t, v.Busy)
	good, strange, fresh := v.Accounts[0], v.Accounts[1], v.Accounts[2]
	require.Equal(t, "good", good.Name)
	require.Len(t, good.Tests, 2)
	require.Equal(t, LookSame, good.Tests[0].Results[0].Look)
	require.Len(t, good.Tests[0].Results[0].Now, highest)
	require.Empty(t, good.Tests[1].Results[0].Now, "only the newest test has its numbers")
	older, err := s.AccountTest(t.Context(), good.Tests[1].ID)
	require.NoError(t, err)
	require.Len(t, older.Test.Results[0].Now, highest)
	require.Len(t, older.Shapes["claude-opus-5.6"], highest)
	_, err = s.AccountTest(t.Context(), h.last().ID)
	require.ErrorIs(t, err, ErrNotFound, "the run of a week is no test of an account")
	require.Equal(t, LookOther, strange.Tests[0].Results[0].Look)
	require.Equal(t, mismatch, strange.Tests[0].Results[0].Closest)
	require.False(t, fresh.Serving)
	require.Len(t, v.Shapes["claude-opus-5.6"], highest)
	require.Len(t, v.Shapes[mismatch], highest)
	require.Equal(t, []AccountModel{{Name: "claude-opus-5-6"}}, good.Models, "a week later these requests are too old")
}

func TestAnAccountWithoutRoomKeepsItsTurn(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	f.full[4] = true
	h.pass(s, 4)
	require.Len(t, h.accountRuns(), 2)
	require.Zero(t, f.asked[4])
	f.full[4] = false
	h.pass(s, 1)
	require.EqualValues(t, 4, h.accountRuns()[0].Account())

	// Not while the server takes releases, and not while the weekly run is off.
	h.nextWeek()
	h.pass(s, 1) // the week itself
	h.now = time.Date(2027, 1, 12, 21, 30, 0, 0, time.UTC)
	h.pass(s, 1)
	require.Len(t, h.accountRuns(), 3)
	h.now = h.now.Add(2 * time.Hour)
	cfg, err := s.config(t.Context())
	require.NoError(t, err)
	cfg.Enabled = false
	require.NoError(t, s.SetConfig(t.Context(), cfg))
	h.pass(s, 1)
	require.Len(t, h.accountRuns(), 3)
}

func TestRunAccount(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	var invalid *Invalid
	require.ErrorIs(t, s.RunAccount(t.Context(), 99), ErrNotFound)
	require.ErrorAs(t, s.RunAccount(t.Context(), 7), &invalid)
	f.full[5] = true
	require.ErrorAs(t, s.RunAccount(t.Context(), 5), &invalid)
	f.full[5] = false
	require.NoError(t, s.RunAccount(t.Context(), 5))
	v, err := s.AccountsPage(t.Context())
	require.NoError(t, err)
	require.True(t, v.Busy)
	require.EqualValues(t, 5, v.Testing)
	require.ErrorIs(t, s.RunAccount(t.Context(), 4), ErrBusy)
	require.ErrorIs(t, s.RunNow(t.Context(), "claude-opus-5-6"), ErrBusy)
	s.pass(t.Context())
	require.Len(t, h.accountRuns(), 1)
	require.Len(t, h.told, 1)

	// An account that does not answer is no other model, and an administrator hears about it once.
	f.down[4] = true
	require.NoError(t, s.RunAccount(t.Context(), 4))
	s.pass(t.Context())
	res := h.accountRuns()[0].Results[0]
	require.Equal(t, fingerprint.Incomplete, res.Outcome)
	require.Equal(t, LookUnclear, lookOf(res))
	require.Equal(t, failuresToStop, f.asked[4])
	require.Len(t, h.told, 2)
	require.True(t, strings.HasPrefix(h.told[1], "Account test: a result changed · good\nclaude-opus-5-6: not completed"), h.told[1])

	// The plan of the week never names an account.
	cfg := DefaultConfig()
	cfg.Models[0].Account = 4
	require.ErrorAs(t, s.SetConfig(t.Context(), cfg), &invalid)
}
