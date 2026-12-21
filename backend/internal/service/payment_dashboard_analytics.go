package service

import (
	"sort"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
)

// PaymentDashboardAnalytics deliberately separates payment-date revenue from
// creation-date conversion. Monetary series remain in their original currency.
type PaymentDashboardAnalytics struct {
	PeriodStart         time.Time                 `json:"period_start"`
	PeriodEnd           time.Time                 `json:"period_end"`
	Timezone            string                    `json:"timezone"`
	PreviousAmount      CurrencyAmounts           `json:"previous_amount"`
	PreviousCount       int                       `json:"previous_count"`
	CreatedOrders       int                       `json:"created_orders"`
	ConvertedOrders     int                       `json:"converted_orders"`
	PayingUsers         int                       `json:"paying_users"`
	RepeatPayingUsers   int                       `json:"repeat_paying_users"`
	CurrencyOrderCounts map[string]int            `json:"currency_order_counts"`
	DailyCurrencyCounts map[string]map[string]int `json:"daily_currency_counts"`
	// These refunds/net amounts describe the paid-in-period cohort at query
	// time, not a cash-flow ledger of refunds issued during the date range.
	CohortRefundAmount CurrencyAmounts       `json:"cohort_refund_amount"`
	CohortNetAmount    CurrencyAmounts       `json:"cohort_net_amount"`
	StatusCounts       []PaymentStatusCount  `json:"status_counts"`
	Products           []PaymentProductStats `json:"products"`
}

type PaymentStatusCount struct {
	Status string `json:"status"`
	Count  int    `json:"count"`
}

type PaymentProductStats struct {
	OrderType string          `json:"order_type"`
	Count     int             `json:"count"`
	Amount    CurrencyAmounts `json:"amount"`
}

func dashboardPaidOrders(orders []*dbent.PaymentOrder, start, end time.Time) []*dbent.PaymentOrder {
	paid := make([]*dbent.PaymentOrder, 0)
	for _, order := range orders {
		if order.PaidAt != nil && !order.PaidAt.Before(start) && order.PaidAt.Before(end) {
			paid = append(paid, order)
		}
	}
	return paid
}

func buildPaymentDashboardAnalytics(orders, paid, previous []*dbent.PaymentOrder, start, end time.Time) *PaymentDashboardAnalytics {
	a := &PaymentDashboardAnalytics{
		PeriodStart: start, PeriodEnd: end, Timezone: start.Location().String(),
		PreviousAmount: make(CurrencyAmounts), PreviousCount: len(previous),
		CohortRefundAmount: make(CurrencyAmounts), CohortNetAmount: make(CurrencyAmounts),
		CurrencyOrderCounts: make(map[string]int), DailyCurrencyCounts: make(map[string]map[string]int),
		StatusCounts: make([]PaymentStatusCount, 0), Products: make([]PaymentProductStats, 0),
	}
	for _, order := range previous {
		a.PreviousAmount[PaymentOrderCurrency(order)] += order.PayAmount
	}
	statuses := make(map[string]int)
	for _, order := range orders {
		if order.CreatedAt.Before(start) || !order.CreatedAt.Before(end) {
			continue
		}
		a.CreatedOrders++
		statuses[order.Status]++
		if order.PaidAt != nil && order.PaidAt.Before(end) {
			a.ConvertedOrders++
		}
	}
	users := make(map[int64]int)
	products := make(map[string]*PaymentProductStats)
	for _, order := range paid {
		currency := PaymentOrderCurrency(order)
		a.CurrencyOrderCounts[currency]++
		date := order.PaidAt.In(start.Location()).Format("2006-01-02")
		if a.DailyCurrencyCounts[date] == nil {
			a.DailyCurrencyCounts[date] = make(map[string]int)
		}
		a.DailyCurrencyCounts[date][currency]++
		users[order.UserID]++
		a.CohortNetAmount[currency] += order.PayAmount
		// RefundAmount is a logical balance/plan amount, not gateway currency.
		// Pending/requested/failed refunds have not returned cash to the payer.
		if order.RefundAt != nil && (order.Status == OrderStatusRefunded || order.Status == OrderStatusPartiallyRefunded) {
			refund := calculateGatewayRefundAmount(order.Amount, order.PayAmount, order.RefundAmount, currency)
			a.CohortRefundAmount[currency] += refund
			a.CohortNetAmount[currency] -= refund
		}
		product := products[order.OrderType]
		if product == nil {
			product = &PaymentProductStats{OrderType: order.OrderType, Amount: make(CurrencyAmounts)}
			products[order.OrderType] = product
		}
		product.Count++
		product.Amount[currency] += order.PayAmount
	}
	a.PayingUsers = len(users)
	for _, count := range users {
		if count >= 2 {
			a.RepeatPayingUsers++
		}
	}
	for status, count := range statuses {
		a.StatusCounts = append(a.StatusCounts, PaymentStatusCount{Status: status, Count: count})
	}
	sort.Slice(a.StatusCounts, func(i, j int) bool { return a.StatusCounts[i].Status < a.StatusCounts[j].Status })
	for _, product := range products {
		roundCurrencyAmounts(product.Amount)
		a.Products = append(a.Products, *product)
	}
	sort.Slice(a.Products, func(i, j int) bool { return a.Products[i].OrderType < a.Products[j].OrderType })
	roundCurrencyAmounts(a.PreviousAmount)
	roundCurrencyAmounts(a.CohortRefundAmount)
	roundCurrencyAmounts(a.CohortNetAmount)
	return a
}
