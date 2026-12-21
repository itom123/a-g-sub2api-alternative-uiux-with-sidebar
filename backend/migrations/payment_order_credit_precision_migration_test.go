package migrations

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// Fulfillment credits payment_orders.amount, so the order must keep the same
// 8-decimal USD precision as users.balance (CNY 100 must not become USD 14.92).
func TestPaymentOrderCreditPrecisionMigration(t *testing.T) {
	content, err := FS.ReadFile("913_fork_payment_order_credit_precision.sql")
	require.NoError(t, err)

	var statements []string
	for _, line := range strings.Split(string(content), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "--") {
			continue
		}
		statements = append(statements, line)
	}
	require.Equal(t, []string{
		"ALTER TABLE payment_orders ALTER COLUMN amount TYPE DECIMAL(20,8);",
		"ALTER TABLE payment_orders ALTER COLUMN bonus_amount TYPE DECIMAL(20,8);",
	}, statements, "only the USD credit columns change; pay_amount and refund_amount keep currency precision")
}
