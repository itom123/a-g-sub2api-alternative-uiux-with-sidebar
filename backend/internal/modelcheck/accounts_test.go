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
	broken []service.ModelCheckAccount // switched off by the gateway
	models map[int64][]string

	mu    sync.Mutex
	full  map[int64]bool
	other map[int64]bool // answers with another model than the one that was asked for
	down  map[int64]bool
	code  map[int64]int // the provider turns every request away
	after map[int64]int // no room after so many requests
	rests map[string]bool
	asked map[int64]int

	rejects string // the provider does not know this model
}

func (f *fakeAccounts) Find(_ context.Context, id int64) (service.ModelCheckAccount, error) {
	for _, a := range append(slices.Clone(f.list), f.broken...) {
		if a.ID == id {
			return a, nil
		}
	}
	return service.ModelCheckAccount{}, errors.New("no such account")
}

func (f *fakeAccounts) List(context.Context) ([]service.ModelCheckAccount, func(int64, string) bool, error) {
	return slices.Clone(f.list), func(id int64, model string) bool { return slices.Contains(f.models[id], model) }, nil
}

func (f *fakeAccounts) HasRoom(_ context.Context, id int64, model string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	after, ends := f.after[id]
	return !f.full[id] && !f.rests[model] && (!ends || f.asked[id] < after), nil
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
	other, down, code := f.other[f.id], f.down[f.id], f.code[f.id]
	f.mu.Unlock()
	if f.rejects != "" && bytes.Contains(body, []byte(f.rejects)) {
		code = http.StatusNotFound
	}
	if code != 0 {
		return &http.Response{StatusCode: code, Header: http.Header{}, Body: http.NoBody, Request: r}, nil
	}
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
	f := &fakeAccounts{h: h, full: map[int64]bool{}, other: map[int64]bool{5: true}, down: map[int64]bool{}, code: map[int64]int{}, after: map[int64]int{}, rests: map[string]bool{}, asked: map[int64]int{}, models: map[int64][]string{
		4: {"claude-opus-5-6", "house-model-1"}, 5: {"claude-opus-5-6"}, 6: {"deepseek-flash"}, 7: {"house-model-1"},
	}}
	for id, name := range map[int64]string{4: "good", 5: "strange", 6: "new", 7: "unreadable"} {
		f.list = append(f.list, service.ModelCheckAccount{ID: id, Name: name, Platform: "p", Serving: id != 6})
	}
	slices.SortFunc(f.list, func(a, b service.ModelCheckAccount) int { return int(a.ID - b.ID) })
	h.service().pass(t.Context())
	require.Equal(t, Weekly, h.last().Kind)
	h.accounts, h.told = f, nil
	h.plan(func(p *AccountPlan) { p.Enabled = true })
	h.now = h.now.Add(time.Hour)
	h.dateRuns()
	return h, f
}

// plan changes how often the accounts are tested.
func (h *house) plan(change func(*AccountPlan)) {
	s := h.service()
	cfg, err := s.config(h.t.Context())
	require.NoError(h.t, err)
	change(&cfg.Accounts)
	require.NoError(h.t, s.SetAccountPlan(h.t.Context(), cfg.Accounts))
}

func (h *house) view() (good, strange, fresh AccountView) {
	v, err := h.service().AccountsPage(h.t.Context())
	require.NoError(h.t, err)
	require.Len(h.t, v.Accounts, 3)
	return v.Accounts[0], v.Accounts[1], v.Accounts[2]
}

func (h *house) warnings() []Warning {
	list, err := h.service().Warnings(h.t.Context())
	require.NoError(h.t, err)
	return list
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
	runs, err := Store{h.db}.OfAccounts(h.t.Context(), 100)
	require.NoError(h.t, err)
	return runs
}

func TestEveryAccountIsTestedAfterItsTime(t *testing.T) {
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
	require.Equal(t, []string{"Account test warning · strange\nclaude-opus-5-6: not confirmed, closer to " + mismatch + " >99%\nCustomers are sent to this account."}, h.told)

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
	require.Equal(t, []string{"Account test: matches again · strange\nclaude-opus-5-6: match"}, h.aboutAccounts())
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

	// Not while the server takes releases, and not while the plan of the accounts is off.
	h.nextWeek()
	h.pass(s, 1) // the week itself
	h.now = time.Date(2027, 1, 12, 21, 30, 0, 0, time.UTC)
	h.pass(s, 1)
	require.Len(t, h.accountRuns(), 3)
	h.now = h.now.Add(2 * time.Hour)
	h.plan(func(p *AccountPlan) { p.Enabled = false })
	h.pass(s, 1)
	require.Len(t, h.accountRuns(), 3)
	h.plan(func(p *AccountPlan) { p.Enabled = true })
	h.pass(s, 1)
	require.Len(t, h.accountRuns(), 4)
}

func TestRunAccounts(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.plan(func(p *AccountPlan) { p.Enabled = false }) // what is asked for is tested all the same
	var invalid *Invalid
	require.ErrorAs(t, s.RunAccounts(t.Context(), []int64{99}), &invalid)
	require.ErrorAs(t, s.RunAccounts(t.Context(), []int64{5, 7}), &invalid)
	require.NoError(t, s.RunAccounts(t.Context(), []int64{5}))
	good, strange, _ := h.view()
	require.Empty(t, good.Stage)
	require.Equal(t, "queued", strange.Stage)

	// Another account may be asked for while one is under test, and twice is once.
	sleep := s.Sleep
	asked := false
	s.Sleep = func(ctx context.Context, d time.Duration) {
		if run, _ := s.Store.Open(t.Context()); !asked && run != nil {
			asked = true
			_, strange, _ := h.view()
			require.Equal(t, "testing", strange.Stage)
			require.NoError(t, s.RunAccounts(t.Context(), []int64{4, 5}))
			require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
		}
		sleep(ctx, d)
	}
	h.pass(s, 4)
	require.True(t, asked)
	runs := h.accountRuns()
	require.Len(t, runs, 2)
	require.EqualValues(t, 4, runs[0].Account())
	require.EqualValues(t, 5, runs[1].Account())
	require.Len(t, h.told, 1)

	// An account that does not answer is no other model, and an administrator hears about it once.
	h.now = h.now.Add(time.Minute)
	f.down[4] = true
	before := f.asked[4]
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
	h.pass(s, 2)
	res := h.accountRuns()[0].Results[0]
	require.Equal(t, fingerprint.Incomplete, res.Outcome)
	require.Equal(t, LookUnclear, lookOf(res))
	require.Equal(t, failuresToStop, f.asked[4]-before)
	require.Len(t, h.told, 2)
	require.True(t, strings.HasPrefix(h.told[1], "Account test warning · good\nclaude-opus-5-6: not completed"), h.told[1])

	// The plan of the week never names an account.
	cfg := DefaultConfig()
	cfg.Models[0].Account = 4
	require.ErrorAs(t, s.SetConfig(t.Context(), cfg), &invalid)
}

func TestStopEmptiesTheQueue(t *testing.T) {
	h, _ := newAccounts(t)
	s := h.service()
	h.plan(func(p *AccountPlan) { p.Enabled = false })
	require.ErrorIs(t, s.StopRun(t.Context()), ErrNotFound)
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4, 5, 6}))
	require.NoError(t, s.StopRun(t.Context()))
	h.pass(s, 2)
	require.Empty(t, h.accountRuns())
}

// The owner chooses the time for all accounts, for those that look like another model, and for each account alone.
func TestEachAccountHasItsOwnTime(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.plan(func(p *AccountPlan) { p.Every, p.Strange, p.Own = 48, 6, map[int64]int{6: 0} })
	h.pass(s, 5)
	require.Len(t, h.accountRuns(), 2, "account 6 is never tested by itself")
	good, strange, fresh := h.view()
	require.Equal(t, []int{48, 6, 0}, []int{good.Hours, strange.Hours, fresh.Hours})
	require.Nil(t, fresh.NextAt)
	require.Empty(t, fresh.Stage)
	require.WithinDuration(t, h.now.Add(6*time.Hour), *strange.NextAt, time.Hour)

	count := func(hours int) map[int64]int {
		before, n := len(h.accountRuns()), map[int64]int{}
		for range hours {
			h.now = h.now.Add(time.Hour)
			h.pass(s, 2)
		}
		runs := h.accountRuns()
		for _, r := range runs[:len(runs)-before] {
			n[r.Account()]++
		}
		return n
	}
	require.Equal(t, map[int64]int{5: 4}, count(25))
	// It answers like the others again. One good test is not enough, two are: then it has the time of all.
	f.other[5] = false
	require.Equal(t, map[int64]int{5: 2, 4: 1}, count(25))
	_, strange, _ = h.view()
	require.Equal(t, 48, strange.Hours)
	// A time of its own counts whatever the result says.
	f.other[5] = true
	h.plan(func(p *AccountPlan) { p.Own = map[int64]int{5: 12, 6: 24} })
	require.Equal(t, map[int64]int{5: 2, 6: 1}, count(24))
}

// The setting was stored before the accounts had a plan, and the two parts of it are saved apart.
func TestThePlanOfTheAccountsIsSavedApart(t *testing.T) {
	h := newHouse(t, "claude-opus-5-6")
	s := h.service()
	var invalid *Invalid
	for on, stored := range map[bool]string{true: `{"enabled":true,"weekday":5,"hour":23,"key_id":7}`, false: `{"enabled":false,"weekday":5,"hour":23,"key_id":7}`} {
		require.NoError(t, s.Settings.Set(t.Context(), SettingConfig, stored))
		cfg, err := s.config(t.Context())
		require.NoError(t, err)
		require.Equal(t, AccountPlan{Enabled: on, Every: 168, Strange: 24, Own: map[int64]int{}}, cfg.Accounts)
	}
	plan := AccountPlan{Every: 3, Strange: 1, Own: map[int64]int{4: 0, 5: maxHours}}
	require.NoError(t, s.SetAccountPlan(t.Context(), plan))
	cfg, err := s.config(t.Context())
	require.NoError(t, err)
	require.Equal(t, plan, cfg.Accounts)
	require.Equal(t, 23, cfg.Hour)
	cfg.Hour, cfg.Accounts = 20, AccountPlan{}
	require.NoError(t, s.SetConfig(t.Context(), cfg))
	cfg, err = s.config(t.Context())
	require.NoError(t, err)
	require.Equal(t, plan, cfg.Accounts)
	require.Equal(t, 20, cfg.Hour)
	for _, wrong := range []AccountPlan{{}, {Every: 1}, {Every: maxHours + 1, Strange: 1}, {Every: 1, Strange: 1, Own: map[int64]int{4: -1}}, {Every: 1, Strange: 1, Own: map[int64]int{0: 1}}} {
		require.ErrorAs(t, s.SetAccountPlan(t.Context(), wrong), &invalid)
	}
	// A plan that cannot be read is not written over.
	require.NoError(t, s.Settings.Set(t.Context(), SettingConfig, `{`))
	require.Error(t, s.SetAccountPlan(t.Context(), plan))
}

func TestAnAccountThatCannotBeTestedForADayIsReported(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	f.other[5], f.full[4] = false, true
	h.pass(s, 4)
	require.Empty(t, h.told)
	good, _, _ := h.view()
	require.Equal(t, "waiting", good.Stage)
	h.now = h.now.Add(lateAfter - time.Hour)
	h.pass(s, 1)
	require.Empty(t, h.told)
	require.Empty(t, h.warnings())
	h.now = h.now.Add(time.Hour)
	h.pass(s, 3)
	require.Equal(t, []string{"Account test warning · good\nnot tested for a day: too busy, near its limit or stopped\nCustomers are sent to this account."}, h.told, "once")
	require.Equal(t, []Warning{{Account: 4, Name: "good", Kind: WarnLate, Serving: true, Models: []WarnedModel{}}}, h.warnings())
	f.full[4] = false
	h.pass(s, 2)
	require.EqualValues(t, 4, h.accountRuns()[0].Account())
	require.Empty(t, h.warnings())
	require.Len(t, h.told, 1)
}

func TestWarnings(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	require.Empty(t, h.warnings())
	f.down[6] = true
	h.pass(s, 5)
	other := Warning{Account: 5, Name: "strange", Kind: WarnOther, Serving: true, Models: []WarnedModel{{Model: "claude-opus-5-6", Closest: mismatch}}}
	require.Equal(t, []Warning{other, {Account: 6, Name: "new", Kind: WarnSilent, Models: []WarnedModel{{Model: "deepseek-flash"}}}}, h.warnings())
	good, strange, _ := h.view()
	require.Nil(t, good.Warning)
	require.Equal(t, &other, strange.Warning)

	// A test without a sure word takes no warning back, a match does.
	ask := func() {
		h.now = h.now.Add(time.Minute)
		require.NoError(t, s.RunAccounts(t.Context(), []int64{5, 6}))
		h.pass(s, 3)
	}
	f.down[5], f.down[6] = true, false
	ask()
	require.Equal(t, []Warning{other}, h.warnings())
	f.down[5], f.other[5] = false, false
	ask()
	require.Empty(t, h.warnings())
	// One model that no longer answers is said, although the other one still matches.
	f.models[4], f.rejects = []string{"claude-opus-5-6", "deepseek-flash"}, "deepseek-flash"
	h.now = h.now.Add(time.Minute)
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
	h.pass(s, 1)
	require.Equal(t, []Warning{{Account: 4, Name: "good", Kind: WarnSilent, Serving: true, Models: []WarnedModel{{Model: "deepseek-flash"}}}}, h.warnings())
	// The gateway switches an account off after some refusals: it leaves the list, and is not forgotten.
	gone := f.list[0]
	gone.Broken, gone.Serving = true, false
	f.list, f.broken = f.list[1:], []service.ModelCheckAccount{gone}
	require.Equal(t, []Warning{{Account: 4, Name: "good", Kind: WarnOff, Models: []WarnedModel{}}}, h.warnings())
	f.broken[0].Broken = false // an administrator did it
	require.Empty(t, h.warnings())
}

// A test that finds no room in the middle does not count: it is made again after some hours, and after a day it is said.
func TestATestWithoutRoomIsMadeAgain(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.pass(s, 5)
	h.plan(func(p *AccountPlan) { p.Every, p.Strange = 168, 168 })
	h.told = nil
	h.now = h.now.Add(4 * time.Hour)
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
	h.plan(func(p *AccountPlan) { p.Own = map[int64]int{4: 0} }) // what was asked for does not depend on the plan
	tests, start := 0, h.now
	for h.now.Sub(start) < lateAfter+4*time.Hour {
		f.after[4] = f.asked[4] + 1
		before := len(h.accountRuns())
		h.pass(s, 2)
		tests += len(h.accountRuns()) - before
		require.Empty(t, warningsOf(h, WarnSilent))
		h.now = h.now.Add(time.Hour)
	}
	require.InDelta(t, float64(h.now.Sub(start)/restAfter), tests, 2)
	require.Len(t, h.told, 1)
	require.Contains(t, h.told[0], "good\nnot tested for a day")
	require.Len(t, warningsOf(h, WarnLate), 1)
	good, _, _ := h.view()
	require.Equal(t, "waiting", good.Stage)
	require.True(t, good.Asked)
	delete(f.after, 4)
	h.now = h.now.Add(restAfter)
	h.pass(s, 2)
	good, _, _ = h.view()
	require.Empty(t, good.Stage)
	require.False(t, good.Asked)
	require.Empty(t, warningsOf(h, WarnLate))
}

func warningsOf(h *house, kind string) []Warning {
	return slices.DeleteFunc(h.warnings(), func(w Warning) bool { return w.Kind != kind })
}

// Three refusals within three hours switch an account off in the gateway. A plan of one test an hour must not do that.
func TestAnAccountThatRefusesRestsForSomeHours(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.plan(func(p *AccountPlan) { p.Every, p.Strange, p.Own = 1, 1, map[int64]int{5: 0, 6: 0} })
	f.code[4] = http.StatusForbidden
	for range 12 {
		h.pass(s, 2)
		h.now = h.now.Add(time.Hour)
	}
	require.InDelta(t, 3, f.asked[4], 1)
	f.code[4] = 0
	h.now = h.now.Add(restAfter)
	h.pass(s, 2)
	before := len(h.accountRuns())
	for range 4 {
		h.now = h.now.Add(time.Hour)
		h.pass(s, 2)
	}
	require.GreaterOrEqual(t, len(h.accountRuns())-before, 3, "every hour again once it answers")
}

func TestAnUnclearTestDoesNotRepeatTheNews(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.pass(s, 5)
	h.told = nil
	for range 3 {
		for _, down := range []bool{true, false} {
			h.now = h.now.Add(time.Hour)
			f.down[5] = down
			require.NoError(t, s.RunAccounts(t.Context(), []int64{5}))
			h.pass(s, 1)
		}
	}
	require.Len(t, h.told, 1, "it gave no answer once; that it looks like another model is known")
	require.Contains(t, h.told[0], "not completed")
}

func TestWhatIsAskedForComesFirst(t *testing.T) {
	h, _ := newAccounts(t)
	s := h.service()
	require.NoError(t, s.RunAccounts(t.Context(), []int64{6}))
	require.NoError(t, s.RunAccounts(t.Context(), []int64{5}))
	_, strange, fresh := h.view()
	require.True(t, strange.Asked && fresh.Asked)
	require.NoError(t, s.LeaveAccounts(t.Context(), []int64{5}))
	good, strange, fresh := h.view()
	require.Equal(t, []bool{false, false, true}, []bool{good.Asked, strange.Asked, fresh.Asked})
	h.pass(s, 1)
	require.EqualValues(t, 6, h.accountRuns()[0].Account())
	h.pass(s, 1)
	q, err := s.readQueue(t.Context())
	require.NoError(t, err)
	require.Empty(t, q.Asked, "what was answered leaves the queue")
}

// The database answers, and takes no change: the run stays open, and the next try waits for the next minute.
func TestARunThatCannotStartIsNotTriedAtOnce(t *testing.T) {
	h, _ := newAccounts(t)
	s := h.service()
	_, err := h.db.Exec(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'read only'; END $$;
		CREATE TRIGGER refuse BEFORE UPDATE ON model_check_runs FOR EACH STATEMENT EXECUTE FUNCTION refuse()`)
	require.NoError(t, err)
	for len(s.wake) > 0 {
		<-s.wake
	}
	s.pass(t.Context())
	require.Empty(t, s.wake)
	_, err = h.db.Exec(`DROP TRIGGER refuse ON model_check_runs`)
	require.NoError(t, err)
	s.pass(t.Context())
	require.Len(t, s.wake, 1)
	require.Len(t, h.accountRuns(), 1)
}

func TestOldTestsOfAccountsAreForgotten(t *testing.T) {
	h, _ := newAccounts(t)
	s := h.service()
	h.pass(s, 4)
	weekly := 0
	require.NoError(t, h.db.QueryRow(`SELECT COUNT(*) FROM model_check_runs WHERE kind = 'weekly'`).Scan(&weekly))
	h.now = h.now.Add(pastShown + time.Hour)
	require.NoError(t, h.settings.Set(t.Context(), settingLibrary, `{"checked_at":"`+h.now.Format(time.RFC3339)+`","commit":"x"}`))
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
	h.pass(s, 2)
	left, all := 0, 0
	require.NoError(t, h.db.QueryRow(`SELECT COUNT(*) FILTER (WHERE created_at < $1 AND kind <> 'weekly'), COUNT(*) FILTER (WHERE kind = 'weekly') FROM model_check_runs`, h.now.Add(-pastShown)).Scan(&left, &all))
	require.Zero(t, left)
	require.GreaterOrEqual(t, all, weekly, "the weeks stay")
}

func TestTwoSureResultsEndAMismatch(t *testing.T) {
	run := func(account int64, r Result) *Run {
		r.Model = "m"
		return &Run{State: Finished, Models: []Choice{{Model: "m", Account: account}}, Results: []Result{r}}
	}
	same, other, unclear := Result{Outcome: fingerprint.Match}, Result{Entry: "a", Closest: "b", ClosestBy: 1}, Result{}
	for name, c := range map[string]struct {
		newest []Result
		want   bool
	}{
		"never tested": {nil, false}, "nothing sure": {[]Result{unclear}, false}, "another model": {[]Result{other}, true},
		"one good day": {[]Result{same, other}, true}, "two good days": {[]Result{same, same, other}, false},
		"an unclear day proves nothing": {[]Result{unclear, same, unclear, other}, true}, "again": {[]Result{other, same, same}, true},
	} {
		runs := []*Run{run(2, other)}
		for _, r := range c.newest {
			runs = append(runs, run(1, r))
		}
		require.Equal(t, c.want, mismatched(runs, 1), name)
	}
}

// The gateway takes an account from the customers after some answers such as 403. A test must not bring that about.
func TestARefusedAccountIsNotAskedAgain(t *testing.T) {
	for code, want := range map[int]int{http.StatusForbidden: 1, http.StatusNotFound: 2} {
		h, f := newAccounts(t)
		s := h.service()
		f.models[4], f.code[4] = []string{"claude-opus-5-6", "deepseek-flash"}, code
		require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
		h.pass(s, 1)
		run := h.accountRuns()[0]
		require.Equal(t, Finished, run.State)
		require.Len(t, run.Results, 2)
		for _, res := range run.Results {
			require.True(t, res.Done)
			require.Equal(t, StopFailures, res.Stop)
			require.Equal(t, LookUnclear, lookOf(res))
		}
		require.Equal(t, want, f.asked[4], "%d: the first 403 ends the run, another refusal only the model", code)
	}
}

func TestABusyAccountIsNoNews(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.pass(s, 5)
	h.told = nil
	h.now = h.now.Add(time.Minute)
	f.after[5] = f.asked[5] + 4 // it fills up in the second round
	require.NoError(t, s.RunAccounts(t.Context(), []int64{5}))
	h.pass(s, 1)
	res := h.accountRuns()[0].Results[0]
	require.Equal(t, StopNoRoom, res.Stop)
	require.Positive(t, res.Numbers, "what was answered is not lost")
	require.Equal(t, LookOther, lookOf(res))
	delete(f.after, 5)
	f.after[4] = f.asked[4] + 1
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
	h.pass(s, 1)
	require.Equal(t, LookUnclear, lookOf(h.accountRuns()[0].Results[0]))
	require.Empty(t, h.told)
}

func TestAReleaseIsNoLackOfRoom(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	h.now = time.Date(2027, 1, 5, 20, 40, 0, 0, time.UTC)
	require.NoError(t, s.RunAccounts(t.Context(), []int64{4}))
	f.after[4] = 1 // it fills up at once
	sleep := s.Sleep
	s.Sleep = func(ctx context.Context, d time.Duration) {
		sleep(ctx, d)
		if s.Now().After(time.Date(2027, 1, 5, 23, 0, 0, 0, time.UTC)) { // 2 h 20 min after the start
			f.mu.Lock()
			delete(f.after, 4)
			f.mu.Unlock()
		}
	}
	h.pass(s, 1)
	require.Equal(t, LookSame, lookOf(h.accountRuns()[0].Results[0]))
}

// A model that rests for some minutes does not stay out for a week, and one at its weekly limit does not hold up the rest.
func TestAModelThatRestsIsWaitedForHalfADay(t *testing.T) {
	h, f := newAccounts(t)
	s := h.service()
	f.models[4] = []string{"claude-opus-5-6", "deepseek-flash"}
	h.pass(s, 5)
	require.Len(t, h.accountRuns(), 3)
	h.nextWeek()
	f.models[5], f.models[6] = nil, nil
	f.rests["deepseek-flash"] = true
	h.pass(s, 3)
	require.Len(t, h.accountRuns(), 3)
	h.now = h.now.Add(roomPatience)
	h.pass(s, 2)
	require.Len(t, h.accountRuns(), 4)
	require.Len(t, h.accountRuns()[0].Results, 1)
}
