package service

import (
	"testing"

	entschema "entgo.io/ent/dialect/sql/schema"
	"github.com/Wei-Shaw/sub2api/ent/migrate"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"
)

// The live CNY->USD recharge multiplier when the ¥100 -> ¥100.02 drift was reported.
const liveCNYRechargeMultiplier = 0.149170107

func backToCNY(usd float64) float64 {
	return decimal.NewFromFloat(usd).Div(decimal.NewFromFloat(liveCNYRechargeMultiplier)).Round(2).InexactFloat64()
}

// Fulfillment re-reads the order and credits payment_orders.amount, so the order
// columns must hold the same precision as the balance ledger they feed.
func TestPaymentOrderCreditColumnsMatchBalanceLedgerPrecision(t *testing.T) {
	schemaType := func(table *entschema.Table, column string) string {
		for _, c := range table.Columns {
			if c.Name == column {
				return c.SchemaType["postgres"]
			}
		}
		t.Fatalf("%s.%s not found", table.Name, column)
		return ""
	}
	ledger := schemaType(migrate.UsersTable, "balance")
	require.Equal(t, "decimal(20,8)", ledger)
	require.Equal(t, ledger, schemaType(migrate.PaymentOrdersTable, "amount"))
	require.Equal(t, ledger, schemaType(migrate.PaymentOrdersTable, "bonus_amount"))
	require.Equal(t, ledger, schemaType(migrate.PaymentOrdersTable, "refund_amount"))
	require.Equal(t, ledger, schemaType(migrate.RedeemCodesTable, "value"))
	require.Equal(t, "decimal(20,2)", schemaType(migrate.PaymentOrdersTable, "pay_amount"), "the money actually paid keeps currency precision")
}

func TestRechargeQuoteRoundTripsCNYWithBonusTiers(t *testing.T) {
	tiers := []RechargeBonusTier{{MinAmount: 100, BonusPercent: 20}}
	for _, amount := range []float64{100, 200, 1000} {
		bonus := quoteRechargeBonus(&PaymentConfig{BalanceRechargeMultiplier: liveCNYRechargeMultiplier, RechargeBonusTiers: tiers, RechargeBonusMode: RechargeBonusModeBonus}, amount, "CNY")
		require.InDelta(t, amount*1.2, backToCNY(bonus.Credited), 1e-9, "bonus mode, CNY %v", amount)
		require.InDelta(t, amount*0.2, backToCNY(bonus.Bonus), 1e-9, "bonus mode bonus, CNY %v", amount)

		discount := quoteRechargeBonus(&PaymentConfig{BalanceRechargeMultiplier: liveCNYRechargeMultiplier, RechargeBonusTiers: tiers, RechargeBonusMode: RechargeBonusModeDiscount}, amount, "CNY")
		require.InDelta(t, amount, backToCNY(discount.Credited), 1e-9, "discount mode credits the full amount, CNY %v", amount)
		require.InDelta(t, amount*0.8, discount.PayBase, 1e-9)
	}
}
