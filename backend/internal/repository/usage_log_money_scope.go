package repository

import (
	"context"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// moneyConditions are the conditions a usage row must meet for its money to count in the scope of the context.
func moneyConditions(ctx context.Context, alias string) []string {
	scope := usagestats.MoneyScopeFrom(ctx)
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	conditions := make([]string, 0, 2)
	if scope.WithoutSubscriptions {
		conditions = append(conditions, prefix+"billing_type = 0")
	}
	if scope.WithoutAdmins {
		conditions = append(conditions, prefix+"user_id NOT IN (SELECT id FROM users WHERE role = '"+service.RoleAdmin+"')")
	}
	return conditions
}

// moneyInScope wraps a cost of a usage row, so that a charge outside the scope of the context counts as zero.
// Without a scope the expression is returned as it is.
func moneyInScope(ctx context.Context, alias, cost string) string {
	conditions := moneyConditions(ctx, alias)
	if len(conditions) == 0 {
		return cost
	}
	return "CASE WHEN " + strings.Join(conditions, " AND ") + " THEN " + cost + " ELSE 0 END"
}

func hasMoneyScope(ctx context.Context) bool {
	return usagestats.MoneyScopeFrom(ctx) != usagestats.MoneyScope{}
}

type dashboardMoney struct{ standard, actual, account float64 }

// closedDaysMoney keeps the money of all days before today. They do not change, so the whole ledger is read once a day.
type closedDaysMoney struct {
	mu    sync.Mutex
	day   time.Time
	scope usagestats.MoneyScope
	money dashboardMoney
	known bool
}

func (r *usageLogRepository) moneyBetween(ctx context.Context, conditions []string, args ...any) (money dashboardMoney, err error) {
	query := `
		SELECT
			COALESCE(SUM(total_cost), 0),
			COALESCE(SUM(actual_cost), 0),
			COALESCE(SUM(COALESCE(account_stats_cost, total_cost) * COALESCE(account_rate_multiplier, 1)), 0)
		FROM usage_logs
	` + buildWhere(append(conditions, moneyConditions(ctx, "")...))
	err = scanSingleRow(ctx, r.sql, query, args, &money.standard, &money.actual, &money.account)
	return money, err
}

// fillDashboardMoneyInScope puts the money of the scope in the place of the aggregated one: the daily aggregates do not
// know who paid. Without a scope nothing is changed.
func (r *usageLogRepository) fillDashboardMoneyInScope(ctx context.Context, stats *DashboardStats, todayStart time.Time) error {
	if !hasMoneyScope(ctx) {
		return nil
	}
	today, err := r.moneyBetween(ctx, []string{"created_at >= $1"}, todayStart)
	if err != nil {
		return err
	}
	scope, closed := usagestats.MoneyScopeFrom(ctx), &r.closedDays
	closed.mu.Lock()
	defer closed.mu.Unlock()
	if !closed.known || !closed.day.Equal(todayStart) || closed.scope != scope {
		money, err := r.moneyBetween(ctx, []string{"created_at < $1"}, todayStart)
		if err != nil {
			return err
		}
		closed.day, closed.scope, closed.money, closed.known = todayStart, scope, money, true
	}
	stats.TodayCost, stats.TodayActualCost, stats.TodayAccountCost = today.standard, today.actual, today.account
	stats.TotalCost = closed.money.standard + today.standard
	stats.TotalActualCost = closed.money.actual + today.actual
	stats.TotalAccountCost = closed.money.account + today.account
	return nil
}
