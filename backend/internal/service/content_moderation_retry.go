package service

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"
)

// A check that meets a rate limit or a short outage waits and runs again instead of being lost.
const (
	contentModerationRetryMaxAge   = 10 * time.Minute // from the request to the last try
	contentModerationRetryMaxCalls = 3                // rounds that reached the engine
	contentModerationRetryPause    = 10 * time.Second
	contentModerationRetryMaxBytes = 64 << 20 // text and images of all waiting checks
)

// ContentModerationLostCheckMessage is written once for each check that never got an answer. The ops alert
// metric counts it.
const ContentModerationLostCheckMessage = "content_moderation.check_lost"

var errNoModerationAPIKey = errors.New("no moderation api key available")

// moderationCallError keeps what the retry decision needs next to the error.
type moderationCallError struct {
	err    error
	status int
	called bool // false: every key was resting, the engine was not asked
}

func (e *moderationCallError) Error() string { return e.err.Error() }
func (e *moderationCallError) Unwrap() error { return e.err }

func (e *moderationCallError) retryable() bool {
	if !e.called {
		return true
	}
	switch {
	case e.status == http.StatusRequestTimeout, e.status == http.StatusTooManyRequests:
		return true
	case e.status >= 400 && e.status < 500:
		return false // the same request fails again, or the key is refused
	}
	return true
}

// retryLater puts a failed asynchronous check aside until a key can be used again. It reports false when the
// check is given up.
func (s *ContentModerationService) retryLater(cfg *ContentModerationConfig, task contentModerationTask, err error) bool {
	var call *moderationCallError
	if s == nil || !errors.As(err, &call) || !call.retryable() {
		return false
	}
	if call.called {
		task.calls++
	}
	now := time.Now()
	task.retryAt = s.nextModerationKeyAt(cfg, now)
	if task.calls >= contentModerationRetryMaxCalls || task.retryAt.Sub(task.enqueuedAt) > contentModerationRetryMaxAge {
		return false
	}
	queued, size := len(s.asyncQueueOf()), task.content.size()
	s.retryMu.Lock()
	defer s.retryMu.Unlock()
	if len(s.retryTasks)+queued >= queueDropThreshold(cfg) || s.retryBytes+size > contentModerationRetryMaxBytes {
		return false
	}
	s.retryTasks = append(s.retryTasks, task)
	s.retryBytes += size
	return true
}

func (in ContentModerationInput) size() int {
	size := len(in.Text)
	for _, image := range in.Images {
		size += len(image)
	}
	return size
}

// nextModerationKeyAt is when the first resting key is back, or a short pause from now if one can be used.
func (s *ContentModerationService) nextModerationKeyAt(cfg *ContentModerationConfig, now time.Time) time.Time {
	soonest := now.Add(contentModerationRetryPause)
	var first time.Time
	s.keyHealthMu.Lock()
	defer s.keyHealthMu.Unlock()
	for _, key := range cfg.apiKeys() {
		state := s.keyHealth[scopedModerationKeyHash(key, cfg.Engine)]
		if state == nil || !state.FrozenUntil.After(now) {
			return soonest
		}
		if first.IsZero() || state.FrozenUntil.Before(first) {
			first = state.FrozenUntil
		}
	}
	if first.IsZero() {
		return soonest
	}
	return first
}

func (s *ContentModerationService) takeDueRetry(now time.Time) (contentModerationTask, bool) {
	s.retryMu.Lock()
	defer s.retryMu.Unlock()
	for i, task := range s.retryTasks {
		if task.retryAt.After(now) {
			continue
		}
		last := len(s.retryTasks) - 1
		copy(s.retryTasks[i:], s.retryTasks[i+1:])
		s.retryTasks[last] = contentModerationTask{}
		s.retryTasks = s.retryTasks[:last]
		s.retryBytes -= task.content.size()
		return task, true
	}
	return contentModerationTask{}, false
}

func (s *ContentModerationService) waitingRetries() int {
	s.retryMu.Lock()
	defer s.retryMu.Unlock()
	return len(s.retryTasks)
}

// countUnfinishedChecks counts what a stop leaves unchecked. It raises no alert: every release stops the service.
func (s *ContentModerationService) countUnfinishedChecks() {
	left := s.waitingRetries()
	if snapshot := s.runtimeSnapshot.Load(); snapshot != nil && snapshot.config.Mode == ContentModerationModeObserve {
		left += len(s.asyncQueueOf())
	}
	s.countDaily(contentModerationDailyLost, int64(left))
}

// recordLostCheck notes a request that went through without its check.
func (s *ContentModerationService) recordLostCheck(input ContentModerationCheckInput, reason string, err error) {
	if errors.Is(err, context.Canceled) {
		return // the caller left; nothing went through
	}
	s.countDaily(contentModerationDailyLost, 1)
	slog.Warn(ContentModerationLostCheckMessage,
		"reason", reason,
		"user_id", input.UserID,
		"api_key_id", input.APIKeyID,
		"endpoint", input.Endpoint,
		"error", err)
}
