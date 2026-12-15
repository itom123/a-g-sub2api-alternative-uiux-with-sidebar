// Package harnessidentity carries only gateway-verified attribution. It contains
// no credentials or financial/account objects and never reads client headers.
package harnessidentity

import "context"

type identityKey struct{}

type Identity struct {
	EmployeeID string
	DeviceID   string
	Images     bool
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
	return "harness-v1/" + id.EmployeeID + "/" + id.DeviceID
}
