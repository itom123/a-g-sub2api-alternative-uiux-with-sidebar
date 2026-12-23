package routes

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// The private sampler writes a new file atomically each minute. A page view
// must never initiate network probes or expose the sampler's configuration.
type apiStatusSnapshot struct {
	CheckedAt int64    `json:"checked_at"`
	Checks    []string `json:"checks"`
}

func userAPIStatus(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	var snapshot *apiStatusSnapshot
	if home, err := os.UserHomeDir(); err == nil {
		snapshot = readAPIStatus(filepath.Join(home, ".local", "share", "ag-status", "checks.json"), time.Now())
	}
	response.Success(c, snapshot)
}

func readAPIStatus(path string, now time.Time) *apiStatusSnapshot {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()

	const limit = 1024
	raw, err := io.ReadAll(io.LimitReader(f, limit+1))
	var s apiStatusSnapshot
	if err != nil || len(raw) > limit || json.Unmarshal(raw, &s) != nil || len(s.Checks) != 4 {
		return nil
	}
	if age := now.Unix() - s.CheckedAt; age < 0 || age >= 150 {
		return nil
	}
	// One minute per character, oldest first. Only publish the three
	// possible outcomes (pass, failed check, missing) and the sample time.
	for _, row := range s.Checks {
		if len(row) != 60 || strings.Trim(row, "10-") != "" {
			return nil
		}
	}
	return &s
}
