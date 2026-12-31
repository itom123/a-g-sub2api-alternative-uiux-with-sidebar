package modelcheck

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
)

// Books keeps the loaded fingerprint library and adopts verified updates.
type Books struct {
	store library.Store
	src   library.Source
	log   *slog.Logger

	loadOnce sync.Once
	mu       sync.RWMutex
	current  *library.Library
	err      error
	syncMu   sync.Mutex
}

// NewBooks prepares a library holder.
func NewBooks(store library.Store, src library.Source, log *slog.Logger) *Books {
	if log == nil {
		log = slog.Default()
	}
	return &Books{store: store, src: src, log: log}
}

// Current returns the newest usable library. The first load is shared by all readers.
func (b *Books) Current() (*library.Library, error) {
	b.loadOnce.Do(func() {
		current, err := b.store.Open()
		if err != nil {
			builtIn, builtInErr := library.BuiltIn()
			if builtInErr == nil {
				current, err = builtIn, nil
			} else {
				err = errors.Join(err, builtInErr)
			}
		}
		b.mu.Lock()
		b.current, b.err = current, err
		b.mu.Unlock()
	})
	b.mu.RLock()
	defer b.mu.RUnlock()
	return b.current, b.err
}

// SyncState is the caller-owned JSON state for one library check.
type SyncState struct {
	CheckedAt *time.Time `json:"checked_at"`
	Commit    string     `json:"commit"`
	Problem   string     `json:"problem,omitempty"`
}

// Sync looks for a new commit and adopts it only after every library check passes.
// The last state is passed by the caller so a refused commit is not fetched again.
func (b *Books) Sync(ctx context.Context, saved []library.Saved, last SyncState) (state SyncState, changed bool) {
	b.syncMu.Lock()
	defer b.syncMu.Unlock()

	state = last
	now := time.Now().UTC()
	state.CheckedAt = &now

	current, err := b.Current()
	if err != nil {
		state.Problem = syncProblem("the current fingerprint library cannot be read", err)
		b.warn(state.Problem)
		return state, false
	}
	latest, err := b.src.Latest(ctx)
	if err != nil {
		state.Problem = syncProblem("network unavailable", err)
		b.warn(state.Problem)
		return state, false
	}
	if latest == current.Info.Commit {
		state.Commit, state.Problem = latest, ""
		return state, false
	}
	if latest == last.Commit && (last.Problem == "" || strings.HasPrefix(last.Problem, "verification failed")) {
		state.Commit = latest
		return state, false
	}

	files, err := b.src.Fetch(ctx, latest)
	if err != nil {
		state.Commit = latest
		state.Problem = fetchProblem(err)
		b.warn(state.Problem)
		return state, false
	}
	if sha256Equal(files.Bank, current.Info.BankSHA256) && sha256Equal(files.Detector, current.Info.DetectorSHA256) {
		state.Commit, state.Problem = latest, ""
		return state, false
	}

	var report *library.Report
	var candidate *library.Library
	if err := guard(b.log, func() error { report, candidate = library.Verify(ctx, files, current, saved); return nil }); err != nil {
		state.Commit = latest
		state.Problem = syncProblem("verification failed", err)
		return state, false
	}
	if !report.OK || candidate == nil {
		state.Commit = latest
		state.Problem = reportProblem(report)
		b.warn(state.Problem)
		return state, false
	}
	adopted, err := b.store.Adopt(files, report)
	if err != nil {
		state.Commit = latest
		state.Problem = syncProblem("the verified library could not be saved", err)
		b.warn(state.Problem)
		return state, false
	}
	b.mu.Lock()
	b.current, b.err = adopted, nil
	b.mu.Unlock()
	state.Commit, state.Problem = latest, ""
	return state, true
}

func fetchProblem(err error) string {
	var networkErr net.Error
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) || errors.As(err, &networkErr) {
		return syncProblem("network unavailable", err)
	}
	return syncProblem("the new library could not be fetched", err)
}

func sha256Equal(data []byte, expected string) bool {
	if expected == "" {
		return false
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:]) == expected
}

func syncProblem(prefix string, err error) string {
	detail := ""
	if err != nil {
		detail = strings.TrimSpace(err.Error())
	}
	if detail == "" {
		return prefix
	}
	return trimProblem(fmt.Sprintf("%s: %s", prefix, detail))
}

func reportProblem(report *library.Report) string {
	if report == nil {
		return "verification failed"
	}
	var failed []string
	for _, check := range report.Checks {
		if !check.OK {
			if check.Detail == "" {
				failed = append(failed, check.Name)
			} else {
				failed = append(failed, check.Name+": "+check.Detail)
			}
		}
	}
	if len(failed) == 0 {
		return "verification failed"
	}
	return trimProblem("verification failed: " + strings.Join(failed, "; "))
}

func trimProblem(problem string) string {
	const maxProblem = 512
	problem = strings.TrimSpace(problem)
	if len(problem) <= maxProblem {
		return problem
	}
	return problem[:maxProblem-3] + "..."
}

func (b *Books) warn(problem string) {
	if b.log != nil {
		b.log.Warn("model check library sync failed", "problem", problem)
	}
}
