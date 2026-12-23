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

func TestAPIStatusSnapshot(t *testing.T) {
	now := time.Unix(1700000000, 0)
	path := filepath.Join(t.TempDir(), "checks.json")
	require.Nil(t, readAPIStatus(path, now))
	row := strings.Repeat("10-", 20)
	good := map[string]string{"NL": row, "SG": row, "JP": row}
	for _, tc := range []struct {
		name   string
		age    int64
		checks map[string]string
		valid  bool
	}{
		{"fresh", 149, good, true},
		{"switched", 0, map[string]string{"SG": row, "JP": row, "US": row}, true},
		{"transition", 0, map[string]string{"SG": row, "JP": row}, true},
		{"expired", 150, good, false},
		{"future", -1, good, false},
		{"both", 0, map[string]string{"SG": row, "JP": row, "US": row, "NL": row}, false},
		{"extra", 0, map[string]string{"SG": row, "JP": row, "private": row}, false},
		{"missing", 0, map[string]string{"SG": row}, false},
		{"short", 0, map[string]string{"SG": row, "JP": "0"}, false},
		{"invalid", 0, map[string]string{"SG": row, "JP": row[1:] + "X"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := apiStatusSnapshot{CheckedAt: now.Unix() - tc.age, Checks: tc.checks}
			raw, err := json.Marshal(s)
			require.NoError(t, err)
			require.NoError(t, os.WriteFile(path, raw, 0600))
			if tc.valid {
				require.Equal(t, &s, readAPIStatus(path, now))
			} else {
				require.Nil(t, readAPIStatus(path, now))
			}
		})
	}
	for _, raw := range []string{"{", strings.Repeat(" ", 1025)} {
		require.NoError(t, os.WriteFile(path, []byte(raw), 0600))
		require.Nil(t, readAPIStatus(path, now))
	}
}

func TestUserAPIStatusExposesOnlyChecks(t *testing.T) {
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
	row := strings.Repeat("-", 59) + "1"
	input := map[string]any{
		"checked_at": time.Now().Unix(), "checks": map[string]string{"US": row, "SG": row, "JP": row},
		"debug": "never forward",
	}
	raw, err := json.Marshal(input)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(dir, "checks.json"), raw, 0600))
	delete(input, "debug")
	want, err := json.Marshal(map[string]any{"code": 0, "message": "success", "data": input})
	require.NoError(t, err)
	require.JSONEq(t, string(want), request())
}
