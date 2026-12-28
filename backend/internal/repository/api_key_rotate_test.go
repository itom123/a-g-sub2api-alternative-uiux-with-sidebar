package repository

import (
	"context"
	"crypto/sha256"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestAPIKeyRotationPreservesHistoryAndRevokesCachedCredential(t *testing.T) {
	ctx := context.Background()
	repo, client := newAPIKeyRepoSQLite(t)
	owner := mustCreateAPIKeyRepoUser(t, ctx, client, "rotate@example.test")
	group := client.Group.Create().SetName("rotation").SetPlatform(service.PlatformOpenAI).SaveX(ctx)
	started := time.Now().UTC().Truncate(time.Second)
	key := client.APIKey.Create().SetUserID(owner.ID).SetGroupID(group.ID).
		SetName("primary").SetKey("fixture-original").SetStatus(service.StatusActive).
		SetQuota(100).SetQuotaUsed(37).SetRateLimit5h(12).SetUsage5h(4).SetWindow5hStart(started).
		SetIPWhitelist([]string{"192.0.2.1"}).SetExpiresAt(started.Add(24 * time.Hour)).SaveX(ctx)
	account := mustCreateAPIKeyRepoAccount(t, ctx, client, "rotation")
	mustCreateAPIKeyRepoUsageLog(t, ctx, client, owner.ID, key.ID, account, "before-rotation", started, nil)

	server := miniredis.RunT(t)
	redisClient := redis.NewClient(&redis.Options{Addr: server.Addr()})
	t.Cleanup(func() { _ = redisClient.Close() })
	cfg := &config.Config{APIKeyAuth: config.APIKeyAuthCacheConfig{L1Size: 100, L1TTLSeconds: 60, L2TTLSeconds: 300}}
	cfg.Default.APIKeyPrefix = "test-"
	svc := service.NewAPIKeyService(repo, nil, nil, nil, nil, NewAPIKeyCache(redisClient), cfg)
	_, err := svc.GetByKey(ctx, key.Key)
	require.NoError(t, err)
	version := fmt.Sprintf("%x", sha256.Sum256([]byte(key.Key)))
	require.True(t, server.Exists(apiKeyAuthCacheKey(version)))
	_, err = svc.Rotate(ctx, key.ID, owner.ID+1, version)
	require.ErrorIs(t, err, service.ErrAPIKeyNotFound)
	require.True(t, server.Exists(apiKeyAuthCacheKey(version)))

	rotated, err := svc.Rotate(ctx, key.ID, owner.ID, version)
	require.NoError(t, err)
	require.Regexp(t, "^test-[0-9a-f]{64}$", rotated.Key)
	require.False(t, server.Exists(apiKeyAuthCacheKey(version)))
	_, err = svc.GetByKey(ctx, key.Key)
	require.ErrorIs(t, err, service.ErrAPIKeyNotFound)
	current, err := svc.GetByKey(ctx, rotated.Key)
	require.NoError(t, err)
	require.Equal(t, key.ID, current.ID)
	require.Equal(t, key.GroupID, current.GroupID)

	// A replay and a writer that read the original row before rotation both lose.
	_, err = svc.Rotate(ctx, key.ID, owner.ID, version)
	require.ErrorIs(t, err, service.ErrAPIKeyChanged)
	stale := &service.APIKey{ID: key.ID, UserID: owner.ID, Key: "fixture-late"}
	err = repo.Update(ctx, stale, service.APIKeyUpdateFields{RotateFrom: key.Key})
	require.ErrorIs(t, err, service.ErrAPIKeyChanged)
	stored := client.APIKey.GetX(ctx, key.ID)
	require.Equal(t, rotated.Key, stored.Key)
	require.Equal(t, key.Name, stored.Name)
	require.Equal(t, key.Status, stored.Status)
	require.Equal(t, key.Quota, stored.Quota)
	require.Equal(t, key.QuotaUsed, stored.QuotaUsed)
	require.Equal(t, key.RateLimit5h, stored.RateLimit5h)
	require.Equal(t, key.Usage5h, stored.Usage5h)
	require.True(t, key.Window5hStart.Equal(*stored.Window5hStart))
	require.True(t, key.ExpiresAt.Equal(*stored.ExpiresAt))
	require.Equal(t, key.IPWhitelist, stored.IPWhitelist)
	require.Equal(t, stored.ID, client.UsageLog.Query().OnlyX(ctx).APIKeyID)
}

func TestAPIKeyRotationProtectsManagedKeysAndKeepsInactiveStatus(t *testing.T) {
	ctx := context.Background()
	repo, client := newAPIKeyRepoSQLite(t)
	owner := mustCreateAPIKeyRepoUser(t, ctx, client, "managed@example.test")
	svc := service.NewAPIKeyService(repo, nil, nil, nil, nil, nil, &config.Config{})
	group := client.Group.Create().SetName(service.OpenClawBillingGroupName).SaveX(ctx)
	for _, tc := range []struct {
		status    string
		groupID   *int64
		protected bool
	}{
		{harnessidentity.LedgerStatus, nil, true},
		{service.StatusActive, &group.ID, true},
		{"inactive", nil, false},
		{service.StatusAPIKeyQuotaExhausted, nil, false},
	} {
		key := client.APIKey.Create().SetUserID(owner.ID).SetName(tc.status).SetKey("fixture-" + tc.status).
			SetStatus(tc.status).SetNillableGroupID(tc.groupID).SaveX(ctx)
		version := fmt.Sprintf("%x", sha256.Sum256([]byte(key.Key)))
		_, err := svc.Rotate(ctx, key.ID, owner.ID, version)
		stored := client.APIKey.GetX(ctx, key.ID)
		require.Equal(t, tc.status, stored.Status)
		if tc.protected {
			require.ErrorIs(t, err, service.ErrAPIKeyNotFound)
			require.Equal(t, key.Key, stored.Key)
		} else {
			require.NoError(t, err)
			require.NotEqual(t, key.Key, stored.Key)
		}
	}
}
