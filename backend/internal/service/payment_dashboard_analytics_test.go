//go:build unit

package service

import (
	"context"
	"fmt"
	"testing"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func TestPaymentAnalyticsReceiptBoundariesAndRefundCurrency(t *testing.T) {
	t.Parallel()
	loc := time.FixedZone("test-offset", 8*3600)
	start := time.Date(2026, 12, 1, 0, 0, 0, 0, loc)
	end := start.AddDate(0, 0, 7)
	paidAt := start.Add(time.Minute)
	makeOrder := func(user int64, currency, status string, amount float64) *dbent.PaymentOrder {
		return &dbent.PaymentOrder{UserID: user, CreatedAt: start, PaidAt: &paidAt, Status: status,
			Amount: 10, PayAmount: amount, OrderType: "balance", ProviderSnapshot: map[string]any{"currency": currency}}
	}
	refunded := makeOrder(1, "CNY", OrderStatusPartiallyRefunded, 70)
	refunded.RefundAmount = 5 // Half of the logical balance, so CNY 35, not CNY 5.
	refunded.RefundAt = &paidAt
	failedFulfillment := makeOrder(1, "USD", OrderStatusFailed, 12)
	requested := makeOrder(2, "CNY", OrderStatusRefundRequested, 80)
	requested.RefundAmount = 10 // Refund request is not returned money.
	oldCreated := makeOrder(3, "CNY", OrderStatusCompleted, 30)
	oldCreated.CreatedAt = start.AddDate(0, 0, -20)
	oldCreated.OrderType = "subscription"
	unpaid := &dbent.PaymentOrder{UserID: 4, CreatedAt: start, Status: OrderStatusExpired}
	atEnd := makeOrder(4, "CNY", OrderStatusPaid, 1)
	atEnd.PaidAt = &end
	atEnd.CreatedAt = end
	before := makeOrder(4, "CNY", OrderStatusCompleted, 20)
	previousTime := start.Add(-time.Nanosecond)
	before.PaidAt = &previousTime
	before.CreatedAt = previousTime
	orders := []*dbent.PaymentOrder{refunded, failedFulfillment, requested, oldCreated, unpaid, atEnd, before}
	paid := dashboardPaidOrders(orders, start, end)
	require.Len(t, paid, 4)
	previous := dashboardPaidOrders(orders, start.AddDate(0, 0, -7), start)
	a := buildPaymentDashboardAnalytics(orders, paid, previous, start, end)
	require.Equal(t, CurrencyAmounts{"CNY": 20}, a.PreviousAmount)
	require.Equal(t, 4, a.CreatedOrders)
	require.Equal(t, 3, a.ConvertedOrders)
	require.Equal(t, 3, a.PayingUsers)
	require.Equal(t, 1, a.RepeatPayingUsers)
	require.Equal(t, CurrencyAmounts{"CNY": 35}, a.CohortRefundAmount)
	require.Equal(t, CurrencyAmounts{"CNY": 145, "USD": 12}, a.CohortNetAmount)
	require.Equal(t, map[string]int{"CNY": 3, "USD": 1}, a.CurrencyOrderCounts)
	require.Equal(t, map[string]int{"CNY": 3, "USD": 1}, a.DailyCurrencyCounts["2026-12-01"])
	daily := buildDailySeries(paid, start.AddDate(0, 0, -1), 7)
	require.Equal(t, CurrencyAmounts{"CNY": 180, "USD": 12}, daily[0].Amount)
	var sum int
	for _, day := range daily {
		sum += day.Count
	}
	require.Equal(t, len(paid), sum)
}

func TestGetPaymentDashboardIncludesRefundedAndPaidFailedOrders(t *testing.T) {
	ctx := context.Background()
	client := newPaymentConfigServiceTestClient(t)
	user, err := client.User.Create().SetEmail("analytics@example.invalid").SetUsername("analytics").SetPasswordHash("test").Save(ctx)
	require.NoError(t, err)
	now := time.Now()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	paidAt := today.AddDate(0, 0, -1).Add(12 * time.Hour)
	for i, status := range []string{OrderStatusCompleted, OrderStatusRefunded, OrderStatusFailed, OrderStatusExpired} {
		builder := client.PaymentOrder.Create().SetUserID(user.ID).SetUserEmail(user.Email).SetUserName(user.Username).
			SetAmount(10).SetPayAmount(10).SetRechargeCode(fmt.Sprintf("analytics-%d", i)).SetPaymentType("alipay").
			SetPaymentTradeNo("").SetOrderType("balance").SetStatus(status).SetExpiresAt(now).SetCreatedAt(paidAt).
			SetClientIP("127.0.0.1").SetSrcHost("analytics.invalid")
		if status != OrderStatusExpired {
			builder.SetPaidAt(paidAt)
		}
		if status == OrderStatusRefunded {
			builder.SetRefundAmount(10).SetRefundAt(paidAt)
		}
		_, err = builder.Save(ctx)
		require.NoError(t, err)
	}
	svc := &PaymentService{entClient: client}
	st, err := svc.GetDashboardStats(ctx, 7)
	require.NoError(t, err)
	require.Equal(t, 3, st.TotalCount)
	require.Equal(t, CurrencyAmounts{"CNY": 30}, st.TotalAmount)
	require.Equal(t, 4, st.Analytics.CreatedOrders)
	require.Equal(t, 3, st.Analytics.ConvertedOrders)
	require.Equal(t, CurrencyAmounts{"CNY": 10}, st.Analytics.CohortRefundAmount)
	require.Equal(t, CurrencyAmounts{"CNY": 20}, st.Analytics.CohortNetAmount)
	require.Len(t, st.DailySeries, 7)
	var amount float64
	for _, day := range st.DailySeries {
		amount += day.Amount["CNY"]
	}
	require.Equal(t, st.TotalAmount["CNY"], amount)
}
