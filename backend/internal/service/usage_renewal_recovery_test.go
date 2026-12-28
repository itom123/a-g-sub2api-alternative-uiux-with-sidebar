//go:build unit

package service

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type renewalRepoStub struct {
	mockAccountRepoForGemini
	account *Account
	// beforeReload changes the account between the question and the lift.
	beforeReload func(*Account)
	cleared      int
	clearedError int
	clearErr     error
}

func (r *renewalRepoStub) ListByPlatform(_ context.Context, platform string) ([]Account, error) {
	if r.account.Platform != platform || r.account.Status != StatusActive {
		return nil, nil
	}
	return []Account{*r.account}, nil
}

func (r *renewalRepoStub) GetByID(context.Context, int64) (*Account, error) {
	if r.beforeReload != nil {
		r.beforeReload(r.account)
		r.beforeReload = nil
	}
	clone := *r.account
	return &clone, nil
}

func (r *renewalRepoStub) UpdateExtra(_ context.Context, _ int64, updates map[string]any) error {
	mergeAccountExtra(r.account, updates)
	return nil
}

func (r *renewalRepoStub) ClearRateLimit(context.Context, int64) error {
	if r.clearErr != nil {
		return r.clearErr
	}
	r.cleared++
	r.account.RateLimitedAt, r.account.RateLimitResetAt, r.account.OverloadUntil = nil, nil, nil
	return nil
}

func (r *renewalRepoStub) ClearTempUnschedulable(context.Context, int64) error {
	r.account.TempUnschedulableUntil, r.account.TempUnschedulableReason = nil, ""
	return nil
}

func (r *renewalRepoStub) ClearModelRateLimits(context.Context, int64) error {
	delete(r.account.Extra, modelRateLimitsKey)
	return nil
}

func (r *renewalRepoStub) ClearModelRateLimit(_ context.Context, _ int64, scope string) error {
	clearAccountModelRateLimitSnapshot(r.account, scope)
	return nil
}

func (r *renewalRepoStub) ClearAntigravityQuotaScopes(context.Context, int64) error { return nil }

func (r *renewalRepoStub) ClearError(context.Context, int64) error {
	r.clearedError++
	r.account.Status = StatusActive
	return nil
}

type renewalUpstreamStub struct {
	openAI *OpenAIQuotaUsage
	claude *UsageInfo
	err    error
	calls  int
}

func (u *renewalUpstreamStub) QueryUsage(context.Context, int64) (*OpenAIQuotaUsage, error) {
	u.calls++
	return u.openAI, u.err
}

func (u *renewalUpstreamStub) GetUsage(context.Context, int64, ...bool) (*UsageInfo, error) {
	u.calls++
	return u.claude, u.err
}

type testUsageRenewalTimer struct {
	ch chan time.Time
}

func (t testUsageRenewalTimer) C() <-chan time.Time { return t.ch }
func (testUsageRenewalTimer) Stop()                 {}

func TestUsageRenewalStartRunsEachPassAfterCompletion(t *testing.T) {
	service, _, _ := newRenewalService(limitedAccount(PlatformOpenAI), &renewalUpstreamStub{})
	var passes atomic.Int32
	ticker := testUsageRenewalTimer{ch: make(chan time.Time, 3)}
	service.timerFactory = func(time.Duration) usageRenewalTimer { return ticker }
	service.tickFn = func(context.Context) { passes.Add(1) }

	service.Start()
	require.Eventually(t, func() bool { return passes.Load() == 1 }, time.Second, time.Millisecond)
	ticker.ch <- time.Time{}
	require.Eventually(t, func() bool { return passes.Load() == 2 }, time.Second, time.Millisecond)
	ticker.ch <- time.Time{}
	require.Eventually(t, func() bool { return passes.Load() == 3 }, time.Second, time.Millisecond)
	service.Stop()
	ticker.ch <- time.Time{}
	time.Sleep(10 * time.Millisecond)
	require.Equal(t, int32(3), passes.Load())
}

func openAIUsageAt(fiveHour, sevenDay float64) *OpenAIQuotaUsage {
	reached := fiveHour >= 100 || sevenDay >= 100
	return &OpenAIQuotaUsage{RateLimit: &OpenAIRateLimit{
		Allowed: !reached, LimitReached: reached,
		PrimaryWindow:   &OpenAIRateLimitWindow{UsedPercent: fiveHour, LimitWindowSeconds: 18000, ResetAfterSeconds: 18000},
		SecondaryWindow: &OpenAIRateLimitWindow{UsedPercent: sevenDay, LimitWindowSeconds: 604800, ResetAfterSeconds: 604800},
	}}
}

func claudeUsageAt(fiveHour, sevenDay float64) *UsageInfo {
	return &UsageInfo{FiveHour: &UsageProgress{Utilization: fiveHour}, SevenDay: &UsageProgress{Utilization: sevenDay}}
}

// limitedAccount stopped an hour ago for three more days.
func limitedAccount(platform string) *Account {
	since, until := time.Now().Add(-time.Hour), time.Now().Add(72*time.Hour)
	return &Account{
		ID: 14, Platform: platform, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true,
		RateLimitedAt: &since, RateLimitResetAt: &until, Extra: map[string]any{},
	}
}

func newRenewalService(account *Account, upstream *renewalUpstreamStub) (*UsageRenewalRecoveryService, *renewalRepoStub, *mockSettingRepo) {
	repo := &renewalRepoStub{account: account}
	settingRepo := newMockSettingRepo()
	settings := NewSettingService(settingRepo, &config.Config{})
	recoverer := NewRateLimitService(repo, nil, &config.Config{}, nil, nil)
	return NewUsageRenewalRecoveryService(repo, upstream, upstream, recoverer, settings, nil, nil), repo, settingRepo
}

func TestUsageRenewalRestoresAccountRenewedByProvider(t *testing.T) {
	for name, tc := range map[string]struct {
		platform string
		upstream *renewalUpstreamStub
	}{
		"openai":                             {PlatformOpenAI, &renewalUpstreamStub{openAI: openAIUsageAt(0, 2)}},
		"claude":                             {PlatformAnthropic, &renewalUpstreamStub{claude: claudeUsageAt(0, 1)}},
		"claude without a weekly window yet": {PlatformAnthropic, &renewalUpstreamStub{claude: &UsageInfo{FiveHour: &UsageProgress{}}}},
	} {
		t.Run(name, func(t *testing.T) {
			svc, repo, _ := newRenewalService(limitedAccount(tc.platform), tc.upstream)
			svc.scan(context.Background())
			require.Equal(t, 1, repo.cleared)
			require.True(t, repo.account.IsSchedulable())
		})
	}
}

func TestUsageRenewalKeepsStopWhileUsageIsSpent(t *testing.T) {
	for name, tc := range map[string]struct {
		platform string
		upstream *renewalUpstreamStub
	}{
		"openai weekly spent":     {PlatformOpenAI, &renewalUpstreamStub{openAI: openAIUsageAt(0, 100)}},
		"openai at the edge":      {PlatformOpenAI, &renewalUpstreamStub{openAI: openAIUsageAt(0, 96)}},
		"openai without figures":  {PlatformOpenAI, &renewalUpstreamStub{openAI: &OpenAIQuotaUsage{}}},
		"openai unreachable":      {PlatformOpenAI, &renewalUpstreamStub{err: errors.New("offline")}},
		"claude weekly spent":     {PlatformAnthropic, &renewalUpstreamStub{claude: claudeUsageAt(0, 100)}},
		"claude five hours spent": {PlatformAnthropic, &renewalUpstreamStub{claude: claudeUsageAt(100, 30)}},
		"claude unreachable":      {PlatformAnthropic, &renewalUpstreamStub{err: errors.New("offline")}},
	} {
		t.Run(name, func(t *testing.T) {
			svc, repo, _ := newRenewalService(limitedAccount(tc.platform), tc.upstream)
			svc.scan(context.Background())
			require.Equal(t, 1, tc.upstream.calls)
			require.Zero(t, repo.cleared)
			require.False(t, repo.account.IsSchedulable())
		})
	}
}

// The owner's rule: only a stop by usage is lifted, never one by hand.
func TestUsageRenewalNeverTouchesOtherStops(t *testing.T) {
	soon := time.Now().Add(10 * time.Minute)
	past := time.Now().Add(-time.Minute)
	for name, change := range map[string]func(*Account){
		"switched off by hand":     func(a *Account) { a.Schedulable = false },
		"disabled by hand":         func(a *Account) { a.Status = StatusDisabled },
		"error":                    func(a *Account) { a.Status, a.Schedulable = StatusError, false },
		"error, still schedulable": func(a *Account) { a.Status = StatusError },
		"expired":                  func(a *Account) { a.AutoPauseOnExpired, a.ExpiresAt = true, &past },
		"overloaded":               func(a *Account) { a.OverloadUntil = &soon },
		"paused for another reason": func(a *Account) {
			a.TempUnschedulableUntil, a.TempUnschedulableReason = &soon, "OAuth 401: expired"
		},
	} {
		t.Run(name, func(t *testing.T) {
			account := limitedAccount(PlatformOpenAI)
			change(account)
			upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)}
			svc, repo, _ := newRenewalService(account, upstream)
			svc.scan(context.Background())
			require.False(t, svc.RecoverAfterCoupon(context.Background(), account.ID))
			require.Zero(t, upstream.calls)
			require.Zero(t, repo.cleared)
			require.Zero(t, repo.clearedError)
			require.False(t, repo.account.IsSchedulable())
		})
	}
}

func TestUsageRenewalRespectsChangesDuringTheQuestion(t *testing.T) {
	for name, change := range map[string]func(*Account){
		"switched off": func(a *Account) { a.Schedulable = false },
		"new limit": func(a *Account) {
			since, until := time.Now(), time.Now().Add(100*time.Hour)
			a.RateLimitedAt, a.RateLimitResetAt = &since, &until
		},
	} {
		t.Run(name, func(t *testing.T) {
			svc, repo, _ := newRenewalService(limitedAccount(PlatformOpenAI), &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)})
			repo.beforeReload = change
			svc.scan(context.Background())
			require.Zero(t, repo.cleared)
		})
	}
}

func TestUsageRenewalLiftsOneStopOnlyOnce(t *testing.T) {
	upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)}
	svc, repo, _ := newRenewalService(limitedAccount(PlatformOpenAI), upstream)
	until := *repo.account.RateLimitResetAt
	svc.scan(context.Background())
	require.Equal(t, 1, repo.cleared)

	stopAgain := func(end time.Time) {
		since := time.Now().Add(-time.Hour)
		repo.account.RateLimitedAt, repo.account.RateLimitResetAt = &since, &end
	}
	// The provider refused again with the same end: the figures did not explain the stop.
	stopAgain(until.Add(20 * time.Second))
	svc.scan(context.Background())
	require.Equal(t, 1, repo.cleared)
	require.Equal(t, 1, upstream.calls)

	// A new window is a new stop.
	stopAgain(until.Add(48 * time.Hour))
	svc.scan(context.Background())
	require.Equal(t, 2, repo.cleared)
}

func TestUsageRenewalLeavesYoungAndEndingStops(t *testing.T) {
	for name, times := range map[string][2]time.Duration{
		"young":  {-time.Minute, 72 * time.Hour},
		"ending": {-time.Hour, 2 * time.Minute},
	} {
		t.Run(name, func(t *testing.T) {
			account := limitedAccount(PlatformOpenAI)
			since, until := time.Now().Add(times[0]), time.Now().Add(times[1])
			account.RateLimitedAt, account.RateLimitResetAt = &since, &until
			upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)}
			svc, repo, _ := newRenewalService(account, upstream)
			svc.scan(context.Background())
			require.Zero(t, upstream.calls)
			require.Zero(t, repo.cleared)
		})
	}
}

func TestUsageRenewalThresholdPause(t *testing.T) {
	account := limitedAccount(PlatformOpenAI)
	now := time.Now()
	account.RateLimitedAt, account.RateLimitResetAt = nil, nil
	account.Credentials = map[string]any{accountSchedulingThresholdCredentialKey: 80}
	until := now.Add(72 * time.Hour)
	account.TempUnschedulableUntil = &until
	account.TempUnschedulableReason = BuildDetailedAccountSchedulingThresholdReason(AccountSchedulingThresholdReasonInput{
		Platform: PlatformOpenAI, Window: "7d", ThresholdPercent: 80, UsedPercent: 85, Until: until, Now: now.Add(-time.Hour),
	})
	upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 85)}
	svc, repo, _ := newRenewalService(account, upstream)
	svc.scan(context.Background())
	require.False(t, repo.account.IsSchedulable(), "still over the owner's own threshold")

	upstream.openAI = openAIUsageAt(0, 3)
	svc.scan(context.Background())
	require.True(t, repo.account.IsSchedulable())
}

// A stored Fable figure is not an answer from Claude, so the pause Claude caused is
// left to the usage reader, which lifts it on a fresh figure.
func TestUsageRenewalFableWindowNeedsAFreshFigure(t *testing.T) {
	account := limitedAccount(PlatformAnthropic)
	account.RateLimitedAt, account.RateLimitResetAt = nil, nil
	now := time.Now()
	setAccountModelRateLimitSnapshot(account, anthropicFableRateLimitKey, now.Add(72*time.Hour), anthropicFableWindowReason, now.Add(-time.Hour))
	upstream := &renewalUpstreamStub{claude: claudeUsageAt(0, 10)}
	upstream.claude.SevenDayFable = &UsageProgress{Utilization: 4}
	svc, repo, _ := newRenewalService(account, upstream)
	svc.scan(context.Background())
	require.Equal(t, 1, upstream.calls, "asking is what lets the reader lift it")
	require.True(t, repo.account.isRateLimitActiveForKey(anthropicFableRateLimitKey))
}

func TestUsageRenewalFableThresholdPause(t *testing.T) {
	account := limitedAccount(PlatformAnthropic)
	account.RateLimitedAt, account.RateLimitResetAt = nil, nil
	account.Credentials = map[string]any{accountSchedulingThresholdCredentialKey: 80}
	now, until := time.Now(), time.Now().Add(72*time.Hour)
	setAccountModelRateLimitSnapshot(account, anthropicFableRateLimitKey, until, BuildDetailedAccountSchedulingThresholdReason(AccountSchedulingThresholdReasonInput{
		Platform: PlatformAnthropic, Window: "7d_oi", Scope: anthropicFableRateLimitKey, ThresholdPercent: 80, UsedPercent: 85, Until: until, Now: now.Add(-time.Hour),
	}), now.Add(-time.Hour))
	setAccountModelRateLimitSnapshot(account, "claude-opus", until, "custom rule", now.Add(-time.Hour))
	upstream := &renewalUpstreamStub{claude: claudeUsageAt(0, 10)}
	svc, repo, _ := newRenewalService(account, upstream)

	report := func(used float64) {
		upstream.claude.SevenDayFable = &UsageProgress{Utilization: used}
		repo.account.Extra["passive_usage_7d_oi_utilization"] = used / 100
		repo.account.Extra["passive_usage_7d_oi_reset"] = until.Unix()
		svc.scan(context.Background())
	}
	report(85)
	require.True(t, repo.account.isRateLimitActiveForKey(anthropicFableRateLimitKey), "still over the owner's own threshold")
	report(4)
	require.False(t, repo.account.isRateLimitActiveForKey(anthropicFableRateLimitKey))
	require.True(t, repo.account.isRateLimitActiveForKey("claude-opus"))
}

func TestUsageRenewalKeepsPausesWithAnotherCause(t *testing.T) {
	pause := func() *Account {
		account, now := limitedAccount(PlatformAnthropic), time.Now()
		setAccountModelRateLimitSnapshot(account, "claude-opus", now.Add(24*time.Hour), "custom rule", now)
		setAccountModelRateLimitSnapshot(account, anthropicFableRateLimitKey, now.Add(24*time.Hour), anthropicFableWindowReason, now)
		return account
	}
	svc, repo, _ := newRenewalService(pause(), &renewalUpstreamStub{claude: claudeUsageAt(0, 1)})
	svc.scan(context.Background())
	require.True(t, repo.account.IsSchedulable())
	require.True(t, repo.account.isRateLimitActiveForKey("claude-opus"))
	require.True(t, repo.account.isRateLimitActiveForKey(anthropicFableRateLimitKey), "nobody said Fable was renewed")

	svc, repo, _ = newRenewalService(pause(), &renewalUpstreamStub{})
	require.True(t, svc.RecoverAfterCoupon(context.Background(), 14))
	require.True(t, repo.account.IsSchedulable())
	require.True(t, repo.account.isRateLimitActiveForKey("claude-opus"))
	require.False(t, repo.account.isRateLimitActiveForKey(anthropicFableRateLimitKey))

	creditsOnly := limitedAccount(PlatformAnthropic)
	creditsOnly.RateLimitedAt, creditsOnly.RateLimitResetAt = nil, nil
	setAccountModelRateLimitSnapshot(creditsOnly, anthropicFableRateLimitKey, time.Now().Add(24*time.Hour), anthropicFableCreditsRequiredReason, time.Now())
	svc, repo, _ = newRenewalService(creditsOnly, &renewalUpstreamStub{})
	require.False(t, svc.RecoverAfterCoupon(context.Background(), 14))
	require.True(t, repo.account.isRateLimitActiveForKey(anthropicFableRateLimitKey))
}

func TestUsageRenewalTriesAgainAfterAFailedLift(t *testing.T) {
	svc, repo, _ := newRenewalService(limitedAccount(PlatformOpenAI), &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)})
	repo.clearErr = errors.New("database away")
	svc.scan(context.Background())
	require.False(t, repo.account.IsSchedulable())
	repo.clearErr = nil
	svc.scan(context.Background())
	require.True(t, repo.account.IsSchedulable())
}

func TestUsageRenewalLeavesPlainCooldowns(t *testing.T) {
	account := limitedAccount(PlatformOpenAI)
	since := time.Now().Add(-10 * time.Minute)
	until := since.Add(30*time.Minute - 200*time.Millisecond)
	account.RateLimitedAt, account.RateLimitResetAt = &since, &until
	upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)}
	svc, repo, settingRepo := newRenewalService(account, upstream)
	settingRepo.data[SettingKeyRateLimit429CooldownSettings] = `{"enabled":true,"cooldown_seconds":1800}`
	svc.scan(context.Background())
	require.Zero(t, upstream.calls)
	require.Zero(t, repo.cleared)
}

// Claude leaves out a weekly window that is not in use yet. The old stored figure must
// not keep the account under the owner's threshold.
func TestUsageRenewalForgetsTheOldWeeklyFigure(t *testing.T) {
	account := limitedAccount(PlatformAnthropic)
	account.Credentials = map[string]any{accountSchedulingThresholdCredentialKey: 80}
	account.Extra["passive_usage_7d_utilization"] = 1.0
	account.Extra["passive_usage_7d_reset"] = account.RateLimitResetAt.Unix()
	svc, repo, _ := newRenewalService(account, &renewalUpstreamStub{claude: &UsageInfo{FiveHour: &UsageProgress{}}})
	svc.scan(context.Background())
	require.True(t, repo.account.IsSchedulable())
	require.Nil(t, repo.account.Extra["passive_usage_7d_utilization"])
}

func TestUsageRenewalAfterCoupon(t *testing.T) {
	upstream := &renewalUpstreamStub{}
	svc, repo, _ := newRenewalService(limitedAccount(PlatformAnthropic), upstream)
	require.True(t, svc.RecoverAfterCoupon(context.Background(), 14))
	require.True(t, repo.account.IsSchedulable())
	require.Zero(t, upstream.calls, "the coupon itself is the proof")
	require.False(t, svc.RecoverAfterCoupon(context.Background(), 14), "nothing left to lift")
}

func TestUsageRenewalSwitch(t *testing.T) {
	upstream := &renewalUpstreamStub{openAI: openAIUsageAt(0, 0)}
	svc, repo, settingRepo := newRenewalService(limitedAccount(PlatformOpenAI), upstream)
	settings, err := svc.settings.GetUsageRenewalRecoverySettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.Enabled, "on until the owner turns it off")

	require.NoError(t, svc.settings.SetUsageRenewalRecoverySettings(context.Background(), UsageRenewalRecoverySettings{}))
	svc.scan(context.Background())
	require.False(t, svc.RecoverAfterCoupon(context.Background(), 14))
	require.Zero(t, upstream.calls)
	require.Zero(t, repo.cleared)

	settingRepo.data[SettingKeyUsageRenewalRecoverySettings] = "{"
	require.False(t, svc.enabled(context.Background()), "an unreadable switch does not count as on")
}
