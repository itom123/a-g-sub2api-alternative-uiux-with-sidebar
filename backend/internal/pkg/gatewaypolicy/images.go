// Package gatewaypolicy carries verified request restrictions; client headers
// cannot create or widen these context values.
package gatewaypolicy

import "context"

type imagesKey struct{}

func WithImages(ctx context.Context, allow bool) context.Context {
	return context.WithValue(ctx, imagesKey{}, allow)
}
func Images(ctx context.Context) (bool, bool) {
	allow, scoped := ctx.Value(imagesKey{}).(bool)
	return allow, scoped
}
