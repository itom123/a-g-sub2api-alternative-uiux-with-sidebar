// Package harnessidentity carries only gateway-verified attribution. It contains
// no credentials or financial/account objects and never reads client headers.
package harnessidentity

import "context"

// A ledger reference is deliberately outside the API bearer alphabet.
const (
	LedgerStatus = "harness_ledger"
	LedgerPrefix = "harness:ledger:"
)

func LedgerKey(employee string) string { return LedgerPrefix + employee }

type identityKey struct{}

type Identity struct {
	EmployeeID   string
	DeviceID     string
	Images       bool
	Generation   string
	BillingKeyID int64
}

func WithDeviceKey(ctx context.Context, generation string, billingKeyID int64) context.Context {
	id, ok := From(ctx)
	if !ok || generation == "" || billingKeyID <= 0 {
		return ctx
	}
	id.Generation, id.BillingKeyID = generation, billingKeyID
	return context.WithValue(ctx, identityKey{}, id)
}

func WithImages(ctx context.Context, employee, device string, images bool) context.Context {
	return context.WithValue(ctx, identityKey{}, Identity{EmployeeID: employee, DeviceID: device, Images: images})
}

func With(ctx context.Context, employee, device string) context.Context {
	return context.WithValue(ctx, identityKey{}, Identity{EmployeeID: employee, DeviceID: device})
}

func From(ctx context.Context) (Identity, bool) {
	if ctx == nil {
		return Identity{}, false
	}
	id, ok := ctx.Value(identityKey{}).(Identity)
	return id, ok && id.EmployeeID != "" && id.DeviceID != ""
}

func SessionID(ctx context.Context) string {
	id, ok := From(ctx)
	if !ok {
		return ""
	}
	session := "harness-v1/" + id.EmployeeID + "/" + id.DeviceID
	if id.Generation != "" {
		session += "/" + id.Generation
	}
	return session
}
