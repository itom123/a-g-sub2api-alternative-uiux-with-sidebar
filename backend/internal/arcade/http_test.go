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
	board := Board{db, []byte("arcade-test"), func(c *gin.Context) (int64, bool) { return 81, c.GetHeader("Authorization") == "test-account" }}
	r := gin.New()
	r.POST("/runs", board.Start)
	r.POST("/scores", board.Finish)
	r.GET("/rankings", board.Rankings)
	alice, bob := strings.Repeat("a", 32), strings.Repeat("b", 32)
	type result struct {
		Run     string
		Entries []entry
		Total   int
		Mine    *entry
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
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		r.ServeHTTP(res, req)
		require.Equal(t, status, res.Code, res.Body.String())
		var envelope struct{ Data result }
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &envelope))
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
	require.Equal(t, "AAA", entries[0].Name)
	mine := request("GET", "/rankings?page=2", bob, nil, 200)
	require.Empty(t, mine.Entries)
	require.EqualValues(t, 2, mine.Mine.Rank)
	request("GET", "/rankings?page=0", "", nil, 400)
	accountRun := start("account-first-browser")
	request("POST", "/scores", "account-first-browser", score(accountRun, "R", "USR"), 200)
	otherBrowser := request("GET", "/rankings", "account-second-browser", nil, 200)
	require.NotNil(t, otherBrowser.Mine)
	require.Equal(t, "USR", otherBrowser.Mine.Name)
}
