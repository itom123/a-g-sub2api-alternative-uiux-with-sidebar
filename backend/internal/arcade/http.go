package arcade

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	runTTL   = 24 * time.Hour
	bestKey  = "arcade:{maze-v1}:best"
	namesKey = "arcade:{maze-v1}:names"
	pageSize = 10
)

var initialsPattern = regexp.MustCompile("^[A-Z0-9]{1,3}$")

type Board struct {
	Redis       *redis.Client
	IdentityKey []byte
	AccountID   func(*gin.Context) (int64, bool)
}

type entry struct {
	Rank  int64  `json:"rank"`
	Name  string `json:"name"`
	Tag   string `json:"tag"`
	Score int    `json:"score"`
}

// Only an opaque arcade pseudonym is stored. Account identifiers and the guest's
// private browser identifier are never returned on the public board.
func (b Board) player(c *gin.Context) string {
	id, ok := b.AccountID(c)
	private := "account:" + strconv.FormatInt(id, 10)
	if !ok {
		guest := c.GetHeader("X-Arcade-Player")
		if len(guest) != 32 {
			return ""
		}
		if _, err := hex.DecodeString(guest); err != nil {
			return ""
		}
		private = "guest:" + guest
	}
	mac := hmac.New(sha256.New, b.IdentityKey)
	_, _ = mac.Write([]byte("arcade/player/v1/" + private))
	return hex.EncodeToString(mac.Sum(nil)[:16])
}

func (b Board) Start(c *gin.Context) {
	player := b.player(c)
	if player == "" {
		response.BadRequest(c, "Missing player")
		return
	}
	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		unavailable(c)
		return
	}
	token := hex.EncodeToString(nonce[:])
	record := fmt.Sprintf("%s/%d", player, time.Now().UnixMilli())
	if err := b.Redis.Set(c.Request.Context(), runKey(token), record, runTTL).Err(); err != nil {
		unavailable(c)
		return
	}
	response.Success(c, gin.H{"run": token})
}
func runKey(token string) string { return "arcade:{maze-v1}:run:" + token }
func unavailable(c *gin.Context) {
	response.Error(c, http.StatusServiceUnavailable, "Arcade unavailable")
}

// Commit the best score and its display name together, then retain a receipt
// so a retry after a dropped response cannot post the same run twice.
var finishRun = redis.NewScript(`
local current = redis.call('GET', KEYS[1])
if current == ARGV[2] then return 1 end
if current ~= ARGV[1] then return 0 end
local best = redis.call('ZSCORE', KEYS[2], ARGV[3])
if not best or tonumber(ARGV[4]) >= tonumber(best) then
  redis.call('ZADD', KEYS[2], ARGV[4], ARGV[3])
  redis.call('HSET', KEYS[3], ARGV[3], ARGV[5])
end
redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
return 1
`)

func (b Board) Finish(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	var input struct {
		Run   string `json:"run"`
		Moves string `json:"moves"`
		Name  string `json:"name"`
	}
	player := b.player(c)
	if c.ShouldBindJSON(&input) != nil || len(input.Run) != 32 || player == "" || !initialsPattern.MatchString(input.Name) {
		response.BadRequest(c, "Invalid run or initials")
		return
	}
	if _, err := hex.DecodeString(input.Run); err != nil {
		response.BadRequest(c, "Invalid run")
		return
	}
	ctx := c.Request.Context()
	key := runKey(input.Run)
	record, err := b.Redis.Get(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		response.BadRequest(c, "Run expired")
		return
	}
	if err != nil {
		unavailable(c)
		return
	}
	digest := sha256.Sum256([]byte(input.Name + "/" + input.Moves))
	receipt := fmt.Sprintf("%s/done/%x", player, digest)
	if record == receipt {
		response.Success(c, gin.H{"saved": true})
		return
	}
	prefix := player + "/"
	if len(record) <= len(prefix) || record[:len(prefix)] != prefix {
		response.BadRequest(c, "Run unavailable")
		return
	}
	start, err := strconv.ParseInt(record[len(prefix):], 10, 64)
	if err != nil || int64(len(input.Moves)*course.TickMS) > time.Now().UnixMilli()-start+int64(course.TickMS) {
		response.BadRequest(c, "Invalid run timing")
		return
	}
	score, err := replay(input.Moves)
	if err != nil {
		response.BadRequest(c, "Invalid replay")
		return
	}
	saved, err := finishRun.Run(ctx, b.Redis, []string{key, bestKey, namesKey}, record, receipt, player, score, input.Name).Int()
	if err != nil {
		unavailable(c)
		return
	}
	if saved != 1 {
		response.BadRequest(c, "Run unavailable")
		return
	}
	response.Success(c, gin.H{"saved": true})
}

func (b Board) Rankings(c *gin.Context) {
	page, err := strconv.ParseInt(c.DefaultQuery("page", "1"), 10, 32)
	if err != nil || page < 1 {
		response.BadRequest(c, "Invalid page")
		return
	}
	offset := (page - 1) * pageSize
	ctx := c.Request.Context()
	player := b.player(c)
	pipe := b.Redis.TxPipeline()
	total := pipe.ZCard(ctx, bestKey)
	top := pipe.ZRevRangeWithScores(ctx, bestKey, offset, offset+pageSize-1)
	personal := pipe.ZRevRank(ctx, bestKey, player)
	best := pipe.ZScore(ctx, bestKey, player)
	_, err = pipe.Exec(ctx)
	if err != nil && !errors.Is(err, redis.Nil) {
		unavailable(c)
		return
	}
	rows := make([]entry, 0, len(top.Val()))
	ids := make([]string, 0, len(top.Val())+1)
	for i, z := range top.Val() {
		id, ok := z.Member.(string)
		if !ok || len(id) < 8 {
			unavailable(c)
			return
		}
		ids = append(ids, id)
		rows = append(rows, entry{Rank: offset + int64(i) + 1, Tag: id[:8], Score: int(z.Score)})
	}
	var me *entry
	if personal.Err() == nil {
		me = &entry{Rank: personal.Val() + 1, Tag: player[:8], Score: int(best.Val())}
		ids = append(ids, player)
	}
	if len(ids) > 0 {
		names, err := b.names(ctx, ids)
		if err != nil {
			unavailable(c)
			return
		}
		for i := range rows {
			rows[i].Name = names[i]
		}
		if me != nil {
			me.Name = names[len(names)-1]
		}
	}
	response.Success(c, gin.H{"entries": rows, "total": total.Val(), "mine": me})
}
func (b Board) names(ctx context.Context, ids []string) ([]string, error) {
	values, err := b.Redis.HMGet(ctx, namesKey, ids...).Result()
	if err != nil {
		return nil, err
	}
	names := make([]string, len(values))
	for i, v := range values {
		names[i], _ = v.(string)
	}
	return names, nil
}
