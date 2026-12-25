package routes

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// The private sampler writes a new file atomically each minute. A page view
// must never initiate network probes or expose the sampler's configuration.
// A round is one slot of five minutes, oldest first, checked from more than one
// network. How many there are stays in the file: a reader learns how a round
// went, never a count (owner, 25 December 2026).
type apiStatusFile struct {
	CheckedAt int64                      `json:"checked_at"`
	Rounds    map[string][]apiStatusTake `json:"rounds"`
}

type apiStatusTake struct {
	At int64 `json:"at"` // when it was checked, or the start of the slot without a check
	OK int   `json:"ok"` // networks that got the healthy answer
	Of int   `json:"of"` // networks that asked
	MS int   `json:"ms"` // average time of the healthy answers
}

type apiStatusRound struct {
	At    int64  `json:"at"`
	State string `json:"state"` // pass, part, fail or unknown
	MS    int    `json:"ms,omitempty"`
}

type apiStatusSnapshot struct {
	CheckedAt int64                       `json:"checked_at"`
	Rounds    map[string][]apiStatusRound `json:"rounds"`
}

func (take apiStatusTake) state() string {
	switch {
	case take.Of == 0:
		return "unknown"
	case take.OK == take.Of:
		return "pass"
	case take.OK == 0:
		return "fail"
	}
	return "part"
}

const (
	apiStatusRounds = 12
	apiStatusSlot   = 300
	apiStatusMaxAge = 720 // two rounds and the time to collect them
)

func userAPIStatus(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	var snapshot *apiStatusSnapshot
	if home, err := os.UserHomeDir(); err == nil {
		snapshot = readAPIStatus(filepath.Join(home, ".local", "share", "ag-status", "rounds.json"), time.Now())
	}
	response.Success(c, snapshot)
}

func readAPIStatus(path string, now time.Time) *apiStatusSnapshot {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	const limit = 8192
	raw, err := io.ReadAll(io.LimitReader(f, limit+1))
	closeErr := f.Close()
	var s apiStatusFile
	if err != nil || closeErr != nil || len(raw) > limit || json.Unmarshal(raw, &s) != nil {
		return nil
	}
	// The sampler omits both switchable codes during an unverified transition.
	// Reject a snapshot with two active targets or any unexpected identifier.
	_, us := s.Rounds["US"]
	_, nl := s.Rounds["NL"]
	if (us && nl) || s.Rounds["SG"] == nil || s.Rounds["JP"] == nil {
		return nil
	}
	if age := now.Unix() - s.CheckedAt; age < 0 || age >= apiStatusMaxAge {
		return nil
	}
	out := &apiStatusSnapshot{CheckedAt: s.CheckedAt, Rounds: map[string][]apiStatusRound{}}
	for code, rounds := range s.Rounds {
		switch code {
		case "US", "NL", "SG", "JP":
		default:
			return nil
		}
		if len(rounds) != apiStatusRounds {
			return nil
		}
		first := rounds[0].At / apiStatusSlot
		for i, round := range rounds {
			if round.At/apiStatusSlot != first+int64(i) || round.OK < 0 || round.OK > round.Of || round.MS < 0 || round.MS > 60000 {
				return nil
			}
			out.Rounds[code] = append(out.Rounds[code], apiStatusRound{At: round.At, State: round.state(), MS: round.MS})
		}
	}
	return out
}
