package modelcheck

import (
	"cmp"
	"context"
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
	HasRoom(ctx context.Context, id int64, model string) (bool, error)
	Client(id int64) *http.Client
}

const (
	accountURL     = "http://account" // never dialled: the client of an account answers inside this process
	accountTraffic = 7 * 24 * time.Hour
	again          = 24 * time.Hour      // an account that answers with another model is tested again after this time
	watched        = 30 * 24 * time.Hour // how far back such an answer is looked for
)

// forAccount points a run at its account.
func (s *Service) forAccount(r *runner, id int64) {
	r.client, r.baseURL, r.lanes = s.Accounts.Client(id), accountURL, accountLanes
	r.room = func(ctx context.Context, model string) (bool, error) { return s.Accounts.HasRoom(ctx, id, model) }
}

// nextAccount returns the plan for the next account that is due, or nil. Each account is due once after every planned
// time; one that was never tested is due at once, and comes first. One that answers with another model is due every day
// until it stops to do so (owner, 2 January 2027). An account without room keeps its turn.
func (s *Service) nextAccount(ctx context.Context, cfg Config) ([]Choice, error) {
	if !cfg.Enabled || s.Accounts == nil || inRelease(s.Now()) {
		return nil, nil
	}
	tested, err := s.Store.Tested(ctx)
	if err != nil {
		return nil, err
	}
	list, answers, err := s.Accounts.List(ctx)
	if err != nil {
		return nil, err
	}
	lib, err := s.Books.Current()
	if err != nil {
		return nil, err
	}
	runs, err := s.Store.OfAccounts(ctx, s.Now().Add(-watched))
	if err != nil {
		return nil, err
	}
	last, _ := cfg.Due(s.Now())
	if last.Before(cfg.Since) {
		last = time.Time{} // as for the week: a time before the plan is never made up for
	}
	slices.SortStableFunc(list, func(a, b service.ModelCheckAccount) int { return tested[a.ID].Compare(tested[b.ID]) })
	for _, a := range list {
		at := tested[a.ID]
		due := last
		switch {
		case at.IsZero() || at.Before(last):
		case s.Now().Sub(at) >= again && mismatched(runs, a.ID):
			due = at.Add(again)
		default:
			continue
		}
		all := readable(cfg, lib, a.ID, answers)
		choices := s.withRoom(ctx, slices.Clone(all))
		if len(choices) < len(all) && !at.IsZero() && s.Now().Sub(due) < roomPatience {
			continue // a model that rests for some minutes must not stay out for a week; one at its weekly limit may
		}
		if len(choices) > 0 {
			return choices, nil
		}
	}
	return nil, nil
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
	run, err := s.newRun(Single, s.Now(), cfg, choices)
	if err != nil {
		return nil, err
	}
	run.Questions = []quiz.Question{}
	return run, s.Store.Create(ctx, run)
}

// RunAccount tests one account now.
func (s *Service) RunAccount(ctx context.Context, id int64) error {
	if s.Accounts == nil {
		return ErrNotFound
	}
	cfg, err := s.config(ctx)
	if err != nil {
		return err
	}
	list, answers, err := s.Accounts.List(ctx)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(list, func(a service.ModelCheckAccount) bool { return a.ID == id }) {
		return ErrNotFound
	}
	lib, err := s.Books.Current()
	if err != nil {
		return err
	}
	choices := readable(cfg, lib, id, answers)
	if len(choices) == 0 {
		return &Invalid{Reason: "this account answers no model of the list that the library knows"}
	}
	if choices = s.withRoom(ctx, choices); len(choices) == 0 {
		return &Invalid{Reason: "this account is busy, near its limit or stopped; try again later"}
	}
	if _, err := s.planAccount(ctx, cfg, choices); err != nil {
		return err
	}
	s.hurry()
	return nil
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
	list, answers, err := s.Accounts.List(ctx)
	if err != nil {
		return nil, err
	}
	lib, err := s.Books.Current()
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
	runs, err := s.Store.OfAccounts(ctx, now.Add(-pastShown))
	if err != nil {
		return nil, err
	}
	open, err := s.Store.Open(ctx)
	if err != nil {
		return nil, err
	}
	if open != nil {
		v.Busy, v.Testing = true, open.Account()
	}
	for _, a := range list {
		choices := readable(cfg, lib, a.ID, answers)
		if len(choices) == 0 {
			continue
		}
		view := AccountView{ID: a.ID, Name: a.Name, Platform: a.Platform, Plan: a.Plan, Serving: a.Serving, Daily: mismatched(runs, a.ID), Models: []AccountModel{}, Tests: []AccountTest{}}
		for _, c := range choices {
			view.Models = append(view.Models, AccountModel{Name: c.Model, Requests: traffic[a.ID][c.Model]})
		}
		for _, r := range runs {
			if r.Account() != a.ID || r.State != Finished {
				continue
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
	name := fmt.Sprintf("#%d", r.Account())
	if list, _, err := s.Accounts.List(ctx); err == nil {
		if i := slices.IndexFunc(list, func(a service.ModelCheckAccount) bool { return a.ID == r.Account() }); i >= 0 {
			name = list[i].Name
		}
	}
	if r.State != Finished {
		s.Tell(ctx, func(lang string) string {
			return say(lang, "账号检测中断 · ", "Account test failed · ") + name + "\n" + r.Note
		})
		return
	}
	before := map[string]string{} // the newest earlier word about each model
	runs, err := s.Store.OfAccounts(ctx, s.Now().Add(-pastShown))
	s.warn(ctx, "model_check_read_failed", err)
	for _, old := range runs {
		if old.ID >= r.ID || old.Account() != r.Account() || old.State != Finished {
			continue
		}
		for _, res := range old.Results {
			if _, ok := before[res.Model]; !ok && res.Stop != StopNoRoom {
				before[res.Model] = verdict(res)
			}
		}
	}
	changed := slices.DeleteFunc(slices.Clone(r.Results), func(res Result) bool {
		return res.Stop == StopNoRoom || // a busy account says nothing
			cmp.Or(before[res.Model], string(LookSame)) == verdict(res)
	})
	if len(changed) == 0 {
		return
	}
	s.Tell(ctx, func(lang string) string { return accountNotice(lang, name, changed) })
}

// verdict is what must change before an administrator hears about the model again.
func verdict(r Result) string {
	if look := lookOf(r); look != LookOther {
		return string(look)
	}
	return string(LookOther) + " " + r.Closest
}

func accountNotice(lang, name string, changed []Result) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s · %s", say(lang, "账号检测结果有变化", "Account test: a result changed"), name)
	for _, res := range changed {
		words := say(lang, "恢复一致", "matches again")
		if lookOf(res) != LookSame {
			words = resultWords(lang, res)
		}
		_, _ = b.WriteString("\n" + res.Model + ": " + words)
	}
	return b.String()
}
