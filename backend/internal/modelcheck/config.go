package modelcheck

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
)

// Config is what an administrator sets. It is stored as one JSON setting. The page's visibility is another setting.
type Config struct {
	Enabled     bool     `json:"enabled"` // the weekly run by itself
	Weekday     int      `json:"weekday"` // 0 is Sunday; day and time are UTC
	Hour        int      `json:"hour"`
	Minute      int      `json:"minute"`
	Models      []Choice `json:"models"`
	ModelBudget int      `json:"model_budget"` // output tokens for one model in one run, with thinking
	RunBudget   int      `json:"run_budget"`
	KeyID       int64    `json:"key_id"` // the internal API key
	// Since is when the plan last changed. A time before it is never made up for.
	Since    time.Time   `json:"since"`
	Accounts AccountPlan `json:"accounts"`
}

// AccountPlan says how often every single account is tested by itself (owner, 2 January 2027: freely, and each account in
// its own way).
type AccountPlan struct {
	Enabled bool          `json:"enabled"`
	Every   int           `json:"every"`   // hours from one test of an account to the next
	Strange int           `json:"strange"` // the same, while the account looks like another model
	Own     map[int64]int `json:"own"`     // accounts with hours of their own, whatever their result; 0 is never
}

// hours is the time between two tests of an account, 0 for never.
func (p AccountPlan) hours(id int64, strange bool) int {
	own, has := p.Own[id]
	switch {
	case !p.Enabled:
		return 0
	case has:
		return own
	case strange:
		return p.Strange
	}
	return p.Every
}

// Check says what is wrong with the plan, in words for the administrator.
func (p *AccountPlan) Check() error {
	valid := func(hours int) bool { return hours >= 1 && hours <= maxHours }
	if !valid(p.Every) || !valid(p.Strange) {
		return fmt.Errorf("the time between two tests must be 1 to %d hours", maxHours)
	}
	if len(p.Own) > maxOwn {
		return fmt.Errorf("at most %d accounts can have a time of their own", maxOwn)
	}
	for id, hours := range p.Own {
		if id <= 0 || hours != 0 && !valid(hours) {
			return fmt.Errorf("the time of an account must be 0 (never) or 1 to %d hours", maxHours)
		}
	}
	if p.Own == nil {
		p.Own = map[int64]int{}
	}
	return nil
}

// Choice is one model of the list.
type Choice struct {
	Model  string `json:"model"`
	Effort string `json:"effort"`          // for the questions; the numbers always run at low effort
	Entry  string `json:"entry,omitempty"` // library entry, when the name does not say it
	// Account is set only in the run of one account, never in the plan.
	Account int64 `json:"account,omitempty"`
}

// SettingConfig is the key of Config in the settings table. The public model status reads key_id from it to leave our
// own requests out.
const SettingConfig = "model_check_config"

// DefaultConfig is the plan that the owner agreed to on 31 December 2026. The weekly run is off until a key is chosen.
func DefaultConfig() Config {
	c := Config{Weekday: int(time.Tuesday), Hour: 19, ModelBudget: 150_000, RunBudget: 1_000_000, Accounts: AccountPlan{Every: 7 * 24, Strange: 24, Own: map[int64]int{}}}
	for _, m := range []string{"claude-opus-5-6", "claude-sonnet-5-6", "claude-fable-5-2", "gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.1-sol", "gpt-6-luna", "deepseek-flash"} {
		c.Models = append(c.Models, Choice{Model: m, Effort: "high"})
	}
	return c
}

// Efforts that a question may ask for, from low to high.
var Efforts = []string{"low", "medium", "high", "xhigh", "max"}

const (
	minAnswer      = 4_000 // no question starts with less room than this
	maxModels      = 13    // as many names as the ring holds
	maxModelBudget = 1_000_000
	maxRunBudget   = 5_000_000
	maxHours       = 90 * 24 // well within pastShown, or the last test would be forgotten before the next one
	maxOwn         = 500
	releaseStart   = 21*60 + 20 // minutes of the day, UTC: five minutes for the last answer before the window
	releaseEnd     = 22*60 + 35
)

// Check cleans the plan and says what is wrong with it, in words for the administrator.
func (c *Config) Check() error {
	if c.Weekday < 0 || c.Weekday > 6 || c.Hour < 0 || c.Hour > 23 || c.Minute < 0 || c.Minute > 59 {
		return errors.New("the time is not valid")
	}
	if inRelease(time.Date(2027, 1, 5, c.Hour, c.Minute, 0, 0, time.UTC)) {
		return errors.New("from 21:20 to 22:35 UTC the server takes releases; choose another time")
	}
	if len(c.Models) == 0 || len(c.Models) > maxModels {
		return fmt.Errorf("choose 1 to %d models", maxModels)
	}
	seen := map[string]bool{}
	for i := range c.Models {
		m := &c.Models[i]
		m.Model, m.Entry = strings.TrimSpace(m.Model), strings.TrimSpace(m.Entry)
		if m.Model == "" || len(m.Model) > 100 || len(m.Entry) > 100 || strings.ContainsFunc(m.Model+m.Entry, func(r rune) bool { return r <= ' ' || r > '~' }) {
			return errors.New("a model name is empty or not valid")
		}
		if seen[m.Model] {
			return fmt.Errorf("%s is in the list twice", m.Model)
		}
		seen[m.Model] = true
		if m.Account != 0 {
			return errors.New("the plan names models, not accounts")
		}
		if !slices.Contains(Efforts, m.Effort) {
			return fmt.Errorf("%s has no valid effort", m.Model)
		}
	}
	if c.ModelBudget < minAnswer || c.ModelBudget > maxModelBudget {
		return fmt.Errorf("the budget of a model must be %d to %d tokens", minAnswer, maxModelBudget)
	}
	if c.RunBudget < c.ModelBudget || c.RunBudget > maxRunBudget {
		return fmt.Errorf("the budget of a run must be at least that of a model and at most %d tokens", maxRunBudget)
	}
	if c.Enabled && c.KeyID <= 0 {
		return errors.New("choose the internal key first")
	}
	return nil
}

// SamePlan says that the weekly time did not change, so that Since may stay.
func (c Config) SamePlan(old Config) bool {
	return c.Enabled == old.Enabled && c.Weekday == old.Weekday && c.Hour == old.Hour && c.Minute == old.Minute
}

// Due returns the last planned time at or before now, and the next one after it.
func (c Config) Due(now time.Time) (last, next time.Time) {
	now = now.UTC()
	last = time.Date(now.Year(), now.Month(), now.Day(), c.Hour, c.Minute, 0, 0, time.UTC).AddDate(0, 0, c.Weekday-int(now.Weekday()))
	if last.After(now) {
		last = last.AddDate(0, 0, -7)
	}
	return last, last.AddDate(0, 0, 7)
}

// inRelease is the window in which the server may restart for a release. No request starts in it.
func inRelease(t time.Time) bool {
	t = t.UTC()
	m := t.Hour()*60 + t.Minute()
	return m >= releaseStart && m < releaseEnd
}

// apiFor returns the wire format that customers use for this model.
func apiFor(model string) ask.API {
	if strings.HasPrefix(strings.ToLower(model), "gpt-") {
		return ask.Responses
	}
	return ask.Messages
}
