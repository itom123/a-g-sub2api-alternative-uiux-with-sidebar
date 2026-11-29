package service

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
)

type boundarySubRepo struct{ sharingSubRepo }

func (r *boundarySubRepo) ListActiveByUserID(context.Context, int64) ([]UserSubscription, error) {
	subs := make([]UserSubscription, 0, len(r.by))
	for _, sub := range r.by {
		subs = append(subs, *sub)
	}
	return subs, nil
}

// Exercise selection through construction of the money command. Removing daily
// caps must not turn high daily usage into a balance charge, or hide exhaustion
// of the weekly/monthly pools that are still enforced by billing preflight.
func TestSubscriptionBillingWithoutDailyCapRouting(t *testing.T) {
	for _, route := range []string{"direct", "listed", "any"} {
		for _, period := range []string{"available", "weekly", "monthly"} {
			for _, adminAllowed := range []bool{false, true} {
				for _, userEnabled := range []bool{false, true} {
					for _, balanceOK := range []bool{false, true} {
						name := fmt.Sprintf("%s/%s/admin=%t/user=%t/balance=%t", route, period, adminAllowed, userEnabled, balanceOK)
						t.Run(name, func(t *testing.T) {
							weekly, monthly := 20.0, 80.0
							pool := &Group{ID: 11, SubscriptionType: SubscriptionTypeSubscription, WeeklyLimitUSD: &weekly, MonthlyLimitUSD: &monthly}
							keyGroup := pool
							if route != "direct" {
								keyGroup = &Group{ID: 20, SubscriptionType: SubscriptionTypeStandard, SubscriptionSourceGroupIDs: []int64{pool.ID}}
								if route == "any" {
									keyGroup.SubscriptionSourceAny = true
									keyGroup.SubscriptionSourceGroupIDs = nil
								}
							}
							sub := readySharingSub(1, pool.ID, pool, 1000)
							sub.WeeklyUsageUSD, sub.MonthlyUsageUSD = 5, 15
							var exhausted error
							switch period {
							case "weekly":
								sub.WeeklyUsageUSD, exhausted = weekly, ErrWeeklyLimitExceeded
							case "monthly":
								sub.MonthlyUsageUSD, exhausted = monthly, ErrMonthlyLimitExceeded
							}
							repo := &boundarySubRepo{sharingSubRepo{by: map[int64]*UserSubscription{pool.ID: sub}}}
							svc := NewSubscriptionService(nil, repo, nil, nil, nil)
							defer svc.Stop()
							user := &User{ID: 7, BalanceOverflowAdminAllowed: adminAllowed, BalanceOverflowEnabled: userEnabled}
							selected, err := svc.ResolveBillingSubscription(context.Background(), user, keyGroup, balanceOK)
							if exhausted != nil && (!adminAllowed || !userEnabled || !balanceOK) {
								require.ErrorIs(t, err, exhausted)
								require.Nil(t, selected, "denied requests must not carry a billable subscription")
								return
							}
							require.NoError(t, err)
							isSubscription := SubscriptionBillingGroup(keyGroup, selected) != nil
							params := &postUsageBillingParams{Cost: &CostBreakdown{TotalCost: 5, ActualCost: 1}, User: user,
								APIKey: &APIKey{ID: 2, GroupID: &keyGroup.ID}, Account: &Account{ID: 3}, Subscription: selected, IsSubscriptionBill: isSubscription}
							command := buildUsageBillingCommand("routing-check", nil, params)
							if exhausted != nil {
								require.Nil(t, selected)
								require.Zero(t, command.SubscriptionCost)
								require.Equal(t, 1.0, command.BalanceCost)
								return
							}
							require.NotNil(t, selected)
							require.Equal(t, sub.ID, selected.ID)
							cache := &sharingStatusCache{status: &SubscriptionCacheData{Status: sub.Status, ExpiresAt: sub.ExpiresAt,
								DailyUsage: sub.DailyUsageUSD, WeeklyUsage: sub.WeeklyUsageUSD, MonthlyUsage: sub.MonthlyUsageUSD}}
							err = (&BillingCacheService{cache: cache}).CheckBillingEligibility(context.Background(), user, nil, keyGroup, selected, "")
							require.NoError(t, err)
							require.Equal(t, pool.ID, cache.groupID)
							require.Equal(t, 1.0, command.SubscriptionCost)
							require.Zero(t, command.BalanceCost)
						})
					}
				}
			}
		}
	}
}

func TestSubscriptionBillingSkipsExactlyExhaustedSharedPool(t *testing.T) {
	for _, period := range []string{"daily", "weekly", "monthly"} {
		t.Run(period, func(t *testing.T) {
			limit := 10.0
			first := &Group{ID: 11, SubscriptionType: SubscriptionTypeSubscription}
			second := &Group{ID: 12, SubscriptionType: SubscriptionTypeSubscription}
			a := readySharingSub(1, first.ID, first, 0)
			b := readySharingSub(2, second.ID, second, 0)
			switch period {
			case "daily":
				first.DailyLimitUSD, a.DailyUsageUSD = &limit, limit
			case "weekly":
				first.WeeklyLimitUSD, a.WeeklyUsageUSD = &limit, limit
			case "monthly":
				first.MonthlyLimitUSD, a.MonthlyUsageUSD = &limit, limit
			}
			repo := &sharingSubRepo{by: map[int64]*UserSubscription{first.ID: a, second.ID: b}}
			svc := NewSubscriptionService(nil, repo, nil, nil, nil)
			defer svc.Stop()
			keyGroup := &Group{ID: 20, SubscriptionSourceGroupIDs: []int64{first.ID, second.ID}}
			selected, err := svc.ResolveBillingSubscription(context.Background(), &User{ID: 7}, keyGroup, false)
			require.NoError(t, err)
			require.NotNil(t, selected)
			require.Equal(t, b.ID, selected.ID, "the next pool must pay before balance overflow is considered")
		})
	}
}

func TestSubscriptionBillingLookupFailureNeverFallsBackToBalance(t *testing.T) {
	for _, shared := range []bool{false, true} {
		t.Run(fmt.Sprintf("shared=%t", shared), func(t *testing.T) {
			pool := &Group{ID: 11, SubscriptionType: SubscriptionTypeSubscription}
			keyGroup := pool
			if shared {
				keyGroup = &Group{ID: 20, SubscriptionSourceGroupIDs: []int64{pool.ID}}
			}
			repo := &sharingSubRepo{errs: map[int64]error{pool.ID: errors.New("database unavailable")}}
			svc := NewSubscriptionService(nil, repo, nil, nil, nil)
			defer svc.Stop()
			selected, err := svc.ResolveBillingSubscription(context.Background(), &User{ID: 7,
				BalanceOverflowAdminAllowed: true, BalanceOverflowEnabled: true}, keyGroup, true)
			require.Error(t, err)
			require.Nil(t, selected)
		})
	}
}
