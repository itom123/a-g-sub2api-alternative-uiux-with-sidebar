package repository

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

const contentModerationFlaggedHashSetKey = "content_moderation:flagged_hashes"

type contentModerationHashCache struct {
	rdb *redis.Client
}

func NewContentModerationHashCache(rdb *redis.Client) service.ContentModerationHashCache {
	return &contentModerationHashCache{rdb: rdb}
}

func (c *contentModerationHashCache) RecordFlaggedInputHash(ctx context.Context, inputHash string) error {
	inputHash = strings.TrimSpace(inputHash)
	if c == nil || c.rdb == nil || inputHash == "" {
		return nil
	}
	return c.rdb.SAdd(ctx, contentModerationFlaggedHashSetKey, inputHash).Err()
}

func (c *contentModerationHashCache) HasFlaggedInputHash(ctx context.Context, inputHash string) (bool, error) {
	inputHash = strings.TrimSpace(inputHash)
	if c == nil || c.rdb == nil || inputHash == "" {
		return false, nil
	}
	return c.rdb.SIsMember(ctx, contentModerationFlaggedHashSetKey, inputHash).Result()
}

func (c *contentModerationHashCache) DeleteFlaggedInputHash(ctx context.Context, inputHash string) (bool, error) {
	inputHash = strings.TrimSpace(inputHash)
	if c == nil || c.rdb == nil || inputHash == "" {
		return false, nil
	}
	deleted, err := c.rdb.SRem(ctx, contentModerationFlaggedHashSetKey, inputHash).Result()
	if err != nil {
		return false, err
	}
	return deleted > 0, nil
}

func (c *contentModerationHashCache) ClearFlaggedInputHashes(ctx context.Context) (int64, error) {
	if c == nil || c.rdb == nil {
		return 0, nil
	}
	deleted, err := c.rdb.SCard(ctx, contentModerationFlaggedHashSetKey).Result()
	if err != nil {
		return 0, err
	}
	if deleted == 0 {
		return 0, nil
	}
	if err := c.rdb.Del(ctx, contentModerationFlaggedHashSetKey).Err(); err != nil {
		return 0, err
	}
	return deleted, nil
}

func (c *contentModerationHashCache) CountFlaggedInputHashes(ctx context.Context) (int64, error) {
	if c == nil || c.rdb == nil {
		return 0, nil
	}
	return c.rdb.SCard(ctx, contentModerationFlaggedHashSetKey).Result()
}

const (
	contentModerationDailyKeyPrefix = "content_moderation:daily:"
	contentModerationDailyKeep      = 40 * 24 * time.Hour
)

func (c *contentModerationHashCache) AddDailyCounts(ctx context.Context, day string, counts map[string]int64) error {
	if c == nil || c.rdb == nil || day == "" || len(counts) == 0 {
		return nil
	}
	key := contentModerationDailyKeyPrefix + day
	_, err := c.rdb.TxPipelined(ctx, func(pipe redis.Pipeliner) error {
		for field, n := range counts {
			pipe.HIncrBy(ctx, key, field, n)
		}
		pipe.Expire(ctx, key, contentModerationDailyKeep)
		return nil
	})
	return err
}

func (c *contentModerationHashCache) ListDailyCounts(ctx context.Context, days []string) (map[string]map[string]int64, error) {
	out := make(map[string]map[string]int64, len(days))
	if c == nil || c.rdb == nil || len(days) == 0 {
		return out, nil
	}
	reads := make(map[string]*redis.MapStringStringCmd, len(days))
	if _, err := c.rdb.Pipelined(ctx, func(pipe redis.Pipeliner) error {
		for _, day := range days {
			reads[day] = pipe.HGetAll(ctx, contentModerationDailyKeyPrefix+day)
		}
		return nil
	}); err != nil {
		return nil, err
	}
	for day, read := range reads {
		fields := make(map[string]int64, len(read.Val()))
		for field, value := range read.Val() {
			if n, err := strconv.ParseInt(value, 10, 64); err == nil {
				fields[field] = n
			}
		}
		out[day] = fields
	}
	return out, nil
}
