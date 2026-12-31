package service

// Puts an account back to work by itself once its usage has been renewed: with a
// Claude reset coupon, or by the provider before the time AG_> wrote down.
//
// What it lifts is a stop written by a usage limit. An account that a person
// switched off (schedulable=false, status disabled), or that stands in error
// (login, ban, billing), is never touched. Pauses with another cause, such as a
// custom rule on one model, stay too.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/google/uuid"
)

// usageReadLiftsAnthropicRateLimit is the official behaviour since v0.2.33: each fresh
// usage answer of a Claude login clears its rate limit when the 5-hour and the 7-day
// figure are under 100 %. It has no switch, no margin, no "one try" rule and no audit
// line, and it ends a plain cooldown. The restorer of this file does that job by the
// owner's rules, so the official step stays off.
const usageReadLiftsAnthropicRateLimit = false

const (
	usageRenewalScanInterval = 5 * time.Minute
	usageRenewalQueryTimeout = 45 * time.Second
	usageRenewalLockKey      = "jobs:usage-renewal-recovery"

	// The usage answer may come from a cache of up to apiCacheTTL. A younger stop
	// could be judged by figures from before it, so it waits.
	usageRenewalMinStopAge = 5 * time.Minute
	// A stop that ends this soon is left to its own timer.
	usageRenewalMinRemaining = 5 * time.Minute

	// Below this every window counts as renewed (percent). The room up to 100 keeps
	// an account at the edge from going back and forth.
	usageRenewalClearPercent = 95.0

	// The end of the last stop lifted here. The same end again means that the usage
	// figures did not explain the stop, so it is left to its timer: at most one try
	// per window.
	usageRenewalLiftedExtraKey   = "usage_renewal_lifted_until"
	usageRenewalSameEndTolerance = 10 * time.Minute

	// Room between the two clock readings that make up a 429 cooldown.
	usageRenewalCooldownTolerance = 5 * time.Second
)

// UsageRenewalRecoverySettings is the owner's switch. On by default.
type UsageRenewalRecoverySettings struct {
	Enabled bool `json:"enabled"`
}

func (s *SettingService) GetUsageRenewalRecoverySettings(ctx context.Context) (*UsageRenewalRecoverySettings, error) {
	settings := &UsageRenewalRecoverySettings{Enabled: true}
	if err := s.readSettingOver(ctx, SettingKeyUsageRenewalRecoverySettings, settings); err != nil {
		return nil, err
	}
	return settings, nil
}

func (s *SettingService) SetUsageRenewalRecoverySettings(ctx context.Context, settings UsageRenewalRecoverySettings) error {
	return s.writeSetting(ctx, SettingKeyUsageRenewalRecoverySettings, settings)
}

// readSettingOver reads a stored setting over the defaults in target. A setting that was
// never stored leaves them as they are.
func (s *SettingService) readSettingOver(ctx context.Context, key string, target any) error {
	value, err := s.settingRepo.GetValue(ctx, key)
	if errors.Is(err, ErrSettingNotFound) || (err == nil && value == "") {
		return nil
	}
	if err != nil {
		return fmt.Errorf("get %s: %w", key, err)
	}
	if err := json.Unmarshal([]byte(value), target); err != nil {
		return fmt.Errorf("parse %s: %w", key, err)
	}
	return nil
}

func (s *SettingService) writeSetting(ctx context.Context, key string, settings any) error {
	data, err := json.Marshal(settings)
	if err != nil {
		return fmt.Errorf("marshal %s: %w", key, err)
	}
	return s.settingRepo.Set(ctx, key, string(data))
}

// usageStop is a stop that a usage limit wrote on an account.
type usageStop struct {
	since time.Time // zero when unknown
	until time.Time
	// fableOnly: the account works, only its Fable window is used up.
	fableOnly bool
}

// usageStopOf reports the usage stop of an account, and false when there is none or
// when anything else holds the account back as well.
func usageStopOf(account *Account, now time.Time) (usageStop, bool) {
	if account == nil || !account.IsActive() || !account.Schedulable || account.IsSyntheticUITest() {
		return usageStop{}, false
	}
	if account.AutoPauseOnExpired && account.ExpiresAt != nil && !now.Before(*account.ExpiresAt) {
		return usageStop{}, false
	}
	if account.OverloadUntil != nil && now.Before(*account.OverloadUntil) {
		return usageStop{}, false
	}

	var stop usageStop
	extend := func(since *time.Time, until time.Time) {
		if since != nil && since.After(stop.since) {
			stop.since = *since
		}
		if until.After(stop.until) {
			stop.until = until
		}
	}
	if until := account.TempUnschedulableUntil; until != nil && now.Before(*until) {
		reason, ok := parseTempUnschedReasonPayload(account.TempUnschedulableReason)
		if !ok || reason.Source != AccountSchedulingThresholdReasonSource {
			return usageStop{}, false
		}
		since := time.Unix(reason.TriggeredAtUnix, 0)
		extend(&since, *until)
	}
	if until := account.RateLimitResetAt; until != nil && now.Before(*until) {
		extend(account.RateLimitedAt, *until)
	}
	if !stop.until.IsZero() {
		return stop, true
	}

	if until := fableUsageStopEnd(account, now); until != nil {
		return usageStop{until: *until, fableOnly: true}, true
	}
	return usageStop{}, false
}

// fableUsageStopEnd is the end of a Fable pause written by a usage limit: by Claude
// itself or by the owner's threshold. Missing credits are another matter.
func fableUsageStopEnd(account *Account, now time.Time) *time.Time {
	if account.Platform != PlatformAnthropic {
		return nil
	}
	reason := account.modelRateLimitReason(anthropicFableRateLimitKey)
	if reason != anthropicFableWindowReason && !IsAccountSchedulingThresholdReason(reason) {
		return nil
	}
	until := account.modelRateLimitResetAt(anthropicFableRateLimitKey)
	if until == nil || !now.Before(*until) {
		return nil
	}
	return until
}

// usageRenewalLiftedBefore reports whether this very stop was lifted once already.
func usageRenewalLiftedBefore(account *Account, stop usageStop) bool {
	lifted, err := time.Parse(time.RFC3339, account.getExtraString(usageRenewalLiftedExtraKey))
	return err == nil && !stop.fableOnly && stop.until.Sub(lifted).Abs() < usageRenewalSameEndTolerance
}

type usageRenewalOpenAIQuota interface {
	QueryUsage(ctx context.Context, accountID int64) (*OpenAIQuotaUsage, error)
}

type usageRenewalClaudeUsage interface {
	GetUsage(ctx context.Context, accountID int64, force ...bool) (*UsageInfo, error)
}

type usageRenewalRecoverer interface {
	RecoverUsageStop(ctx context.Context, account *Account, fable bool) error
}

// UsageRenewalRecoveryService also sets the priorities by pace (usage_pace_priority.go):
// both read the same usage figures.
type usageRenewalTimer interface {
	C() <-chan time.Time
	Stop()
}

type realUsageRenewalTimer struct {
	*time.Timer
}

func (t realUsageRenewalTimer) C() <-chan time.Time { return t.Timer.C }

func (t realUsageRenewalTimer) Stop() { t.Timer.Stop() }

var newUsageRenewalTimer = func(interval time.Duration) usageRenewalTimer {
	return realUsageRenewalTimer{Timer: time.NewTimer(interval)}
}

type UsageRenewalRecoveryService struct {
	accounts    AccountRepository
	openAIQuota usageRenewalOpenAIQuota
	claudeUsage usageRenewalClaudeUsage
	recoverer   usageRenewalRecoverer
	settings    *SettingService
	audit       *AuditLogService
	leaderLock  LeaderLockCache

	owner  string
	ctx    context.Context
	cancel context.CancelFunc
	start  sync.Once
	stop   sync.Once
	wg     sync.WaitGroup

	timerFactory func(time.Duration) usageRenewalTimer
	tickFn       func(context.Context)
}

func NewUsageRenewalRecoveryService(
	accounts AccountRepository,
	openAIQuota usageRenewalOpenAIQuota,
	claudeUsage usageRenewalClaudeUsage,
	recoverer usageRenewalRecoverer,
	settings *SettingService,
	audit *AuditLogService,
	leaderLock LeaderLockCache,
) *UsageRenewalRecoveryService {
	ctx, cancel := context.WithCancel(context.Background())
	return &UsageRenewalRecoveryService{
		accounts:     accounts,
		openAIQuota:  openAIQuota,
		claudeUsage:  claudeUsage,
		recoverer:    recoverer,
		settings:     settings,
		audit:        audit,
		leaderLock:   leaderLock,
		owner:        uuid.NewString(),
		ctx:          ctx,
		cancel:       cancel,
		timerFactory: newUsageRenewalTimer,
	}
}

func (s *UsageRenewalRecoveryService) Start() {
	if s == nil {
		return
	}
	s.start.Do(func() {
		s.wg.Add(1)
		go func() {
			defer s.wg.Done()
			run := s.tickFn
			if run == nil {
				run = s.tick
			}
			// Run once at startup. The old loop waited five minutes and could leave
			// the first state unchanged until the next deployment.
			run(s.ctx)
			if s.ctx.Err() != nil {
				return
			}
			for {
				timer := s.timerFactory(usageRenewalScanInterval)
				select {
				case <-s.ctx.Done():
					timer.Stop()
					return
				case <-timer.C():
				}
				// Run one complete pass before creating the next timer. This avoids
				// overlapping provider calls and stops cleanly during a slow pass.
				run(s.ctx)
			}
		}()
	})
}

func (s *UsageRenewalRecoveryService) Stop() {
	if s == nil {
		return
	}
	s.stop.Do(func() {
		s.cancel()
		s.wg.Wait()
	})
}

func (s *UsageRenewalRecoveryService) enabled(ctx context.Context) bool {
	settings, err := s.settings.GetUsageRenewalRecoverySettings(ctx)
	if err != nil {
		slog.Warn("usage_renewal_settings_read_failed", "error", err)
		return false
	}
	return settings.Enabled
}

func (s *UsageRenewalRecoveryService) tick(ctx context.Context) {
	if s.leaderLock != nil {
		// Without the lock two instances may both ask; doing it twice does no harm.
		acquired, err := s.leaderLock.TryAcquireLeaderLock(ctx, usageRenewalLockKey, s.owner, usageRenewalScanInterval-10*time.Second)
		if err == nil && !acquired {
			return
		}
		if err == nil {
			defer func() {
				releaseCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
				defer cancel()
				_ = s.leaderLock.ReleaseLeaderLock(releaseCtx, usageRenewalLockKey, s.owner)
			}()
		}
	}
	s.scan(ctx)
	s.balance(ctx)
}

// scan asks the provider about every account that a usage limit holds back. Only
// OpenAI and Claude logins have a usage answer that costs nothing to read.
func (s *UsageRenewalRecoveryService) scan(ctx context.Context) {
	if !s.enabled(ctx) {
		return
	}
	for _, platform := range []string{PlatformOpenAI, PlatformAnthropic} {
		accounts, err := s.accounts.ListByPlatform(ctx, platform)
		if err != nil {
			slog.Warn("usage_renewal_list_failed", "platform", platform, "error", err)
			continue
		}
		for i := range accounts {
			if ctx.Err() != nil {
				return
			}
			s.check(ctx, &accounts[i])
		}
	}
}

func (s *UsageRenewalRecoveryService) check(ctx context.Context, account *Account) {
	now := time.Now()
	if account.Type != AccountTypeOAuth || account.IsShadow() {
		return
	}
	stop, stopped := usageStopOf(account, now)
	if !stopped || stop.until.Sub(now) < usageRenewalMinRemaining || now.Sub(stop.since) < usageRenewalMinStopAge ||
		usageRenewalLiftedBefore(account, stop) || s.isPlainCooldown(ctx, stop) {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, usageRenewalQueryTimeout)
	defer cancel()

	renewed, err := s.renewed(ctx, account, stop)
	if err != nil {
		slog.Warn("usage_renewal_query_failed", "account_id", account.ID, "error", err)
		return
	}
	if !renewed {
		return
	}

	// The question took time: a person may have switched the account off, or a new
	// limit may have come in. Lift only the stop that was asked about.
	current, err := s.accounts.GetByID(ctx, account.ID)
	if err != nil || current == nil {
		return
	}
	now = time.Now()
	currentStop, still := usageStopOf(current, now)
	if !still || currentStop.fableOnly != stop.fableOnly ||
		!currentStop.since.Equal(stop.since) || !currentStop.until.Equal(stop.until) {
		return
	}
	thresholds := s.settings.GetAccountSchedulingThresholds(ctx)
	if stop.fableOnly {
		// Reading Claude's usage lifts the pause that Claude itself caused, and only on
		// a fresh figure. What is left is the owner's threshold.
		if !IsAccountSchedulingThresholdReason(current.modelRateLimitReason(anthropicFableRateLimitKey)) ||
			evaluateAnthropicFableSchedulingThreshold(current, thresholds, now).ShouldPause {
			return
		}
	} else if EvaluateAccountSchedulingThreshold(current, thresholds, now).ShouldPause {
		return
	}
	if !s.lift(ctx, current, stop, stop.fableOnly, "provider_renewed") || stop.fableOnly {
		return
	}
	// Written after the lift, so that a failed one is tried again.
	if err := s.accounts.UpdateExtra(ctx, account.ID, map[string]any{
		usageRenewalLiftedExtraKey: stop.until.UTC().Format(time.RFC3339),
	}); err != nil {
		slog.Warn("usage_renewal_mark_failed", "account_id", account.ID, "error", err)
	}
}

// isPlainCooldown reports a stop as long as the configured wait after a 429 without a
// reset time. Usage figures say nothing about it, so it runs out by itself.
func (s *UsageRenewalRecoveryService) isPlainCooldown(ctx context.Context, stop usageStop) bool {
	if stop.since.IsZero() {
		return false
	}
	settings, err := s.settings.GetRateLimit429CooldownSettings(ctx)
	if err != nil || settings == nil || !settings.Enabled {
		return false
	}
	cooldown := time.Duration(clampRateLimit429CooldownSeconds(settings.CooldownSeconds)) * time.Second
	return (stop.until.Sub(stop.since) - cooldown).Abs() < usageRenewalCooldownTolerance
}

// renewed asks the provider and keeps the answer as the account's usage snapshot.
func (s *UsageRenewalRecoveryService) renewed(ctx context.Context, account *Account, stop usageStop) (bool, error) {
	if account.Platform == PlatformOpenAI {
		usage, err := s.askOpenAIUsage(ctx, account.ID)
		return err == nil && openAIUsageRenewed(usage), err
	}
	usage, err := s.claudeUsage.GetUsage(ctx, account.ID)
	if err != nil {
		return false, err
	}
	if !claudeUsageRenewed(usage, stop.fableOnly) {
		return false, nil
	}
	if !stop.fableOnly {
		// Left there, the owner's threshold would stop the account on the old figure again.
		if err := s.forgetOldClaudeWeek(ctx, account.ID, usage); err != nil {
			return false, err
		}
	}
	return true, nil
}

// forgetOldClaudeWeek clears the stored weekly figure when Claude's answer names no
// week: the figure is from before a renewal.
func (s *UsageRenewalRecoveryService) forgetOldClaudeWeek(ctx context.Context, accountID int64, usage *UsageInfo) error {
	if usage.SevenDay != nil {
		return nil
	}
	return s.accounts.UpdateExtra(ctx, accountID, map[string]any{
		"passive_usage_7d_utilization": nil,
		"passive_usage_7d_reset":       nil,
	})
}

func (s *UsageRenewalRecoveryService) askOpenAIUsage(ctx context.Context, accountID int64) (*OpenAIQuotaUsage, error) {
	usage, err := s.openAIQuota.QueryUsage(ctx, accountID)
	if err != nil {
		return nil, err
	}
	if updates := buildOpenAIAutoResetUsageUpdates(usage, time.Now()); len(updates) > 0 {
		if err := s.accounts.UpdateExtra(ctx, accountID, updates); err != nil {
			return nil, err
		}
	}
	return usage, nil
}

// refreshUsage brings the stored usage figures of an account up to date.
func (s *UsageRenewalRecoveryService) refreshUsage(ctx context.Context, account *Account) error {
	if account.Platform == PlatformOpenAI {
		_, err := s.askOpenAIUsage(ctx, account.ID)
		return err
	}
	usage, err := s.claudeUsage.GetUsage(ctx, account.ID)
	if err != nil {
		return err
	}
	if usage == nil || usage.Error != "" {
		return errors.New("claude gave no usage figures")
	}
	return s.forgetOldClaudeWeek(ctx, account.ID, usage)
}

func openAIUsageRenewed(usage *OpenAIQuotaUsage) bool {
	if usage == nil || usage.RateLimit == nil || !usage.RateLimit.Allowed || usage.RateLimit.LimitReached {
		return false
	}
	known := false
	for _, window := range []*OpenAIRateLimitWindow{usage.RateLimit.PrimaryWindow, usage.RateLimit.SecondaryWindow} {
		if window == nil {
			continue
		}
		if window.UsedPercent >= usageRenewalClearPercent {
			return false
		}
		known = true
	}
	return known
}

// claudeUsageRenewed judges the windows that stop the account, or the Fable window
// alone. Claude leaves the weekly window out until its first use after a renewal, so
// a missing one counts as unused; the single try per window covers a wrong guess.
func claudeUsageRenewed(usage *UsageInfo, fableOnly bool) bool {
	if usage == nil || usage.Error != "" {
		return false
	}
	if fableOnly {
		return usage.SevenDayFable != nil && usage.SevenDayFable.Utilization < usageRenewalClearPercent
	}
	return usage.FiveHour != nil && usage.FiveHour.Utilization < usageRenewalClearPercent &&
		(usage.SevenDay == nil || usage.SevenDay.Utilization < usageRenewalClearPercent)
}

// RecoverAfterCoupon lifts the usage stop right after a coupon renewed the account.
// It reports whether there was one to lift.
func (s *UsageRenewalRecoveryService) RecoverAfterCoupon(ctx context.Context, accountID int64) bool {
	if s == nil || !s.enabled(ctx) {
		return false
	}
	account, err := s.accounts.GetByID(ctx, accountID)
	if err != nil {
		slog.Warn("usage_renewal_load_failed", "account_id", accountID, "error", err)
		return false
	}
	stop, stopped := usageStopOf(account, time.Now())
	return stopped && s.lift(ctx, account, stop, true, "coupon")
}

func (s *UsageRenewalRecoveryService) lift(ctx context.Context, account *Account, stop usageStop, fable bool, cause string) bool {
	if err := s.recoverer.RecoverUsageStop(ctx, account, fable); err != nil {
		slog.Warn("usage_renewal_recover_failed", "account_id", account.ID, "cause", cause, "error", err)
		return false
	}
	slog.Info("usage_renewal_recovered", "account_id", account.ID, "cause", cause, "stopped_until", stop.until.UTC())
	if s.audit != nil {
		s.audit.Record(&AuditLog{
			ActorEmail: "system",
			ActorRole:  "system",
			AuthMethod: "system",
			Action:     "system.accounts.recover_state.auto",
			Method:     "SYSTEM",
			Path:       fmt.Sprintf("/system/accounts/%d/recover-state", account.ID),
			StatusCode: http.StatusOK,
			Extra: map[string]any{
				"account_id":    account.ID,
				"cause":         cause,
				"stopped_until": stop.until.UTC().Format(time.RFC3339),
			},
		})
	}
	return true
}

// RecoverUsageStop is RecoverAccountState for usage alone: it lifts what usage limits
// wrote on the account and leaves every other pause. With fable it also lifts the
// Fable window.
func (s *RateLimitService) RecoverUsageStop(ctx context.Context, account *Account, fable bool) error {
	if account.RateLimitResetAt != nil {
		if err := s.accountRepo.ClearRateLimit(ctx, account.ID); err != nil {
			return err
		}
	}
	if IsAccountSchedulingThresholdReason(account.TempUnschedulableReason) {
		if err := s.accountRepo.ClearTempUnschedulable(ctx, account.ID); err != nil {
			return err
		}
		if s.tempUnschedCache != nil {
			if err := s.tempUnschedCache.DeleteTempUnsched(ctx, account.ID); err != nil {
				slog.Warn("temp_unsched_cache_delete_failed", "account_id", account.ID, "error", err)
			}
		}
	}
	if fable && fableUsageStopEnd(account, time.Now()) != nil {
		if err := s.accountRepo.ClearModelRateLimit(ctx, account.ID, anthropicFableRateLimitKey); err != nil {
			return err
		}
	}
	s.notifyAccountSchedulingBlockCleared(account.ID)
	return nil
}
