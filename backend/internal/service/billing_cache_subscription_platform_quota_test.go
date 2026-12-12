//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestCompositeAttemptSharedSubscriptionBypassesWalletPlatformQuota(t *testing.T) {
	for _, tc := range []struct {
		name  string
		group Group
	}{
		{
			name:  "implicit same-platform standard group",
			group: Group{ID: 10, Platform: PlatformOpenAI},
		},
		{
			name:  "explicit cross-platform Composite source",
			group: Group{ID: 10, Platform: PlatformComposite, SubscriptionSourceGroupIDs: []int64{20}},
		},
		{
			name:  "any-source Composite pool",
			group: Group{ID: 10, Platform: PlatformComposite, SubscriptionSourceAny: true},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cache := &fakeZeroQuotaCache{}
			billing := newPoolAttemptBillingService(&fakeQuotaRepo{}, cache, config.RunModeStandard)
			user := &User{ID: 42}
			source := &Group{ID: 20, Platform: PlatformOpenAI, SubscriptionType: "subscription", Status: StatusActive}
			sub := &UserSubscription{ID: 30, UserID: user.ID, GroupID: source.ID, Group: source, Status: SubscriptionStatusActive}
			ctx := WithResolvedTargetPlatform(context.Background(), PlatformOpenAI)

			// The request already passed AG subscription-first admission. The
			// selected pool platform must not reclassify it as wallet-billed.
			require.NoError(t, billing.CheckBillingEligibility(ctx, user, nil, &tc.group, sub, PlatformOpenAI))
			require.False(t, cache.called, "subscription-first admission must not read a wallet platform quota")
			require.NoError(t, billing.CheckUserPlatformQuotaEligibilityForRequest(ctx, user, &tc.group, sub, PlatformOpenAI))
			require.False(t, cache.called, "per-attempt policy must retain the admission billing mode")
		})
	}
}

func TestCompositeAttemptWalletBillingStillChecksPlatformQuota(t *testing.T) {
	for _, platform := range []string{PlatformOpenAI, PlatformComposite} {
		t.Run(platform, func(t *testing.T) {
			cache := &fakeZeroQuotaCache{}
			billing := newPoolAttemptBillingService(&fakeQuotaRepo{}, cache, config.RunModeStandard)
			group := &Group{ID: 10, Platform: platform, SubscriptionSourceAny: true}
			// A nil subscription also represents an authorized wallet overflow
			// after shared subscription quota is exhausted.
			err := billing.CheckUserPlatformQuotaEligibilityForRequest(
				WithResolvedTargetPlatform(context.Background(), PlatformOpenAI), &User{ID: 42}, group, nil, PlatformOpenAI)
			require.ErrorIs(t, err, ErrUserPlatformDailyQuotaExhausted)
			require.True(t, cache.called, "balance-billed requests must retain the platform limit")
		})
	}
}

func TestCompositeAttemptUnrelatedSubscriptionDoesNotBypassPlatformQuota(t *testing.T) {
	cache := &fakeZeroQuotaCache{}
	billing := newPoolAttemptBillingService(&fakeQuotaRepo{}, cache, config.RunModeStandard)
	group := &Group{ID: 10, Platform: PlatformComposite}
	source := &Group{ID: 20, Platform: PlatformOpenAI, SubscriptionType: "subscription"}
	// No explicit/any source policy permits this cross-platform subscription.
	sub := &UserSubscription{GroupID: source.ID, Group: source, Status: SubscriptionStatusActive}
	err := billing.CheckUserPlatformQuotaEligibilityForRequest(
		context.Background(), &User{ID: 42}, group, sub, PlatformOpenAI)
	require.ErrorIs(t, err, ErrUserPlatformDailyQuotaExhausted)
	require.True(t, cache.called)
}
