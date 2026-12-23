package service

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
)

// paymentRechargeCodePrefix marks balance codes that belong to a payment order.
// Only payment fulfillment may consume them.
const paymentRechargeCodePrefix = "PAY-"

// newPaymentRechargeCode returns PAY-<order id>-<16 random hex digits>. It fits
// redeem_codes.code, which is VARCHAR(32), for order IDs of up to 11 digits.
func newPaymentRechargeCode(orderID int64) (string, error) {
	var suffix [8]byte
	if _, err := rand.Read(suffix[:]); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s%d-%s", paymentRechargeCodePrefix, orderID, hex.EncodeToString(suffix[:])), nil
}

func isPaymentRechargeCode(code string) bool {
	return strings.HasPrefix(strings.ToUpper(strings.TrimSpace(code)), paymentRechargeCodePrefix)
}
