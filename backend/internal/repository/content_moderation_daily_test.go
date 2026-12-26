package repository

import (
	"context"
	"regexp"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestContentModerationDailyCounts_AddUpAndExpire(t *testing.T) {
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	t.Cleanup(func() { _ = client.Close() })
	cache := NewContentModerationHashCache(client)
	ctx := context.Background()

	require.NoError(t, cache.AddDailyCounts(ctx, "2026-12-25", map[string]int64{"checked": 2, "score:3:violence": 1}))
	require.NoError(t, cache.AddDailyCounts(ctx, "2026-12-25", map[string]int64{"checked": 3}))
	got, err := cache.ListDailyCounts(ctx, []string{"2026-12-25", "2026-12-24"})
	require.NoError(t, err)
	require.Equal(t, map[string]int64{"checked": 5, "score:3:violence": 1}, got["2026-12-25"])
	require.Empty(t, got["2026-12-24"])
	require.Equal(t, contentModerationDailyKeep, server.TTL(contentModerationDailyKeyPrefix+"2026-12-25"))
}

func TestContentModerationRepositoryCountUpstreamRefusals(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	since := time.Now().Add(-24 * time.Hour)
	mock.ExpectQuery(regexp.QuoteMeta("AND action IN ('cyber_policy', 'claude_safeguard')\n  AND mode <> 'cyber_log_only'")).
		WithArgs(int64(7), since).
		WillReturnRows(sqlmock.NewRows([]string{"refusals", "notices"}).AddRow(3, 1))
	refusals, notices, err := NewContentModerationRepository(db).CountUpstreamRefusals(context.Background(), 7, since)
	require.NoError(t, err)
	require.Equal(t, []int{3, 1}, []int{refusals, notices})
	require.NoError(t, mock.ExpectationsWereMet())
}
