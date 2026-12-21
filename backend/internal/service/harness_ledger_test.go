//go:build unit

package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/stretchr/testify/require"
)

func TestHarnessLedgerRejectsAdminReassignmentAndUsageReset(t *testing.T) {
	key := &APIKey{ID: 72, Status: harnessidentity.LedgerStatus, Key: harnessidentity.LedgerKey("member"), Usage7d: 5}
	admin := &adminServiceImpl{apiKeyRepo: &apiKeyRepoStubForGroupUpdate{key: key}}
	for _, target := range []int64{0, 32} {
		_, err := admin.AdminUpdateAPIKeyGroupID(t.Context(), key.ID, &target)
		require.ErrorIs(t, err, ErrInsufficientPerms)
	}
	_, err := admin.AdminResetAPIKeyRateLimitUsage(t.Context(), key.ID)
	require.ErrorIs(t, err, ErrInsufficientPerms)
	require.Equal(t, 5.0, key.Usage7d)
}

func TestHarnessLedgerCannotAuthenticateAsAnOrdinaryBearer(t *testing.T) {
	ref := harnessidentity.LedgerKey("employee")
	stored := &APIKey{ID: 72, Status: harnessidentity.LedgerStatus, Key: ref}
	calls := 0
	repo := &authRepoStub{getByKeyForAuth: func(context.Context, string) (*APIKey, error) {
		calls++
		return stored, nil
	}}
	svc := &APIKeyService{apiKeyRepo: repo}
	legacy := harnessidentity.With(t.Context(), "employee", "device")
	signed := harnessidentity.WithDeviceKey(legacy, "generation", 72)
	for _, ctx := range []context.Context{t.Context(), legacy, harnessidentity.WithDeviceKey(
		harnessidentity.With(t.Context(), "another", "device"), "generation", 72)} {
		_, err := svc.GetByKey(ctx, ref)
		require.ErrorIs(t, err, ErrAPIKeyNotFound)
	}
	require.Zero(t, calls)
	for range 2 {
		key, err := svc.GetByKey(signed, ref)
		require.NoError(t, err)
		require.True(t, key.IsActive())
		require.False(t, stored.IsActive())
		usage := postUsageBillingParams{APIKey: key, APIKeyService: svc, Cost: &CostBreakdown{ActualCost: 1}}
		require.True(t, usage.shouldDeductAPIKeyQuota())
		require.True(t, usage.shouldUpdateRateLimits())
		usage.APIKey = &APIKey{Status: StatusActive}
		require.False(t, usage.shouldDeductAPIKeyQuota())
		require.False(t, usage.shouldUpdateRateLimits())
	}
	require.Equal(t, 2, calls)
	_, err := svc.GetByKey(harnessidentity.WithDeviceKey(legacy, "generation", 73), ref)
	require.ErrorIs(t, err, ErrAPIKeyNotFound)
	_, err = svc.GetByKey(t.Context(), ref)
	require.ErrorIs(t, err, ErrAPIKeyNotFound)
}
