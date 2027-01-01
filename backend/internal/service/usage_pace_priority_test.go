//go:build unit

package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type paceRepoStub struct {
	mockAccountRepoForGemini
	accounts []*Account
	onReload func(*Account)
	writes   int
}

func (r *paceRepoStub) ListByPlatform(_ context.Context, platform string) ([]Account, error) {
	var list []Account
	for _, a := range r.accounts {
		if a.Platform == platform && a.Status == StatusActive {
			list = append(list, *a)
		}
	}
	return list, nil
}

func (r *paceRepoStub) find(id int64) *Account {
	for _, a := range r.accounts {
		if a.ID == id {
			return a
		}
	}
	return nil
}

func (r *paceRepoStub) GetByID(_ context.Context, id int64) (*Account, error) {
	account := r.find(id)
	if r.onReload != nil {
		r.onReload(account)
		r.onReload = nil
	}
	clone := *account
	return &clone, nil
}

func (r *paceRepoStub) UpdateExtra(_ context.Context, id int64, updates map[string]any) error {
	mergeAccountExtra(r.find(id), updates)
	return nil
}

func (r *paceRepoStub) BulkUpdate(_ context.Context, ids []int64, updates AccountBulkUpdate) (int64, error) {
	r.writes++
	account := r.find(ids[0])
	if updates.Priority != nil {
		account.Priority = *updates.Priority
	}
	// As the database gives it back.
	raw, _ := json.Marshal(updates.Extra)
	var extra map[string]any
	_ = json.Unmarshal(raw, &extra)
	mergeAccountExtra(account, extra)
	return 1, nil
}

func setPace(a *Account, usedPercent float64, left time.Duration) {
	now := time.Now()
	if a.Extra == nil {
		a.Extra = map[string]any{}
	}
	if a.Platform == PlatformOpenAI {
		a.Extra["codex_7d_used_percent"] = usedPercent
		a.Extra["codex_7d_reset_at"] = now.Add(left).UTC().Format(time.RFC3339)
		a.Extra["codex_usage_updated_at"] = now.UTC().Format(time.RFC3339)
		return
	}
	a.Extra["passive_usage_7d_utilization"] = usedPercent / 100
	a.Extra["passive_usage_7d_reset"] = float64(now.Add(left).Unix())
	a.Extra["passive_usage_sampled_at"] = now.UTC().Format(time.RFC3339)
}

func paceAccount(id int64, platform string, priority int, usedPercent float64, left time.Duration) *Account {
	a := &Account{ID: id, Platform: platform, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, Priority: priority, GroupIDs: []int64{1}}
	setPace(a, usedPercent, left)
	return a
}

func newPaceService(upstream *renewalUpstreamStub, accounts ...*Account) (*UsageRenewalRecoveryService, *paceRepoStub) {
	repo := &paceRepoStub{accounts: accounts}
	settings := NewSettingService(newMockSettingRepo(), &config.Config{})
	return NewUsageRenewalRecoveryService(repo, upstream, upstream, nil, settings, nil, nil), repo
}

const paceDay = 24 * time.Hour

func TestAutoPriorityFollowsTheWeeklyPace(t *testing.T) {
	for name, tc := range map[string]struct {
		used float64
		left time.Duration
		want int
	}{
		"much left, reset near":   {46, 9 * time.Hour, 1},
		"little left, reset near": {95, 9 * time.Hour, 1},
		"resets within two days":  {85, 36 * time.Hour, 2},
		"much left, three days":   {2, 60 * time.Hour, 3},
		"behind its pace":         {30, 3 * paceDay, 3},
		"on pace":                 {50, 84 * time.Hour, 3},
		"new week":                {0, 7 * paceDay, 3},
		"ahead of its pace":       {30, 6 * paceDay, 3},
		"clearly ahead":           {40, 6 * paceDay, 4},
		"far ahead":               {80, 5 * paceDay, 5},
		"used up":                 {100, 2 * paceDay, 5},
		"week over, no use since": {90, -time.Hour, 3},
	} {
		for _, platform := range []string{PlatformOpenAI, PlatformAnthropic} {
			t.Run(name+" "+platform, func(t *testing.T) {
				account := paceAccount(1, platform, 1, tc.used, tc.left)
				svc, _ := newPaceService(&renewalUpstreamStub{}, account)
				svc.balance(context.Background())
				require.Equal(t, tc.want, account.Priority)
			})
		}
	}
}

func TestAutoPriorityStaysAtABound(t *testing.T) {
	require.Equal(t, 3, autoPriorityFor(weeklyPace{room: 0.78}, 3))
	require.Equal(t, 4, autoPriorityFor(weeklyPace{room: 0.82}, 4))
	require.Equal(t, 4, autoPriorityFor(weeklyPace{room: 0.72}, 3))
	require.Equal(t, 3, autoPriorityFor(weeklyPace{room: 0.89}, 4))

	require.Equal(t, 4, autoPriorityFor(weeklyPace{room: 9, fiveHour: 80}, 1), "steps back before the 5h limit")
	require.Equal(t, 4, autoPriorityFor(weeklyPace{room: 9, fiveHour: 72}, 4))
	require.Equal(t, 1, autoPriorityFor(weeklyPace{room: 9, fiveHour: 72}, 1))
	require.Equal(t, 1, autoPriorityFor(weeklyPace{room: 9, fiveHour: 60}, 4))
}

// The sooner the reset, the sooner an account is used, however little is left of it.
func TestAutoPriorityUsesTheSoonestResetFirst(t *testing.T) {
	first := paceAccount(1, PlatformAnthropic, 3, 95, 9*time.Hour)
	second := paceAccount(2, PlatformAnthropic, 4, 85, 36*time.Hour)
	third := paceAccount(3, PlatformAnthropic, 1, 2, 60*time.Hour)
	svc, _ := newPaceService(&renewalUpstreamStub{}, first, second, third)
	svc.balance(context.Background())
	require.Equal(t, []int{1, 2, 3}, []int{first.Priority, second.Priority, third.Priority})

	// Near the end of its 5h window even the account that resets first steps back.
	require.Equal(t, 4, autoPriorityFor(weeklyPace{used: 50, left: 9 * time.Hour, room: 9, fiveHour: 85}, 1))
}

func TestAutoPriorityLeavesHandSetNumbers(t *testing.T) {
	account := paceAccount(1, PlatformAnthropic, 1, 80, 5*paceDay)
	svc, _ := newPaceService(&renewalUpstreamStub{}, account)
	svc.balance(context.Background())
	require.Equal(t, 5, account.Priority)

	account.Priority = 1
	svc.balance(context.Background())
	svc.balance(context.Background())
	require.Equal(t, 1, account.Priority, "a person's number stands")

	mark := autoPriorityMarkOf(account)
	require.WithinDuration(t, time.Now().Add(24*time.Hour), *mark.HeldUntil, time.Minute)
	over := time.Now().Add(-time.Minute)
	mark.HeldUntil = &over
	account.Extra[autoPriorityExtraKey] = mark
	svc.balance(context.Background())
	require.Equal(t, 5, account.Priority)

	account.Priority = 10
	delete(account.Extra, autoPriorityExtraKey)
	svc.balance(context.Background())
	require.Equal(t, 10, account.Priority, "above 5 is out of its hands")
}

func TestAutoPriorityHandChangeDuringTheQuestionStands(t *testing.T) {
	account := paceAccount(1, PlatformOpenAI, 3, 50, 84*time.Hour)
	svc, repo := newPaceService(&renewalUpstreamStub{}, account)
	svc.balance(context.Background())
	setPace(account, 95, 5*paceDay)
	repo.onReload = func(a *Account) { a.Priority = 2 }
	svc.balance(context.Background())
	svc.balance(context.Background())
	require.Equal(t, 2, account.Priority)
}

func TestAutoPriorityTouchesOnlyWorkingLogins(t *testing.T) {
	for name, change := range map[string]func(*Account){
		"switched off": func(a *Account) { a.Schedulable = false },
		"error":        func(a *Account) { a.Status = StatusError },
		"api key":      func(a *Account) { a.Type = AccountTypeAPIKey },
		"shadow":       func(a *Account) { parent := int64(9); a.ParentAccountID = &parent },
		"no figures":   func(a *Account) { delete(a.Extra, "codex_7d_used_percent") },
	} {
		t.Run(name, func(t *testing.T) {
			account := paceAccount(1, PlatformOpenAI, 1, 95, 5*paceDay)
			change(account)
			svc, repo := newPaceService(&renewalUpstreamStub{openAI: &OpenAIQuotaUsage{}}, account)
			svc.balance(context.Background())
			require.Equal(t, 1, account.Priority)
			require.Zero(t, repo.writes)
		})
	}
}

func TestAutoPriorityKeepsLoginsAheadOfAPIKeys(t *testing.T) {
	login := paceAccount(1, PlatformAnthropic, 1, 95, 5*paceDay)
	key := &Account{ID: 2, Platform: PlatformAnthropic, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true, Priority: 3, GroupIDs: []int64{1}}
	svc, _ := newPaceService(&renewalUpstreamStub{}, login, key)
	svc.balance(context.Background())
	require.Equal(t, 2, login.Priority)
	require.Equal(t, 3, key.Priority)

	key.GroupIDs = []int64{8}
	svc.balance(context.Background())
	require.Equal(t, 5, login.Priority, "no common group, no limit")

	key.GroupIDs, key.Priority = []int64{1}, 1
	svc.balance(context.Background())
	require.Equal(t, 1, login.Priority)
}

func TestAutoPriorityAsksForOldFigures(t *testing.T) {
	account := paceAccount(1, PlatformOpenAI, 1, 10, 5*paceDay)
	old := time.Now().Add(-2 * time.Hour).UTC().Format(time.RFC3339)
	account.Extra["codex_usage_updated_at"] = old
	upstream := &renewalUpstreamStub{err: errors.New("offline")}
	svc, repo := newPaceService(upstream, account)
	svc.balance(context.Background())
	require.Zero(t, repo.writes, "no answer, no change")

	usage := openAIUsageAt(0, 90)
	usage.RateLimit.SecondaryWindow.ResetAfterSeconds = 5 * 86400
	upstream.err, upstream.openAI = nil, usage
	svc.balance(context.Background())
	require.Equal(t, 5, account.Priority)
	svc.balance(context.Background())
	require.Equal(t, 2, upstream.calls, "fresh figures are not asked for again")
}

// Claude names no week until its first use after a renewal.
func TestAutoPriorityTakesARenewedClaudeLoginBack(t *testing.T) {
	account := paceAccount(1, PlatformAnthropic, 1, 100, 3*paceDay)
	svc, _ := newPaceService(&renewalUpstreamStub{claude: &UsageInfo{FiveHour: &UsageProgress{}}}, account)
	svc.balance(context.Background())
	require.Equal(t, 5, account.Priority)

	sampled := func(age time.Duration) {
		account.Extra["passive_usage_sampled_at"] = time.Now().Add(-age).UTC().Format(time.RFC3339)
	}
	sampled(2 * time.Hour)
	svc.balance(context.Background())
	require.Nil(t, account.Extra["passive_usage_7d_utilization"])
	sampled(0) // the usage reader does this with each answer
	svc.balance(context.Background())
	require.Equal(t, 3, account.Priority)
}

func TestAutoPriorityReadsMoreThanTheWholeAllowance(t *testing.T) {
	account := paceAccount(1, PlatformAnthropic, 1, 102, 2*paceDay)
	svc, _ := newPaceService(&renewalUpstreamStub{}, account)
	svc.balance(context.Background())
	require.Equal(t, 5, account.Priority)
}

func TestAutoPriorityDoesNotAskAboutParkedLogins(t *testing.T) {
	account := paceAccount(1, PlatformOpenAI, 10, 50, 3*paceDay)
	account.Extra["codex_usage_updated_at"] = time.Now().Add(-9 * time.Hour).UTC().Format(time.RFC3339)
	upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 50)}
	svc, _ := newPaceService(upstream, account)
	svc.balance(context.Background())
	require.Zero(t, upstream.calls)
}

func TestAutoPrioritySwitchGivesTheOwnNumbersBack(t *testing.T) {
	a, b := paceAccount(1, PlatformAnthropic, 2, 80, 5*paceDay), paceAccount(2, PlatformAnthropic, 1, 80, 5*paceDay)
	svc, repo := newPaceService(&renewalUpstreamStub{}, a, b)
	settings, err := svc.settings.GetAutoPrioritySettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.Enabled, "on until the owner turns it off")
	svc.balance(context.Background())
	require.Equal(t, []int{5, 5}, []int{a.Priority, b.Priority})

	b.Priority = 4 // by hand, just before the switch
	require.NoError(t, svc.settings.SetAutoPrioritySettings(context.Background(), AutoPrioritySettings{}))
	svc.balance(context.Background())
	require.Equal(t, []int{2, 4}, []int{a.Priority, b.Priority})
	writes := repo.writes
	svc.balance(context.Background())
	require.Equal(t, writes, repo.writes, "nothing left to do")
}

// Four weeks of steady demand on three logins of different size with resets on different
// days. New work goes to the best number and is shared among equals, as the scheduler
// does. How much is left over follows from the demand alone; what the numbers can change
// is how long a login stands empty before its reset.
func TestAutoPriorityEvensOutAWeek(t *testing.T) {
	type login struct{ size, used, start float64 }
	run := func(auto bool) (refused, emptyHours float64, changes int) {
		logins := []*login{{size: 10, start: 0}, {size: 5, start: -2}, {size: 5, start: -5}}
		numbers := []int{3, 3, 3}
		const step = 5.0 / 60 / 24
		demand := 20.0 * 0.85 / 7 // 85 % of what all of them can carry
		for now := 0.0; now < 28; now += step {
			best := 9
			for i, l := range logins {
				if now >= l.start+7 {
					l.start, l.used = l.start+7, 0
				}
				if auto {
					pace := weeklyPace{
						used: 100 * l.used / l.size,
						left: time.Duration((l.start + 7 - now) * float64(paceDay)),
						room: (1 - l.used/l.size) / ((l.start + 7 - now) / 7),
					}
					if number := autoPriorityFor(pace, numbers[i]); number != numbers[i] {
						numbers[i] = number
						changes++
					}
				}
				if l.used < l.size {
					best = min(best, numbers[i])
				} else {
					emptyHours += step * 24
				}
			}
			var open []*login
			for i, l := range logins {
				if l.used < l.size && numbers[i] == best {
					open = append(open, l)
				}
			}
			if len(open) == 0 {
				refused += demand * step
			}
			for _, l := range open {
				l.used += demand * step / float64(len(open))
			}
		}
		return refused, emptyHours, changes
	}
	_, equalEmpty, _ := run(false)
	refused, empty, changes := run(true)
	t.Logf("hours empty in 28 days: %.0f with equal numbers, %.0f with the rule; %d changes", equalEmpty, empty, changes)
	// The account that resets first is drained first, so it may wait empty for its reset.
	// No request is refused for it, and it waits far less than with equal numbers.
	require.Zero(t, refused)
	require.Greater(t, equalEmpty, 24.0)
	require.Less(t, empty, equalEmpty/2)
	require.Less(t, changes, 28*3*2, "no going back and forth")
}
