package routes

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// apiRounds is an hour of rounds that ends in the slot of now.
func apiRounds(now int64, change func([]apiStatusTake)) []apiStatusTake {
	rounds := make([]apiStatusTake, apiStatusRounds)
	last := now / apiStatusSlot * apiStatusSlot
	for i := range rounds {
		rounds[i] = apiStatusTake{At: last - int64(apiStatusRounds-1-i)*apiStatusSlot + 46, OK: 2, Of: 2, MS: 612}
	}
	if change != nil {
		change(rounds)
	}
	return rounds
}

func TestAPIStatusSnapshot(t *testing.T) {
	now := time.Unix(1700000100, 0)
	path := filepath.Join(t.TempDir(), "rounds.json")
	require.Nil(t, readAPIStatus(path, now))
	row := apiRounds(now.Unix(), nil)
	bad := func(change func([]apiStatusTake)) map[string][]apiStatusTake {
		return map[string][]apiStatusTake{"SG": row, "JP": apiRounds(now.Unix(), change)}
	}
	good := map[string][]apiStatusTake{"NL": row, "SG": row, "JP": row}
	for _, tc := range []struct {
		name   string
		age    int64
		rounds map[string][]apiStatusTake
		valid  bool
	}{
		{"fresh", 719, good, true},
		{"switched", 0, map[string][]apiStatusTake{"SG": row, "JP": row, "US": row}, true},
		{"transition", 0, map[string][]apiStatusTake{"SG": row, "JP": row}, true},
		{"one network failed, one round missing", 0, bad(func(r []apiStatusTake) { r[3].OK = 1; r[4].OK, r[4].Of, r[4].MS = 0, 0, 0 }), true},
		{"expired", 720, good, false},
		{"future", -1, good, false},
		{"both", 0, map[string][]apiStatusTake{"SG": row, "JP": row, "US": row, "NL": row}, false},
		{"extra", 0, map[string][]apiStatusTake{"SG": row, "JP": row, "private": row}, false},
		{"missing", 0, map[string][]apiStatusTake{"SG": row}, false},
		{"short", 0, map[string][]apiStatusTake{"SG": row, "JP": row[1:]}, false},
		{"more passed than asked", 0, bad(func(r []apiStatusTake) { r[0].OK = 3 }), false},
		{"out of order", 0, bad(func(r []apiStatusTake) { r[0], r[1] = r[1], r[0] }), false},
		{"slow beyond reason", 0, bad(func(r []apiStatusTake) { r[0].MS = 60001 }), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := apiStatusFile{CheckedAt: now.Unix() - tc.age, Rounds: tc.rounds}
			raw, err := json.Marshal(s)
			require.NoError(t, err)
			require.NoError(t, os.WriteFile(path, raw, 0600))
			if tc.valid {
				got := readAPIStatus(path, now)
				require.NotNil(t, got)
				require.Equal(t, s.CheckedAt, got.CheckedAt)
				require.Len(t, got.Rounds, len(tc.rounds))
			} else {
				require.Nil(t, readAPIStatus(path, now))
			}
		})
	}
	for _, raw := range []string{"{", strings.Repeat(" ", 8193)} {
		require.NoError(t, os.WriteFile(path, []byte(raw), 0600))
		require.Nil(t, readAPIStatus(path, now))
	}
}

func TestUserAPIStatusExposesOnlyRounds(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	dir := filepath.Join(home, ".local", "share", "ag-status")
	require.NoError(t, os.MkdirAll(dir, 0700))
	request := func() string {
		rec := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(rec)
		userAPIStatus(ctx)
		require.Equal(t, http.StatusOK, rec.Code)
		require.Equal(t, "private, no-store", rec.Header().Get("Cache-Control"))
		return rec.Body.String()
	}
	require.JSONEq(t, `{"code":0,"message":"success","data":null}`, request())
	now := time.Now().Unix()
	row := apiRounds(now, nil)
	raw, err := json.Marshal(map[string]any{"checked_at": now, "rounds": map[string]any{"US": row, "SG": row, "JP": row}, "debug": "never forward"})
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(dir, "rounds.json"), raw, 0600))
	var got struct {
		Data map[string]json.RawMessage `json:"data"`
	}
	body := request()
	require.NoError(t, json.Unmarshal([]byte(body), &got))
	require.Len(t, got.Data, 2)
	require.NotContains(t, body, "never forward")
}

// A reader learns how a round went and never from how many networks it was asked.
func TestAPIStatusNeverSaysHowManyNetworks(t *testing.T) {
	now := time.Unix(1700000100, 0)
	path := filepath.Join(t.TempDir(), "rounds.json")
	row := apiRounds(now.Unix(), func(r []apiStatusTake) {
		r[1].OK = 1
		r[2].OK, r[2].MS = 0, 0
		r[3].OK, r[3].Of, r[3].MS = 0, 0, 0
	})
	raw, err := json.Marshal(apiStatusFile{CheckedAt: now.Unix(), Rounds: map[string][]apiStatusTake{"SG": row, "JP": row}})
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(path, raw, 0600))
	got := readAPIStatus(path, now)
	states := make([]string, 4)
	for i := range states {
		states[i] = got.Rounds["SG"][i].State
	}
	require.Equal(t, []string{"pass", "part", "fail", "unknown"}, states)
	public, err := json.Marshal(got)
	require.NoError(t, err)
	require.NotContains(t, string(public), `"ok"`)
	require.NotContains(t, string(public), `"of"`)
}
