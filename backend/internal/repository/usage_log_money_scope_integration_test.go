//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// One customer pays from the balance and has a subscription, an administrator uses the service too. Within the scope of
// the overview only the first counts as money, in every statistic; requests and tokens count all three.
func TestMoneyScopeInEveryStatistic(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)

	customer := mustCreateUser(t, client, &service.User{Email: "money-customer@test.com"})
	admin := mustCreateUser(t, client, &service.User{Email: "money-admin@test.com", Role: service.RoleAdmin})
	account := mustCreateAccount(t, client, &service.Account{Name: "money-account"})
	at := time.Now().UTC()
	start, end := at.Add(-time.Hour), at.Add(time.Hour)
	before, err := repo.GetDashboardStats(usagestats.WithMoneyScope(ctx, usagestats.EarnedMoney()))
	require.NoError(t, err)

	for i, row := range []struct {
		user    *service.User
		billing int8
		cost    float64
	}{{customer, service.BillingTypeBalance, 1}, {customer, service.BillingTypeSubscription, 10}, {admin, service.BillingTypeBalance, 100}} {
		key := mustCreateApiKey(t, client, &service.APIKey{UserID: row.user.ID, Key: "sk-money-" + string(rune('a'+i)), Name: "money"})
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: row.user.ID, APIKeyID: key.ID, AccountID: account.ID, RequestID: "money-" + string(rune('a'+i)), Model: "money-model",
			InputTokens: 1, TotalCost: row.cost * 2, ActualCost: row.cost, BillingType: row.billing, CreatedAt: at,
		})
		require.NoError(t, err)
	}

	filters := usagestats.UsageLogFilters{AccountID: account.ID, StartTime: &start, EndTime: &end}
	read := func(ctx context.Context) map[string][2]float64 {
		got := map[string][2]float64{}
		stats, err := repo.GetStatsWithFilters(ctx, filters)
		require.NoError(t, err)
		require.Equal(t, int64(3), stats.TotalRequests)
		got["stats"] = [2]float64{stats.TotalActualCost, stats.TotalCost}
		trend, err := repo.GetUsageTrendWithUsageFilters(ctx, start, end, "day", filters)
		require.NoError(t, err)
		for _, point := range trend {
			got["trend"] = [2]float64{got["trend"][0] + point.ActualCost, got["trend"][1] + point.Cost}
		}
		models, err := repo.GetModelStatsWithUsageFiltersBySource(ctx, start, end, filters, usagestats.ModelSourceRequested)
		require.NoError(t, err)
		require.Len(t, models, 1)
		require.Equal(t, int64(3), models[0].Requests)
		got["models"] = [2]float64{models[0].ActualCost, models[0].Cost}
		groups, err := repo.GetGroupStatsWithUsageFilters(ctx, start, end, filters)
		require.NoError(t, err)
		require.Len(t, groups, 1)
		got["groups"] = [2]float64{groups[0].ActualCost, groups[0].Cost}
		users, err := repo.GetUserBreakdownStats(ctx, start, end, usagestats.UserBreakdownDimension{AccountID: account.ID}, 10)
		require.NoError(t, err)
		require.Len(t, users, 2, "the administrator stays in the list, with the requests")
		for _, user := range users {
			got["users"] = [2]float64{got["users"][0] + user.ActualCost, got["users"][1] + user.Cost}
		}
		ranking, err := repo.GetUserSpendingRanking(ctx, start, end, 50)
		require.NoError(t, err)
		points, err := repo.GetUserUsageTrend(ctx, start, end, "day", 50, "actual_cost")
		require.NoError(t, err)
		for _, user := range []int64{customer.ID, admin.ID} {
			for _, item := range ranking.Ranking {
				if item.UserID == user {
					got["ranking"] = [2]float64{got["ranking"][0] + item.ActualCost, 0}
				}
			}
			for _, point := range points {
				if point.UserID == user {
					got["users trend"] = [2]float64{got["users trend"][0] + point.ActualCost, got["users trend"][1] + point.Cost}
				}
			}
		}
		return got
	}
	want := func(actual float64) map[string][2]float64 {
		both := [2]float64{actual, actual * 2}
		return map[string][2]float64{"stats": both, "trend": both, "models": both, "groups": both, "users": both, "ranking": {actual, 0}, "users trend": both}
	}
	require.Equal(t, want(111), read(ctx), "without a scope all money counts, as customers and billing see it")
	require.Equal(t, want(1), read(usagestats.WithMoneyScope(ctx, usagestats.EarnedMoney())))
	require.Equal(t, want(11), read(usagestats.WithMoneyScope(ctx, usagestats.MoneyScope{WithoutAdmins: true})))
	require.Equal(t, want(101), read(usagestats.WithMoneyScope(ctx, usagestats.MoneyScope{WithoutSubscriptions: true})))

	after, err := repo.GetDashboardStats(usagestats.WithMoneyScope(ctx, usagestats.EarnedMoney()))
	require.NoError(t, err)
	require.InDelta(t, before.TotalActualCost+1, after.TotalActualCost, 1e-9)
	require.InDelta(t, before.TodayCost+2, after.TodayCost, 1e-9)
}
