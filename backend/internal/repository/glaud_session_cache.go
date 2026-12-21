package repository

import (
	"context"
	"errors"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

type glaudSessions struct{ r *redis.Client }

func NewGlaudSessionCache(r *redis.Client) service.GlaudSessionCache { return &glaudSessions{r: r} }

var storeLoginCode = redis.NewScript(`
redis.call('HSET', KEYS[1], 'digest', ARGV[1], 'remaining', 5)
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1`)

var consumeLoginCode = redis.NewScript(`
local digest = redis.call('HGET', KEYS[1], 'digest')
if not digest then return 0 end
if digest == ARGV[1] then redis.call('DEL', KEYS[1]); return 1 end
if redis.call('HINCRBY', KEYS[1], 'remaining', -1) <= 0 then redis.call('DEL', KEYS[1]) end
return 0`)

var countAdminAttempts = redis.NewScript(`
local n = redis.call('INCR',KEYS[1])
if n == 1 then redis.call('EXPIRE',KEYS[1],300) end
return n`)

func (s *glaudSessions) StoreCode(ctx context.Context, key, digest string, ttl time.Duration) error {
	return storeLoginCode.Run(ctx, s.r, []string{key}, digest, int(ttl.Seconds())).Err()
}
func (s *glaudSessions) ConsumeCode(ctx context.Context, key, digest string) (bool, error) {
	n, err := consumeLoginCode.Run(ctx, s.r, []string{key}, digest).Int()
	return n == 1, err
}
func (s *glaudSessions) Claim(ctx context.Context, key string, ttl time.Duration) (bool, error) {
	return s.r.SetNX(ctx, key, 1, ttl).Result()
}
func (s *glaudSessions) Attempts(ctx context.Context, key string) (int, error) {
	return countAdminAttempts.Run(ctx, s.r, []string{key}).Int()
}
func (s *glaudSessions) Set(ctx context.Context, key, value string, ttl time.Duration) error {
	return s.r.Set(ctx, key, value, ttl).Err()
}
func (s *glaudSessions) Get(ctx context.Context, key string) (string, error) {
	value, err := s.r.Get(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		return "", nil
	}
	return value, err
}
func (s *glaudSessions) Consume(ctx context.Context, key string) (string, error) {
	value, err := s.r.GetDel(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		return "", nil
	}
	return value, err
}
