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
	"slices"
	"strconv"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	runTTL     = 24 * time.Hour
	bestKey    = "arcade:{maze-v1}:best"
	aliasesKey = "arcade:{maze-v1}:aliases"
	pageSize   = 10
)

// The selection is independent of account profile data. Only these names may
// enter a public response, including when reading older or malformed records.
var arcadeAliases = []string{
	"Bonus Byte", "Dot Hopper", "Echo Bat", "Ghost Pepper", "Ink Sprite",
	"Maze Moth", "Moon Bug", "Night Glider", "Pixel Phantom", "Tunnel Fox",
	"Warp Finch", "Zero Ghost",
}

func publicName(alias string) string {
	if slices.Contains(arcadeAliases, alias) {
		return alias
	}
	return "Anonymous"
}

type Board struct {
	Redis       *redis.Client
	IdentityKey []byte
	AccountID   func(*gin.Context) (int64, bool)
}

type entry struct {
	Rank  int64  `json:"rank"`
	Name  string `json:"name"`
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

// Alias changes apply to the existing score without changing its owner or rank.
func (b Board) SetAlias(c *gin.Context) {
	player := b.player(c)
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256)
	var input struct {
		Alias *string `json:"alias"`
	}
	if player == "" || c.ShouldBindJSON(&input) != nil || input.Alias == nil {
		response.BadRequest(c, "Invalid arcade alias")
		return
	}
	alias := *input.Alias
	ctx := c.Request.Context()
	var err error
	switch {
	case alias == "":
		err = b.Redis.HDel(ctx, aliasesKey, player).Err()
	case slices.Contains(arcadeAliases, alias):
		err = b.Redis.HSet(ctx, aliasesKey, player, alias).Err()
	default:
		response.BadRequest(c, "Choose an arcade alias from the list")
		return
	}
	if err != nil {
		unavailable(c)
		return
	}
	response.Success(c, gin.H{"name": publicName(alias)})
}

// Commit the best score and retain a receipt atomically. Replaying a cached
// run or retrying a score cannot overwrite the player's current privacy choice.
var finishRun = redis.NewScript(`
local current = redis.call('GET', KEYS[1])
if current == ARGV[2] then return 1 end
if current ~= ARGV[1] then return 0 end
local best = redis.call('ZSCORE', KEYS[2], ARGV[3])
if not best or tonumber(ARGV[4]) > tonumber(best) then
  redis.call('ZADD', KEYS[2], ARGV[4], ARGV[3])
end
redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
return 1
`)

func (b Board) Finish(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	var input struct {
		Run   string `json:"run"`
		Moves string `json:"moves"`
	}
	player := b.player(c)
	if c.ShouldBindJSON(&input) != nil || len(input.Run) != 32 || player == "" {
		response.BadRequest(c, "Invalid run")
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
	digest := sha256.Sum256([]byte(input.Moves))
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
	saved, err := finishRun.Run(ctx, b.Redis, []string{key, bestKey}, record, receipt, player, score).Int()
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
		if !ok {
			unavailable(c)
			return
		}
		ids = append(ids, id)
		rows = append(rows, entry{Rank: offset + int64(i) + 1, Score: int(z.Score)})
	}
	var me *entry
	if personal.Err() == nil {
		me = &entry{Rank: personal.Val() + 1, Score: int(best.Val())}
	}
	// A player can choose an alias before posting their first score.
	if player != "" {
		ids = append(ids, player)
	}
	myName := publicName("")
	if len(ids) > 0 {
		names, err := b.names(ctx, ids)
		if err != nil {
			unavailable(c)
			return
		}
		for i := range rows {
			rows[i].Name = names[i]
		}
		if player != "" {
			myName = names[len(names)-1]
		}
		if me != nil {
			me.Name = myName
		}
	}
	response.Success(c, gin.H{"entries": rows, "total": total.Val(), "mine": me, "my_name": myName, "aliases": arcadeAliases})
}
func (b Board) names(ctx context.Context, ids []string) ([]string, error) {
	values, err := b.Redis.HMGet(ctx, aliasesKey, ids...).Result()
	if err != nil {
		return nil, err
	}
	names := make([]string, len(values))
	for i, v := range values {
		alias, _ := v.(string)
		names[i] = publicName(alias)
	}
	return names, nil
}
