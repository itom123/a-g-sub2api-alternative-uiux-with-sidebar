package middleware

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/gatewaypolicy"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestHarnessAndPersonalImageScopeCannotMutateCachedKey(t *testing.T) {
	key := &service.APIKey{Group: &service.Group{AllowImageGeneration: true}}
	require.Same(t, key, scopedImageKey(context.Background(), key))
	require.Same(t, key, scopedImageKey(gatewaypolicy.WithImages(context.Background(), true), key))
	limited := scopedImageKey(gatewaypolicy.WithImages(context.Background(), false), key)
	require.NotSame(t, key, limited)
	require.NotSame(t, key.Group, limited.Group)
	require.False(t, limited.Group.AllowImageGeneration)
	require.True(t, key.Group.AllowImageGeneration, "another employee or ordinary raw-key client retains its own policy")
}
