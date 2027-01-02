package modelcheck

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// Accounts is the way to one given account (service.ModelCheckGateway).
type Accounts interface {
	// List returns the active accounts, and a function that says which models an account answers.
	List(ctx context.Context) ([]service.ModelCheckAccount, func(id int64, model string) bool, error)
	// Find returns an account in any state.
	Find(ctx context.Context, id int64) (service.ModelCheckAccount, error)
	HasRoom(ctx context.Context, id int64, model string) (bool, error)
	Client(id int64) *http.Client
}

const (
	accountURL     = "http://account" // never dialled: the client of an account answers inside this process
	accountTraffic = 7 * 24 * time.Hour
	testsShown     = 12             // of each account
	testsRead      = 30             // a test without a sure result must not make the plan forget the one before it
	lateAfter      = 24 * time.Hour // an account that could not be tested for so long is worth a warning
	// After a test that failed, or that found no room, the next one waits this long. The gateway switches an account off
	// after three refusals within three hours, whoever asked: tests alone must not bring that about.
	restAfter = 4 * time.Hour
)

// queue is what the plan of the accounts must remember between two looks at it.
type queue struct {
	Asked   map[int64]time.Time `json:"asked,omitempty"`   // an administrator wants these tested as soon as they have room
	Waiting map[int64]wait      `json:"waiting,omitempty"` // due, and without room
}

type wait struct {
	Since time.Time `json:"since"`
	Told  bool      `json:"told,omitempty"` // the administrators know it
}

func (s *Service) readQueue(ctx context.Context) (q queue, err error) {
	value, err := s.Settings.Get(ctx, settingQueue)
	if err != nil || value == "" {
		return q, err
	}
	if json.Unmarshal([]byte(value), &q) != nil {
		return queue{}, nil // nothing in it is worth stopping the plan for
	}
	return q, nil
}

// changeQueue stores the queue when change says that it did something.
func (s *Service) changeQueue(ctx context.Context, change func(*queue) bool) error {
	s.settingsMu.Lock()
	defer s.settingsMu.Unlock()
	q, err := s.readQueue(ctx)
	if err != nil || !change(&q) {
		return err
	}
	return s.store(ctx, settingQueue, q)
}

// forAccount points a run at its account.
func (s *Service) forAccount(r *runner, id int64) {
	r.client, r.baseURL, r.lanes = s.Accounts.Client(id), accountURL, accountLanes
	r.room = func(ctx context.Context, model string) (bool, error) { return s.Accounts.HasRoom(ctx, id, model) }
}

// turn says when an account is tested, and why.
type turn struct {
	service.ModelCheckAccount
	choices []Choice
	strange bool
	hours   int           // from one test to the next; 0 when it is never tested by itself
	step    time.Duration // the same after this newest test
	last    time.Time     // the newest test; zero when there was none
	full    bool          // the newest test found no room, so it does not count and must be made again
	asked   time.Time     // when an administrator asked for it
}

// at is when the account is due by itself.
func (t turn) at() time.Time {
	if t.last.IsZero() {
		return t.last
	}
	return t.last.Add(t.step)
}

func (t turn) due(now time.Time) bool {
	if !t.asked.IsZero() {
		return t.asked.After(t.last) || !t.last.Add(restAfter).After(now)
	}
	return t.hours > 0 && !t.at().After(now)
}

// turns lists every account that the library can read, in the order of the accounts, with the newest tests of all.
func (s *Service) turns(ctx context.Context, cfg Config) (list []turn, runs []*Run, q queue, err error) {
	accounts, answers, err := s.Accounts.List(ctx)
	if err != nil {
		return nil, nil, q, err
	}
	lib, err := s.Books.Current()
	if err != nil {
		return nil, nil, q, err
	}
	tested, err := s.Store.Tested(ctx)
	if err != nil {
		return nil, nil, q, err
	}
	if runs, err = s.Store.OfAccounts(ctx, testsRead); err != nil {
		return nil, nil, q, err
	}
	if q, err = s.readQueue(ctx); err != nil {
		return nil, nil, q, err
	}
	for _, a := range accounts {
		t := turn{ModelCheckAccount: a, choices: readable(cfg, lib, a.ID, answers), strange: mismatched(runs, a.ID)}
		if len(t.choices) == 0 {
			continue
		}
		t.hours, t.last = cfg.Accounts.hours(a.ID, t.strange), tested[a.ID]
		t.step = time.Duration(t.hours) * time.Hour
		if newest := newestOf(runs, a.ID); newest != nil && newest.State != Stopped {
			switch {
			case noRoom(newest):
				_, asked := q.Asked[a.ID]
				t.full, t.step = asked || t.hours > 0, min(t.step, restAfter)
			case len(failed(newest)) > 0:
				t.step = max(t.step, restAfter)
			}
		}
		if asked := q.Asked[a.ID]; asked.After(t.last) || t.full {
			t.asked = asked
		}
		list = append(list, t)
	}
	return list, runs, q, nil
}

func newestOf(runs []*Run, id int64) *Run {
	if i := slices.IndexFunc(runs, func(r *Run) bool { return r.Account() == id }); i >= 0 {
		return runs[i]
	}
	return nil
}

// noRoom says that the account was too busy for any sure word. Such a test does not count.
func noRoom(r *Run) bool {
	return r.State == Finished && slices.ContainsFunc(r.Results, func(res Result) bool { return res.Stop == StopNoRoom }) &&
		!slices.ContainsFunc(r.Results, func(res Result) bool { return lookOf(res) != LookUnclear })
}

// failed lists the models that brought no sure word although they were asked: every one of a run that broke off, those
// that gave no answers or reached their budget, and all of them when none is sure.
func failed(r *Run) (models []string) {
	if noRoom(r) {
		return nil
	}
	none := !slices.ContainsFunc(r.Results, func(res Result) bool { return lookOf(res) != LookUnclear })
	for _, res := range r.Results {
		if lookOf(res) == LookUnclear && res.Stop != StopNoRoom && (none || r.State == Failed || res.Stop != "") {
			models = append(models, res.Model)
		}
	}
	return models
}

// nextAccount returns the plan for the next account, or nil: first those that an administrator asked for, then those that
// were never tested, then the one that is due the longest. An account without room keeps its turn, and after a day the
// administrators hear about it.
func (s *Service) nextAccount(ctx context.Context, cfg Config) ([]Choice, error) {
	now := s.Now()
	if s.Accounts == nil || inRelease(now) {
		return nil, nil
	}
	all, _, _, err := s.turns(ctx, cfg)
	if err != nil {
		return nil, err
	}
	list := slices.DeleteFunc(slices.Clone(all), func(t turn) bool { return !t.due(now) })
	slices.SortStableFunc(list, func(a, b turn) int {
		if a.asked.IsZero() != b.asked.IsZero() {
			return cmp.Compare(b.asked.Unix(), a.asked.Unix()) // the zero time is the earliest
		}
		return cmp.Or(a.asked.Compare(b.asked), a.at().Compare(b.at()))
	})
	var next []Choice
	full := map[int64]bool{}
	for _, t := range list {
		choices := s.withRoom(ctx, slices.Clone(t.choices))
		// A model that rests for some minutes must not stay out until the next test; one at its weekly limit may.
		patient := t.asked.IsZero() && !t.last.IsZero() && now.Sub(t.at()) < min(roomPatience, t.step/2)
		if len(choices) == 0 || patient && len(choices) < len(t.choices) {
			full[t.ID] = true
			continue
		}
		next = choices
		break
	}
	late := []turn{}
	err = s.changeQueue(ctx, func(q *queue) (changed bool) {
		at := func(id int64) int { return slices.IndexFunc(all, func(t turn) bool { return t.ID == id }) }
		for id, asked := range q.Asked { // answered, or gone
			if i := at(id); i < 0 || all[i].asked.IsZero() && !asked.After(all[i].last) {
				delete(q.Asked, id)
				changed = true
			}
		}
		for id := range q.Waiting {
			if i := at(id); i < 0 || !all[i].due(now) && !all[i].full {
				delete(q.Waiting, id)
				changed = true
			}
		}
		for _, t := range all {
			w, waits := q.Waiting[t.ID]
			switch {
			case !waits && t.full:
				w = wait{Since: t.last}
			case !waits && full[t.ID]:
				w = wait{Since: now}
			case waits && !w.Told && now.Sub(w.Since) >= lateAfter && (next == nil || next[0].Account != t.ID):
				w.Told = true
				late = append(late, t)
			default:
				continue
			}
			if q.Waiting == nil {
				q.Waiting = map[int64]wait{}
			}
			q.Waiting[t.ID], changed = w, true
		}
		return changed
	})
	if err != nil {
		return nil, err
	}
	for _, t := range late {
		s.Tell(ctx, func(lang string) string {
			return say(lang, "账号检测警告 · ", "Account test warning · ") + t.Name + "\n" + say(lang, "一天没有测成：太忙、接近上限或已停用", "not tested for a day: too busy, near its limit or stopped") + serving(lang, t.Serving)
		})
	}
	return next, nil
}

// mismatched says that an account lately answered with another model: one of the two newest sure results of a model says so.
// A result that is not sure ends nothing. The runs are the newest first.
func mismatched(runs []*Run, id int64) bool {
	sure := map[string]int{}
	for _, r := range runs {
		if r.Account() != id || r.State != Finished {
			continue
		}
		for _, res := range r.Results {
			look := lookOf(res)
			if look == LookUnclear || sure[res.Model] == 2 {
				continue
			}
			if look == LookOther {
				return true
			}
			sure[res.Model]++
		}
	}
	return false
}

// readable lists the models of the plan that this account answers and that the library knows.
func readable(cfg Config, lib *library.Library, id int64, answers func(int64, string) bool) (choices []Choice) {
	for _, m := range cfg.Models {
		if answers(id, m.Model) && lib.Has(fingerprint.Entries(m.Model, m.Entry)[0]) {
			m.Account, m.Effort = id, numbersOnly
			choices = append(choices, m)
		}
	}
	return choices
}

// withRoom keeps the models that the account may answer now. A model at its own limit must not hold up the others.
func (s *Service) withRoom(ctx context.Context, choices []Choice) []Choice {
	return slices.DeleteFunc(choices, func(c Choice) bool {
		room, err := s.Accounts.HasRoom(ctx, c.Account, c.Model)
		s.warn(ctx, "model_check_room_failed", err)
		return err != nil || !room
	})
}

// planAccount writes the run of one account: numbers only. The questions say little about which model answers, and they
// cost ten times as much.
func (s *Service) planAccount(ctx context.Context, cfg Config, choices []Choice) (*Run, error) {
	s.warn(ctx, "model_check_forget_failed", s.Store.Forget(ctx, s.Now().Add(-pastShown)))
	run, err := s.newRun(Single, s.Now(), cfg, choices)
	if err != nil {
		return nil, err
	}
	run.Questions = []quiz.Question{}
	return run, s.Store.Create(ctx, run)
}

// RunAccounts puts accounts in front of all others. Each is tested as soon as no other test runs and it has room.
func (s *Service) RunAccounts(ctx context.Context, ids []int64) error {
	if s.Accounts == nil {
		return ErrNotFound
	}
	cfg, err := s.config(ctx)
	if err != nil {
		return err
	}
	list, _, _, err := s.turns(ctx, cfg)
	if err != nil {
		return err
	}
	open, err := s.Store.Open(ctx)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if !slices.ContainsFunc(list, func(t turn) bool { return t.ID == id }) {
			return &Invalid{Reason: fmt.Sprintf("account %d is not active, or answers no model of the list that the library knows", id)}
		}
	}
	err = s.changeQueue(ctx, func(q *queue) bool {
		if q.Asked == nil {
			q.Asked = map[int64]time.Time{}
		}
		for _, id := range ids {
			waits := slices.ContainsFunc(list, func(t turn) bool { return t.ID == id && t.asked.After(t.last) })
			if !waits && (open == nil || open.Account() != id) {
				q.Asked[id] = s.Now().Truncate(time.Second) // surely before the run that answers it
			}
		}
		return true
	})
	if err != nil {
		return err
	}
	s.hurry()
	return nil
}

// LeaveAccounts takes accounts out of the queue again. A test that runs goes on.
func (s *Service) LeaveAccounts(ctx context.Context, ids []int64) error {
	return s.changeQueue(ctx, func(q *queue) (changed bool) {
		for _, id := range ids {
			if _, waits := q.Asked[id]; waits {
				delete(q.Asked, id)
				changed = true
			}
		}
		return changed
	})
}

// Look is what the numbers say about one model of one account.
type Look string

const (
	LookSame    Look = "same"    // the model that was asked for
	LookOther   Look = "other"   // surely another name of the library
	LookUnclear Look = "unclear" // no sure reading
)

func lookOf(r Result) Look {
	switch {
	case r.Outcome == fingerprint.Match:
		return LookSame
	case r.Closest != "" && r.Closest != r.Entry && r.ClosestBy >= fingerprint.Sure:
		return LookOther
	}
	return LookUnclear
}

// AccountsPage is every account with its newest test, its earlier tests and what customers asked it in the last week.
func (s *Service) AccountsPage(ctx context.Context) (*AccountsView, error) {
	now := s.Now().UTC()
	v := &AccountsView{Since: now.Add(-accountTraffic), Accounts: []AccountView{}, Shapes: map[string][]int{}}
	if s.Accounts == nil {
		return v, nil
	}
	cfg, err := s.config(ctx)
	if err != nil {
		return nil, err
	}
	v.Plan = cfg.Accounts
	list, runs, q, err := s.turns(ctx, cfg)
	if err != nil {
		return nil, err
	}
	models := make([]string, len(cfg.Models))
	for i, m := range cfg.Models {
		models[i] = m.Model
	}
	traffic, err := s.Store.Traffic(ctx, v.Since, models, cfg.KeyID)
	if err != nil {
		return nil, err
	}
	open, err := s.Store.Open(ctx)
	if err != nil {
		return nil, err
	}
	v.Busy = open != nil
	for _, a := range list {
		view := AccountView{ID: a.ID, Name: a.Name, Platform: a.Platform, Plan: a.Plan, Serving: a.Serving, Strange: a.strange, Hours: a.hours, Asked: !a.asked.IsZero(), Warning: warningOf(a, runs, q), Models: []AccountModel{}, Tests: []AccountTest{}}
		_, waits := q.Waiting[a.ID]
		switch {
		case open != nil && open.Account() == a.ID:
			view.Stage = "testing"
		case waits:
			view.Stage = "waiting"
		case a.due(now):
			view.Stage = "queued"
		case a.hours > 0:
			at := a.at()
			view.NextAt = &at
		}
		v.Busy = v.Busy || view.Stage == "queued"
		for _, c := range a.choices {
			view.Models = append(view.Models, AccountModel{Name: c.Model, Requests: traffic[a.ID][c.Model]})
		}
		for _, r := range runs {
			if r.Account() != a.ID || r.State != Finished {
				continue
			}
			if len(view.Tests) == testsShown {
				break
			}
			newest := len(view.Tests) == 0
			if newest {
				if r, err = s.Store.Get(ctx, r.ID); err != nil { // with its drawings
					return nil, err
				}
			}
			view.Tests = append(view.Tests, accountTest(r, newest, v.Shapes))
		}
		v.Accounts = append(v.Accounts, view)
	}
	return v, nil
}

// AccountTest is one earlier test of an account with its numbers.
func (s *Service) AccountTest(ctx context.Context, id int64) (*AccountTestView, error) {
	r, err := s.Store.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	if r.Account() == 0 || r.State != Finished {
		return nil, ErrNotFound
	}
	v := &AccountTestView{Shapes: map[string][]int{}}
	v.Test = accountTest(r, true, v.Shapes)
	return v, nil
}

// accountTest puts a run into the page. The library's shapes are collected once for all accounts.
func accountTest(r *Run, drawing bool, shapes map[string][]int) AccountTest {
	t := AccountTest{ID: r.ID, At: r.CreatedAt, Results: make([]AccountResult, len(r.Results))}
	for i, res := range r.Results {
		t.Results[i] = AccountResult{
			Model: res.Model, Look: lookOf(res), Entry: res.Entry, Confidence: res.Confidence, Closest: res.Closest, ClosestBy: res.ClosestBy,
			Rounds: res.Rounds, Numbers: res.Numbers, Stop: res.Stop,
		}
		if !drawing {
			continue
		}
		t.Results[i].Now = res.Drawing.Now
		if res.Drawing.Expected != nil {
			shapes[res.Entry] = res.Drawing.Expected
		}
		if res.Drawing.Other != "" {
			shapes[res.Drawing.Other] = res.Drawing.OtherNow
		}
	}
	return t
}

// tellAccount reports an account only when something changed since its last test: an account that is known to answer with
// another model is not worth a message every week, one that starts to do so is.
func (s *Service) tellAccount(ctx context.Context, r *Run) {
	if r.State == Stopped {
		return
	}
	a, err := s.Accounts.Find(ctx, r.Account())
	if err != nil {
		a.Name = fmt.Sprintf("#%d", r.Account())
	}
	if r.State != Finished {
		s.Tell(ctx, func(lang string) string {
			return say(lang, "账号检测中断 · ", "Account test failed · ") + a.Name + "\n" + r.Note + serving(lang, a.Serving)
		})
		return
	}
	runs, err := s.Store.OfAccounts(ctx, testsRead)
	s.warn(ctx, "model_check_read_failed", err)
	sure, last, unclear := map[string]string{}, map[string]Look{}, map[string]time.Time{} // the newest earlier ones
	for _, old := range runs {
		if old.ID >= r.ID || old.Account() != r.Account() || old.State != Finished {
			continue
		}
		for _, res := range old.Results {
			if res.Stop == StopNoRoom {
				continue // a busy account says nothing
			}
			look := lookOf(res)
			if _, ok := last[res.Model]; !ok {
				last[res.Model] = look
			}
			if look == LookUnclear {
				if unclear[res.Model].IsZero() {
					unclear[res.Model] = old.CreatedAt
				}
			} else if sure[res.Model] == "" {
				sure[res.Model] = verdict(res)
			}
		}
	}
	changed := slices.DeleteFunc(slices.Clone(r.Results), func(res Result) bool {
		switch {
		case res.Stop == StopNoRoom:
			return true
		case lookOf(res) == LookUnclear: // news after a sure word, and at most once a day
			return last[res.Model] == LookUnclear || r.CreatedAt.Sub(unclear[res.Model]) < 24*time.Hour
		}
		return cmp.Or(sure[res.Model], string(LookSame)) == verdict(res)
	})
	if len(changed) == 0 {
		return
	}
	s.Tell(ctx, func(lang string) string { return accountNotice(lang, a, changed) })
}

// verdict is what must change before an administrator hears about the model again.
func verdict(r Result) string {
	if look := lookOf(r); look != LookOther {
		return string(look)
	}
	return string(LookOther) + " " + r.Closest
}

func accountNotice(lang string, a service.ModelCheckAccount, changed []Result) string {
	bad := slices.ContainsFunc(changed, func(res Result) bool { return lookOf(res) != LookSame })
	var b strings.Builder
	if bad {
		_, _ = b.WriteString(say(lang, "账号检测警告 · ", "Account test warning · "))
	} else {
		_, _ = b.WriteString(say(lang, "账号检测恢复一致 · ", "Account test: matches again · "))
	}
	_, _ = b.WriteString(a.Name)
	for _, res := range changed {
		words := say(lang, "一致", "match")
		if lookOf(res) != LookSame {
			words = resultWords(lang, res)
		}
		_, _ = b.WriteString("\n" + res.Model + ": " + words)
	}
	if bad {
		_, _ = b.WriteString(serving(lang, a.Serving))
	}
	return b.String()
}

// serving says whether customers are reached by what is wrong.
func serving(lang string, yes bool) string {
	if yes {
		return "\n" + say(lang, "这个账号正在接客户。", "Customers are sent to this account.")
	}
	return "\n" + say(lang, "这个账号现在不接客户。", "No customers are sent to this account now.")
}

// warningOf says what is wrong with an account, or nil: it looks like another model, its last test brought no word about
// a model, or it could not be tested for a day.
func warningOf(a turn, runs []*Run, q queue) *Warning {
	w := &Warning{Account: a.ID, Name: a.Name, Serving: a.Serving, Models: []WarnedModel{}}
	seen := map[string]bool{}
	var last *Run
	for _, r := range runs {
		if r.Account() != a.ID || r.State == Stopped {
			continue
		}
		if last == nil && !noRoom(r) {
			last = r
		}
		for _, res := range r.Results {
			look := lookOf(res)
			if look == LookUnclear || seen[res.Model] || !slices.ContainsFunc(a.choices, func(c Choice) bool { return c.Model == res.Model }) {
				continue
			}
			seen[res.Model] = true // the newest sure word about this model
			if look == LookOther {
				w.Models = append(w.Models, WarnedModel{Model: res.Model, Closest: res.Closest})
			}
		}
	}
	if len(w.Models) > 0 {
		w.Kind = WarnOther
		return w
	}
	if last != nil {
		for _, model := range failed(last) {
			w.Models = append(w.Models, WarnedModel{Model: model})
		}
	}
	switch {
	case len(w.Models) > 0:
		w.Kind = WarnSilent
	case q.Waiting[a.ID].Told:
		w.Kind = WarnLate
	default:
		return nil
	}
	return w
}

// Warnings is what the administrator's pages show without being asked.
func (s *Service) Warnings(ctx context.Context) ([]Warning, error) {
	found := []Warning{}
	if s.Accounts == nil {
		return found, nil
	}
	cfg, err := s.config(ctx)
	if err != nil {
		return nil, err
	}
	list, runs, q, err := s.turns(ctx, cfg)
	if err != nil {
		return nil, err
	}
	for _, a := range list {
		if w := warningOf(a, runs, q); w != nil {
			found = append(found, *w)
		}
	}
	// The gateway switches an account off after some refusals. It is then in no list, and its last test says why.
	gone := map[int64]bool{}
	for _, r := range runs {
		id := r.Account()
		if gone[id] || slices.ContainsFunc(list, func(t turn) bool { return t.ID == id }) {
			continue
		}
		gone[id] = true
		if len(failed(r)) == 0 {
			continue
		}
		if a, err := s.Accounts.Find(ctx, id); err == nil && a.Broken {
			found = append(found, Warning{Account: id, Name: a.Name, Kind: WarnOff, Models: []WarnedModel{}})
		}
	}
	return found, nil
}
