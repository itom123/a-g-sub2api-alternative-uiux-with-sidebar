//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestStandardPlatformKeyCannotBypassSubscription(t *testing.T) {
	for _, tc := range []struct {
		name      string
		platform  string
		used      float64
		explicit  []int64
		wantSub   bool
		wantError error
	}{
		{"unused same-platform pool", "openai", 0, nil, true, nil},
		{"same-platform pool below weekly cap", "openai", 35, nil, true, nil},
		{"weekly cap blocks rather than charging balance", "openai", 55, nil, false, ErrWeeklyLimitExceeded},
		{"other platform stays separate", "anthropic", 0, nil, false, nil},
		{"explicit list stays authoritative", "openai", 0, []int64{99}, false, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			weekly := 54.0
			pool := &Group{ID: 18, Platform: "openai", SubscriptionType: SubscriptionTypeSubscription, WeeklyLimitUSD: &weekly}
			sub := readySharingSub(29, 18, pool, 0)
			sub.WeeklyUsageUSD = tc.used
			repo := &balanceOverflowRepo{active: map[int64]*UserSubscription{18: sub}, listed: []UserSubscription{*sub}}
			svc := NewSubscriptionService(nil, repo, nil, nil, nil)
			defer svc.Stop()
			keyGroup := &Group{ID: 10, Platform: tc.platform, SubscriptionType: SubscriptionTypeStandard, SubscriptionSourceGroupIDs: tc.explicit}
			got, err := svc.ResolveBillingSubscription(context.Background(), &User{ID: 7}, keyGroup, true)
			require.ErrorIs(t, err, tc.wantError)
			if tc.wantSub {
				require.NotNil(t, got)
				require.Equal(t, int64(29), got.ID)
				// Admission and final settlement must agree about the funding pool.
				require.Same(t, pool, SubscriptionBillingGroup(keyGroup, got))
			} else {
				require.Nil(t, got)
			}
		})
	}
}

func TestStandardPlatformKeyWithoutSubscriptionKeepsBalanceBilling(t *testing.T) {
	repo := &balanceOverflowRepo{active: map[int64]*UserSubscription{}}
	svc := NewSubscriptionService(nil, repo, nil, nil, nil)
	defer svc.Stop()
	got, err := svc.ResolveBillingSubscription(context.Background(), &User{ID: 7}, &Group{ID: 10, Platform: "openai"}, true)
	require.NoError(t, err)
	require.Nil(t, got)
}

func TestManagedWorkspaceKeyDoesNotImplicitlyConsumeSubscription(t *testing.T) {
	pool := &Group{ID: 18, Platform: "openai", SubscriptionType: SubscriptionTypeSubscription}
	key := &Group{ID: 10, Name: "CLAW", Platform: "openai"}
	require.False(t, usesImplicitPlatformSubscription(key, pool))
	repo := &balanceOverflowRepo{}
	svc := NewSubscriptionService(nil, repo, nil, nil, nil)
	defer svc.Stop()
	got, err := svc.ResolveBillingSubscription(context.Background(), &User{ID: 7}, key, true)
	require.NoError(t, err)
	require.Nil(t, got)
	require.Zero(t, repo.listCalls)
}

func TestImplicitSubscriptionSelectionUsesFirstMatchingPlatformWithAllowance(t *testing.T) {
	weekly := 5.0
	other := &Group{ID: 1, Platform: "anthropic", SubscriptionType: SubscriptionTypeSubscription}
	full := &Group{ID: 2, Platform: "openai", SubscriptionType: SubscriptionTypeSubscription, WeeklyLimitUSD: &weekly}
	available := &Group{ID: 3, Platform: "openai", SubscriptionType: SubscriptionTypeSubscription, WeeklyLimitUSD: &weekly}
	a, b, c := readySharingSub(1, 1, other, 0), readySharingSub(2, 2, full, 0), readySharingSub(3, 3, available, 0)
	b.WeeklyUsageUSD = 5
	a.ExpiresAt, b.ExpiresAt, c.ExpiresAt = time.Now().Add(time.Hour), time.Now().Add(2*time.Hour), time.Now().Add(3*time.Hour)
	repo := &balanceOverflowRepo{active: map[int64]*UserSubscription{1: a, 2: b, 3: c}, listed: []UserSubscription{*c, *a, *b}}
	svc := NewSubscriptionService(nil, repo, nil, nil, nil)
	defer svc.Stop()
	keyGroup := &Group{ID: 10, Platform: "openai"}
	got, err := svc.ResolveBillingSubscription(context.Background(), &User{ID: 7}, keyGroup, true)
	require.NoError(t, err)
	require.Equal(t, int64(3), got.ID)
	require.Same(t, available, SubscriptionBillingGroup(keyGroup, got))
}
