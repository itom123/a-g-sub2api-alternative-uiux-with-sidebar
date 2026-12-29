//go:build unit

package repository

import (
	"context"
	"regexp"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/stretchr/testify/require"
)

const adminsOut = "user_id NOT IN (SELECT id FROM users WHERE role = 'admin')"

func TestMoneyInScope(t *testing.T) {
	ctx := context.Background()
	scoped := func(scope usagestats.MoneyScope) context.Context { return usagestats.WithMoneyScope(ctx, scope) }

	require.Equal(t, "actual_cost", moneyInScope(ctx, "", "actual_cost"), "without a scope nothing is changed")
	require.False(t, hasMoneyScope(ctx))
	require.True(t, hasMoneyScope(scoped(usagestats.EarnedMoney())))
	require.Equal(t, "CASE WHEN ul.billing_type = 0 AND ul."+adminsOut+" THEN ul.actual_cost ELSE 0 END",
		moneyInScope(scoped(usagestats.EarnedMoney()), "ul", "ul.actual_cost"))
	require.Equal(t, "CASE WHEN billing_type = 0 THEN total_cost ELSE 0 END",
		moneyInScope(scoped(usagestats.MoneyScope{WithoutSubscriptions: true}), "", "total_cost"))
	require.Equal(t, "CASE WHEN "+adminsOut+" THEN total_cost ELSE 0 END",
		moneyInScope(scoped(usagestats.MoneyScope{WithoutAdmins: true}), "", "total_cost"))
}

// The closed days are read once a day, today every time; the aggregated money is replaced, the counts stay.
func TestFillDashboardMoneyInScope(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	repo := &usageLogRepository{sql: db}
	today := time.Date(2026, 12, 29, 0, 0, 0, 0, time.UTC)
	where := func(side string) string {
		return regexp.QuoteMeta("WHERE created_at " + side + " $1 AND billing_type = 0 AND " + adminsOut)
	}
	money := func(standard, actual, account float64) *sqlmock.Rows {
		return sqlmock.NewRows([]string{"standard", "actual", "account"}).AddRow(standard, actual, account)
	}

	untouched := &DashboardStats{TodayActualCost: 9, TotalActualCost: 99}
	require.NoError(t, repo.fillDashboardMoneyInScope(context.Background(), untouched, today))
	require.Equal(t, 9.0, untouched.TodayActualCost)

	ctx := usagestats.WithMoneyScope(context.Background(), usagestats.EarnedMoney())
	mock.ExpectQuery(where(">=")).WithArgs(today).WillReturnRows(money(4, 1, 2))
	mock.ExpectQuery(where("<")).WithArgs(today).WillReturnRows(money(40, 10, 20))
	stats := &DashboardStats{TodayRequests: 7, TodayActualCost: 9, TotalActualCost: 99}
	require.NoError(t, repo.fillDashboardMoneyInScope(ctx, stats, today))
	require.Equal(t, []float64{4, 1, 2, 44, 11, 22},
		[]float64{stats.TodayCost, stats.TodayActualCost, stats.TodayAccountCost, stats.TotalCost, stats.TotalActualCost, stats.TotalAccountCost})
	require.Equal(t, int64(7), stats.TodayRequests)

	mock.ExpectQuery(where(">=")).WithArgs(today).WillReturnRows(money(5, 2, 3))
	require.NoError(t, repo.fillDashboardMoneyInScope(ctx, stats, today))
	require.Equal(t, 12.0, stats.TotalActualCost, "the closed days come from memory")

	tomorrow := today.AddDate(0, 0, 1)
	mock.ExpectQuery(where(">=")).WithArgs(tomorrow).WillReturnRows(money(0, 0, 0))
	mock.ExpectQuery(where("<")).WithArgs(tomorrow).WillReturnRows(money(45, 12, 23))
	require.NoError(t, repo.fillDashboardMoneyInScope(ctx, stats, tomorrow))
	require.Equal(t, 12.0, stats.TotalActualCost)
	require.NoError(t, mock.ExpectationsWereMet())
}
