package service

// Sets the priority of OpenAI and Claude logins by their weekly reset and pace. Runs with
// the renewal check.
//
// An allowance that resets soon is lost if it is not used, so it goes first: 1 within a
// day, 2 within two. The others are ranked by pace, from 3 on, so that their allowance
// lasts to their own reset.
//
// The measure is the room: the share of the week's allowance that is left, over the
// share of the week that is left. 1 is exactly on pace. An account that used too much
// has less and goes back in the queue; one with plenty left and its reset near has
// more and goes further forward.

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"
)

const (
	autoPriorityExtraKey = "auto_priority"
	autoPriorityOnPace   = 3
	autoPriorityLast     = 5
	// A number that a person sets is left alone this long. One above autoPriorityLast
	// is left alone for good.
	autoPriorityHandHold = 24 * time.Hour
	// Older figures are asked for again: the login may also be in use elsewhere.
	autoPriorityFigureAge = time.Hour
	autoPriorityWeek      = 7 * 24 * time.Hour
	// A week that ends within these goes to 1 and 2, however little is left of it.
	autoPrioritySoon = 24 * time.Hour
	autoPriorityNear = 48 * time.Hour

	// Near the end of the 5h window an account steps back before the provider refuses
	// it, and returns only well below that.
	autoPriorityFiveHourHigh  = 80.0
	autoPriorityFiveHourClear = 70.0
	autoPriorityFiveHourStep  = 4

	// How far the room must pass a bound before the number changes.
	autoPriorityMargin = 1.1
)

// autoPriorityBounds are the lowest rooms of the priorities 1 to 4.
var autoPriorityBounds = [autoPriorityLast - 1]float64{2.5, 1.25, 0.8, 0.4}

// autoPriorityMark is kept on the account. Own is the person's number, which comes back
// when the switch is turned off.
type autoPriorityMark struct {
	Own       int        `json:"own"`
	Set       int        `json:"set"`
	HeldUntil *time.Time `json:"held_until,omitempty"`
}

func autoPriorityMarkOf(account *Account) *autoPriorityMark {
	raw, err := json.Marshal(account.Extra[autoPriorityExtraKey])
	if err != nil {
		return nil
	}
	var mark autoPriorityMark
	if json.Unmarshal(raw, &mark) != nil || mark.Set == 0 {
		return nil
	}
	return &mark
}

// AutoPrioritySettings is the owner's switch. On by default.
type AutoPrioritySettings struct {
	Enabled bool `json:"enabled"`
}

func (s *SettingService) GetAutoPrioritySettings(ctx context.Context) (*AutoPrioritySettings, error) {
	settings := &AutoPrioritySettings{Enabled: true}
	if err := s.readSettingOver(ctx, SettingKeyAutoPrioritySettings, settings); err != nil {
		return nil, err
	}
	return settings, nil
}

func (s *SettingService) SetAutoPrioritySettings(ctx context.Context, settings AutoPrioritySettings) error {
	return s.writeSetting(ctx, SettingKeyAutoPrioritySettings, settings)
}

type weeklyPace struct {
	used     float64 // percent of the week's allowance
	resetsAt time.Time
	left     time.Duration // to that reset, 0 when no week runs
	room     float64
	fiveHour float64 // percent, 0 when no 5h window runs
	sampled  time.Time
}

// weeklyPaceOf reads the stored usage figures, and reports false when there are none.
func weeklyPaceOf(account *Account, now time.Time) (weeklyPace, bool) {
	var pace weeklyPace
	switch account.Platform {
	case PlatformOpenAI:
		if !openAICodexSnapshotIdentityTrusted(account) {
			return pace, false
		}
		fiveHour, week := openAICanonicalQuotaWindows(account.Extra, now)
		reset, ok := openAICodexWindowResetAt(account.Extra, "7d")
		if !week.hasUsed || !ok {
			return pace, false
		}
		pace.used, pace.resetsAt = week.usedPercent, reset
		if fiveHour.hasUsed && !fiveHour.reset {
			pace.fiveHour = fiveHour.usedPercent
		}
		pace.sampled, _ = parseTime(account.getExtraString("codex_usage_updated_at"))
	case PlatformAnthropic:
		// Both are stored as shares, and a share over 1 is an allowance that is used up.
		if account.SessionWindowEnd != nil && now.Before(*account.SessionWindowEnd) {
			pace.fiveHour = parseExtraFloat64(account.Extra["session_window_utilization"]) * 100
		}
		pace.sampled, _ = parseTime(account.getExtraString("passive_usage_sampled_at"))
		reset := parseSchedulingResetAt(account.Extra["passive_usage_7d_reset"])
		if account.Extra["passive_usage_7d_utilization"] == nil || reset == nil {
			// Claude names no week until its first use. Fresh figures without one mean that
			// the whole allowance is there.
			pace.room = 1
			return pace, now.Sub(pace.sampled) <= autoPriorityFigureAge
		}
		pace.used, pace.resetsAt = parseExtraFloat64(account.Extra["passive_usage_7d_utilization"])*100, *reset
	default:
		return pace, false
	}
	left := pace.resetsAt.Sub(now)
	if left <= 0 {
		// The week is over and the next one begins with its first use.
		pace.used, pace.room = 0, 1
		return pace, true
	}
	pace.left = left
	pace.room = (1 - clamp01(pace.used/100)) / clamp01(left.Seconds()/autoPriorityWeek.Seconds())
	return pace, true
}

// autoPriorityFor is the number for a pace. current keeps it from going back and forth
// at a bound; 0 when there is none.
func autoPriorityFor(pace weeklyPace, current int) int {
	target := autoPriorityLast
	for i, bound := range autoPriorityBounds {
		// Moving to a better number takes a little more room, to a worse one a little less.
		if current > i+1 {
			bound *= autoPriorityMargin
		} else if current > 0 {
			bound /= autoPriorityMargin
		}
		if pace.room >= bound {
			target = i + 1
			break
		}
	}
	if pace.left > 0 && pace.used < 100 {
		switch {
		case pace.left <= autoPrioritySoon:
			target = 1
		case pace.left <= autoPriorityNear:
			target = 2
		default:
			// 1 and 2 are kept for the weeks that are about to end.
			target = max(target, autoPriorityOnPace)
		}
	}
	if pace.fiveHour >= autoPriorityFiveHourHigh || current >= autoPriorityFiveHourStep && pace.fiveHour >= autoPriorityFiveHourClear {
		target = max(target, autoPriorityFiveHourStep)
	}
	return target
}

// balance gives every managed account the number of its pace.
func (s *UsageRenewalRecoveryService) balance(ctx context.Context) {
	settings, err := s.settings.GetAutoPrioritySettings(ctx)
	if err != nil {
		slog.Warn("auto_priority_settings_read_failed", "error", err)
		return
	}
	for _, platform := range []string{PlatformOpenAI, PlatformAnthropic} {
		accounts, err := s.accounts.ListByPlatform(ctx, platform)
		if err != nil {
			slog.Warn("auto_priority_list_failed", "platform", platform, "error", err)
			continue
		}
		for i := range accounts {
			if ctx.Err() != nil {
				return
			}
			account := &accounts[i]
			if !autoPriorityManages(account) {
				continue
			}
			if settings.Enabled {
				s.setPriorityByPace(ctx, account, autoPriorityLimit(account, accounts))
			} else if mark := autoPriorityMarkOf(account); mark != nil {
				own := account.Priority
				if own == mark.Set {
					own = mark.Own
				}
				s.writePriority(ctx, account, own, nil, weeklyPace{}, "switched_off")
			}
		}
	}
}

func autoPriorityManages(account *Account) bool {
	return account.IsOAuth() && !account.IsShadow() && !account.IsSyntheticUITest()
}

// autoPriorityParked reports a number that a person set and that still stands.
func autoPriorityParked(account *Account, now time.Time) bool {
	mark := autoPriorityMarkOf(account)
	if mark != nil && mark.Set != account.Priority {
		return false // changed by hand just now, and not noted yet
	}
	return account.Priority < 1 || account.Priority > autoPriorityLast ||
		mark != nil && mark.HeldUntil != nil && now.Before(*mark.HeldUntil)
}

// autoPriorityLimit keeps the logins ahead of API keys in the same group: those cost
// money for each request, and a login that is ahead of its pace must not push work to
// them.
func autoPriorityLimit(account *Account, all []Account) int {
	limit := autoPriorityLast
	for i := range all {
		other := &all[i]
		if other.IsOAuth() || other.IsShadow() || !other.Schedulable {
			continue
		}
		for _, group := range other.GroupIDs {
			if account.matchesSchedulingGroup(&group) {
				limit = min(limit, max(1, other.Priority-1))
				break
			}
		}
	}
	return limit
}

func (s *UsageRenewalRecoveryService) setPriorityByPace(ctx context.Context, account *Account, limit int) {
	if !account.IsActive() || !account.Schedulable {
		return
	}
	now := time.Now()
	if autoPriorityParked(account, now) {
		return
	}
	pace, known := weeklyPaceOf(account, now)
	if account.Type == AccountTypeOAuth && (!known || now.Sub(pace.sampled) > autoPriorityFigureAge) {
		askCtx, cancel := context.WithTimeout(ctx, usageRenewalQueryTimeout)
		err := s.refreshUsage(askCtx, account)
		cancel()
		if err != nil {
			slog.Warn("auto_priority_usage_failed", "account_id", account.ID, "error", err)
			return
		}
	}

	// Read again right before writing: a person may have changed the number meanwhile.
	current, err := s.accounts.GetByID(ctx, account.ID)
	if err != nil || current == nil || !current.IsActive() || !current.Schedulable {
		return
	}
	mark := autoPriorityMarkOf(current)
	if mark == nil {
		mark = &autoPriorityMark{Own: current.Priority}
	} else if current.Priority != mark.Set {
		held := now.Add(autoPriorityHandHold).UTC()
		s.writePriority(ctx, current, current.Priority, &autoPriorityMark{Own: current.Priority, Set: current.Priority, HeldUntil: &held}, pace, "")
		return
	}
	if autoPriorityParked(current, now) {
		return
	}
	if pace, known = weeklyPaceOf(current, now); !known {
		return
	}
	target := min(autoPriorityFor(pace, mark.Set), limit)
	if target == mark.Set {
		return
	}
	s.writePriority(ctx, current, target, &autoPriorityMark{Own: mark.Own, Set: target}, pace, "weekly_pace")
}

// writePriority stores the number and its mark together. It writes to the audit log
// only when the number changes.
func (s *UsageRenewalRecoveryService) writePriority(ctx context.Context, account *Account, priority int, mark *autoPriorityMark, pace weeklyPace, cause string) {
	updates := AccountBulkUpdate{Extra: map[string]any{autoPriorityExtraKey: mark}}
	if priority != account.Priority {
		updates.Priority = &priority
	}
	if _, err := s.accounts.BulkUpdate(ctx, []int64{account.ID}, updates); err != nil {
		slog.Warn("auto_priority_write_failed", "account_id", account.ID, "error", err)
		return
	}
	if updates.Priority == nil {
		return
	}
	detail := map[string]any{"account_id": account.ID, "cause": cause, "from": account.Priority, "to": priority}
	if !pace.resetsAt.IsZero() {
		detail["week_used_percent"] = math.Round(pace.used)
		detail["week_resets_at"] = pace.resetsAt.UTC().Format(time.RFC3339)
		detail["five_hour_used_percent"] = math.Round(pace.fiveHour)
		detail["room"] = math.Round(pace.room*100) / 100
	}
	slog.Info("auto_priority_changed", "account_id", account.ID, "cause", cause, "from", account.Priority, "to", priority, "room", pace.room)
	if s.audit != nil {
		s.audit.Record(&AuditLog{
			ActorEmail: "system",
			ActorRole:  "system",
			AuthMethod: "system",
			Action:     "system.accounts.priority.auto",
			Method:     "SYSTEM",
			Path:       fmt.Sprintf("/system/accounts/%d/priority", account.ID),
			StatusCode: http.StatusOK,
			Extra:      detail,
		})
	}
}
