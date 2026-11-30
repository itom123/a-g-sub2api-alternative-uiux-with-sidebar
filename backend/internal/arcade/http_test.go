package arcade

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestPublicScoresAndPersonalBests(t *testing.T) {
	store := miniredis.RunT(t)
	db := redis.NewClient(&redis.Options{Addr: store.Addr()})
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	board := Board{db, []byte("arcade-test"), func(c *gin.Context) (int64, bool) {
		switch c.GetHeader("Authorization") {
		case "test-account":
			return 81, true
		case "second-account":
			return 82, true
		default:
			return 0, false
		}
	}}
	r := gin.New()
	r.POST("/runs", board.Start)
	r.POST("/scores", board.Finish)
	r.PUT("/alias", board.SetAlias)
	r.GET("/rankings", board.Rankings)
	alice, bob := strings.Repeat("a", 32), strings.Repeat("b", 32)
	type result struct {
		Run     string
		Entries []entry
		Total   int
		Mine    *entry
		MyName  string `json:"my_name"`
		Aliases []string
	}
	request := func(method, path, guest string, body any, status int) result {
		t.Helper()
		data, err := json.Marshal(body)
		require.NoError(t, err)
		req := httptest.NewRequest(method, path, bytes.NewReader(data))
		req.Header.Set("X-Arcade-Player", guest)
		if strings.HasPrefix(guest, "account-") {
			req.Header.Set("Authorization", "test-account")
		}
		if guest == "second-account" {
			req.Header.Set("Authorization", "second-account")
		}
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		r.ServeHTTP(res, req)
		require.Equal(t, status, res.Code, res.Body.String())
		var envelope struct{ Data result }
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &envelope))
		if method == "GET" && status == 200 {
			var visible struct {
				Data struct {
					Entries []map[string]any
					Mine    map[string]any
				}
			}
			require.NoError(t, json.Unmarshal(res.Body.Bytes(), &visible))
			rows := visible.Data.Entries
			if visible.Data.Mine != nil {
				rows = append(rows, visible.Data.Mine)
			}
			for _, row := range rows {
				require.Len(t, row, 3)
				for _, allowed := range []string{"rank", "name", "score"} {
					require.Contains(t, row, allowed)
				}
			}
		}
		return envelope.Data
	}
	start := func(player string) string {
		t.Helper()
		return request("POST", "/runs", player, nil, 200).Run
	}
	age := func(token string) {
		t.Helper()
		value, err := store.Get(runKey(token))
		require.NoError(t, err)
		require.NoError(t, store.Set(runKey(token), strings.Split(value, "/")[0]+"/1000"))
		store.SetTTL(runKey(token), time.Hour)
	}
	score := func(token, moves, name string) map[string]any {
		return map[string]any{"run": token, "moves": moves, "name": name, "score": 9999999}
	}
	token := start(alice)
	ten := score(token, "L", "AAA")
	request("POST", "/scores", bob, ten, 400)
	request("POST", "/scores", alice, score(token, strings.Repeat("R", 100), "AAA"), 400)
	request("POST", "/scores", alice, score(token, "?", "AAA"), 400)
	age(token)
	fifty := score(token, "LLLLL", "AAA")
	request("POST", "/scores", alice, fifty, 200)
	request("POST", "/scores", alice, fifty, 200)
	request("POST", "/scores", alice, ten, 400)
	require.Positive(t, store.TTL(runKey(token)))
	require.Zero(t, store.TTL(bestKey))
	next := start(alice)
	request("POST", "/scores", alice, score(next, "R", "NEW"), 200)
	next = start(bob)
	age(next)
	request("POST", "/scores", bob, score(next, "RR", "BBB"), 200)
	public := request("GET", "/rankings", "", nil, 200)
	require.Nil(t, public.Mine)
	require.EqualValues(t, 2, public.Total)
	entries := public.Entries
	require.EqualValues(t, 50, entries[0].Score)
	require.Equal(t, "Anonymous", entries[0].Name)
	mine := request("GET", "/rankings?page=2", bob, nil, 200)
	require.Empty(t, mine.Entries)
	require.EqualValues(t, 2, mine.Mine.Rank)
	request("GET", "/rankings?page=0", "", nil, 400)
	// Two accounts may choose the same pseudonym. Alias changes and stale score
	// submissions affect neither account ownership nor the existing best.
	setName := func(who, alias string, status int) {
		t.Helper()
		request("PUT", "/alias", who, map[string]string{"alias": alias}, status)
	}
	const firstAccount = "account-first-browser"
	const otherDevice = "account-second-browser"
	const secondAccount = "second-account"
	require.Equal(t, "Anonymous", request("GET", "/rankings", firstAccount, nil, 200).MyName)
	setName(firstAccount, "Maze Moth", 200)
	require.Equal(t, "Maze Moth", request("GET", "/rankings", otherDevice, nil, 200).MyName)
	setName(secondAccount, "Maze Moth", 200)
	for _, who := range []string{firstAccount, secondAccount} {
		token := start(who)
		age(token)
		request("POST", "/scores", who, score(token, "RRR", "private@example.test"), 200)
	}
	public = request("GET", "/rankings", "", nil, 200)
	require.Equal(t, 4, public.Total)
	matching := 0
	for _, row := range public.Entries {
		if row.Name == "Maze Moth" {
			matching++
		}
	}
	require.Equal(t, 2, matching)
	mineFirst := request("GET", "/rankings", otherDevice, nil, 200).Mine
	mineSecond := request("GET", "/rankings", secondAccount, nil, 200).Mine
	require.NotEqual(t, mineFirst.Rank, mineSecond.Rank)
	setName(firstAccount, "private@example.test", 400)
	setName(firstAccount, "", 200)
	anonymous := request("GET", "/rankings", otherDevice, nil, 200)
	require.Equal(t, "Anonymous", anonymous.Mine.Name)
	require.Equal(t, mineFirst.Score, anonymous.Mine.Score)
	require.Equal(t, mineFirst.Rank, anonymous.Mine.Rank)
	require.Equal(t, "Maze Moth", request("GET", "/rankings", secondAccount, nil, 200).Mine.Name)
	public = request("GET", "/rankings", "", nil, 200)
	require.Equal(t, "Anonymous", public.Entries[mineFirst.Rank-1].Name)
	require.Equal(t, "Anonymous", public.MyName)
	require.Nil(t, public.Mine)
	require.Contains(t, public.Aliases, "Maze Moth")

	// Scores that predate the privacy preference keep their rank. Old initials
	// and even a malformed alias in storage must never enter a public response.
	guestKey, err := store.Get(runKey(start(alice)))
	require.NoError(t, err)
	guestID := strings.Split(guestKey, "/")[0]
	store.HSet("arcade:{maze-v1}:names", guestID, "OLD")
	store.HSet(aliasesKey, guestID, "private@example.test")
	require.Equal(t, "Anonymous", request("GET", "/rankings", "", nil, 200).Entries[0].Name)
	setName(alice, "Dot Hopper", 200)
	require.Equal(t, "Dot Hopper", request("GET", "/rankings", "", nil, 200).Entries[0].Name)
}
