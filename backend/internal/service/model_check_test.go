//go:build unit

package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type modelCheckAccounts struct {
	mockAccountRepoForGemini
	list []Account
	err  error
}

func (r *modelCheckAccounts) ListModelAvailabilityCandidates(_ context.Context, group *int64, _ []string, _ bool) ([]Account, error) {
	if *group != 3 {
		return nil, errors.New("another group")
	}
	return r.list, r.err
}

type modelCheckLoads struct {
	stubConcurrencyCacheForTest
	loads map[int64]*AccountLoadInfo
}

func (c *modelCheckLoads) GetAccountsLoadBatch(context.Context, []AccountWithConcurrency) (map[int64]*AccountLoadInfo, error) {
	return c.loads, nil
}

func TestModelCheckHasRoom(t *testing.T) {
	claude := func(id int64, week, fiveHour float64) Account {
		now := time.Now()
		end := now.Add(time.Hour)
		return Account{
			ID: id, Platform: PlatformAnthropic, Type: AccountTypeOAuth, Status: StatusActive, Schedulable: true, Concurrency: 10, SessionWindowEnd: &end,
			Extra: map[string]any{
				"passive_usage_7d_utilization": week / 100, "passive_usage_7d_reset": float64(now.Add(48 * time.Hour).Unix()),
				"session_window_utilization": fiveHour / 100, "passive_usage_sampled_at": now.UTC().Format(time.RFC3339),
			},
		}
	}
	paused := claude(1, 10, 10)
	until := time.Now().Add(time.Hour)
	paused.RateLimitResetAt = &until
	busy := map[int64]*AccountLoadInfo{1: {AccountID: 1, LoadRate: 50}, 2: {AccountID: 2, LoadRate: 20, WaitingCount: 1}}
	for name, c := range map[string]struct {
		model string
		list  []Account
		loads map[int64]*AccountLoadInfo
		want  bool
	}{
		"free":                  {"claude-opus-5-6", []Account{claude(1, 85, 40)}, nil, true},
		"week nearly used":      {"claude-opus-5-6", []Account{claude(1, 90, 0)}, nil, false},
		"five hours used":       {"claude-opus-5-6", []Account{claude(1, 10, 80)}, nil, false},
		"one of two has room":   {"claude-opus-5-6", []Account{claude(1, 95, 0), claude(2, 20, 0)}, nil, true},
		"paused":                {"claude-opus-5-6", []Account{paused}, nil, false},
		"busy with customers":   {"claude-opus-5-6", []Account{claude(1, 10, 0), claude(2, 10, 0)}, busy, false},
		"no account knows it":   {"house-model-1", []Account{claude(1, 95, 0)}, nil, true},
		"another provider only": {"gpt-6.2-sol", []Account{claude(1, 10, 0)}, nil, true},
	} {
		t.Run(name, func(t *testing.T) {
			room, err := ModelCheckHasRoom(t.Context(), &modelCheckAccounts{list: c.list}, NewConcurrencyService(&modelCheckLoads{loads: c.loads}), 3, c.model)
			require.NoError(t, err)
			require.Equal(t, c.want, room)
		})
	}
	_, err := ModelCheckHasRoom(t.Context(), &modelCheckAccounts{err: errors.New("down")}, NewConcurrencyService(&modelCheckLoads{}), 3, "claude-opus-5-6")
	require.Error(t, err, "an account list that cannot be read is no room")
}

func TestTellAdmins(t *testing.T) {
	f := newTGFixture(t)
	say := func(lang string) string { return "in " + lang }
	require.Zero(t, f.tg.TellAdmins(t.Context(), say), "off")
	f.enable(t)
	f.bindings.link(1, 100, "zh", false)
	f.bindings.link(2, 200, "en", true)
	require.Equal(t, 1, f.tg.TellAdmins(t.Context(), say))
	require.Contains(t, f.api.sentTo(200)[0], "in en")
	require.Empty(t, f.api.sentTo(100), "customers never get it")
	var none *TelegramService
	require.Zero(t, none.TellAdmins(t.Context(), say))
}
