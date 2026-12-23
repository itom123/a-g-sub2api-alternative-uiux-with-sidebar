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
	CheckedAt int64             `json:"checked_at"`
	Checks    map[string]string `json:"checks"`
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
	const limit = 1024
	raw, err := io.ReadAll(io.LimitReader(f, limit+1))
	closeErr := f.Close()
	var s apiStatusSnapshot
	if err != nil || closeErr != nil || len(raw) > limit || json.Unmarshal(raw, &s) != nil {
		return nil
	}
	// The sampler omits both switchable codes during an unverified transition.
	// Reject a snapshot with two active targets or any unexpected identifier.
	_, us := s.Checks["US"]
	_, nl := s.Checks["NL"]
	if (us && nl) || s.Checks["SG"] == "" || s.Checks["JP"] == "" {
		return nil
	}
	if age := now.Unix() - s.CheckedAt; age < 0 || age >= 150 {
		return nil
	}
	// One minute per character, oldest first. Only publish the three
	// possible outcomes (pass, failed check, missing) and the sample time.
	for code, row := range s.Checks {
		switch code {
		case "US", "NL", "SG", "JP":
		default:
			return nil
		}
		if len(row) != 60 || strings.Trim(row, "10-") != "" {
			return nil
		}
	}
	return &s
}
