//go:build unit

package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/stretchr/testify/require"
)

func newRetryTestService(t *testing.T, answer http.HandlerFunc) (*ContentModerationService, *ContentModerationConfig, *contentModerationTestRepo, *contentModerationTestHashCache) {
	t.Helper()
	server := httptest.NewServer(answer)
	t.Cleanup(server.Close)
	cfg := defaultContentModerationConfig()
	cfg.Enabled, cfg.Mode, cfg.WorkerCount = true, ContentModerationModeObserve, 1
	cfg.BaseURL, cfg.APIKeys = server.URL, []string{"test"}
	raw, err := json.Marshal(cfg)
	require.NoError(t, err)
	repo, cache := &contentModerationTestRepo{}, &contentModerationTestHashCache{}
	svc := NewContentModerationService(&contentModerationTestSettingRepo{values: map[string]string{
		SettingKeyRiskControlEnabled: "true", SettingKeyContentModerationConfig: string(raw),
	}}, repo, cache, nil, nil, nil, nil, nil)
	t.Cleanup(svc.Stop)
	return svc, cfg, repo, cache
}

func checkOnce(t *testing.T, svc *ContentModerationService) {
	t.Helper()
	decision, err := svc.Check(context.Background(), ContentModerationCheckInput{
		UserID: 7, Protocol: ContentModerationProtocolOpenAIChat, Body: []byte(`{"messages":[{"role":"user","content":"hello"}]}`),
	})
	require.NoError(t, err)
	require.True(t, decision.Allowed)
}

func today(cache *contentModerationTestHashCache) map[string]int64 {
	days, _ := cache.ListDailyCounts(context.Background(), []string{timezone.Now().Format(time.DateOnly)})
	return days[timezone.Now().Format(time.DateOnly)]
}

func TestContentModerationRetry_RateLimitedCheckRunsAgain(t *testing.T) {
	var calls atomic.Int32
	svc, _, repo, cache := newRetryTestService(t, func(w http.ResponseWriter, _ *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		_, _ = w.Write([]byte(`{"results":[{"category_scores":{"violence":0.97,"hate":0.31}}]}`))
	})
	checkOnce(t, svc)
	require.Eventually(t, func() bool { return svc.waitingRetries() == 1 }, 3*time.Second, 5*time.Millisecond)
	require.EqualValues(t, 1, calls.Load(), "a resting key is not asked again")
	require.Zero(t, svc.asyncErrors.Load())

	svc.retryMu.Lock()
	wait := time.Until(svc.retryTasks[0].retryAt)
	require.Nil(t, svc.retryTasks[0].input.Body, "a waiting check does not hold the request")
	svc.retryTasks[0].retryAt = time.Now()
	svc.retryMu.Unlock()
	require.InDelta(t, time.Minute.Seconds(), wait.Seconds(), 3, "it waits until the key is back")
	svc.keyHealthMu.Lock()
	for _, state := range svc.keyHealth {
		state.FrozenUntil = time.Time{}
	}
	svc.keyHealthMu.Unlock()

	logs := requireLogsWithin(t, repo, 1)
	require.Equal(t, "violence", logs[0].HighestCategory)
	require.Zero(t, svc.waitingRetries())
	require.Zero(t, svc.retryBytes)
	svc.flushDailyCounts(context.Background())
	require.Equal(t, int64(1), today(cache)["checked"])
	require.Equal(t, int64(1), today(cache)["flagged"])
	require.Zero(t, today(cache)["lost"])
}

func requireLogsWithin(t *testing.T, repo *contentModerationTestRepo, want int) []ContentModerationLog {
	t.Helper()
	require.Eventually(t, func() bool { return len(repo.snapshotLogs()) == want }, 4*time.Second, 5*time.Millisecond)
	return repo.snapshotLogs()
}

func TestContentModerationRetry_RefusedKeyIsLostAtOnce(t *testing.T) {
	svc, _, _, cache := newRetryTestService(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) })
	checkOnce(t, svc)
	require.Eventually(t, func() bool { return svc.asyncErrors.Load() == 1 }, 3*time.Second, 5*time.Millisecond)
	require.Zero(t, svc.waitingRetries())
	svc.flushDailyCounts(context.Background())
	require.Equal(t, int64(1), today(cache)["lost"])
}

func TestContentModerationRetry_GivesUp(t *testing.T) {
	svc, cfg := &ContentModerationService{}, defaultContentModerationConfig()
	cfg.APIKeys = []string{"test"}
	limited := &moderationCallError{err: errNoModerationAPIKey, status: http.StatusTooManyRequests, called: true}
	resting := &moderationCallError{err: errNoModerationAPIKey}
	fresh := contentModerationTask{enqueuedAt: time.Now()}

	require.True(t, svc.retryLater(cfg, fresh, limited))
	require.True(t, svc.retryLater(cfg, fresh, resting))
	require.False(t, svc.retryLater(cfg, contentModerationTask{enqueuedAt: time.Now(), calls: contentModerationRetryMaxCalls - 1}, limited))
	require.False(t, svc.retryLater(cfg, contentModerationTask{enqueuedAt: time.Now().Add(-contentModerationRetryMaxAge)}, resting))
	require.False(t, svc.retryLater(cfg, fresh, context.Canceled))
	for status, again := range map[int]bool{400: false, 401: false, 403: false, 408: true, 429: true, 500: true, 503: true, 0: true} {
		require.Equal(t, again, (&moderationCallError{status: status, called: true}).retryable(), status)
	}

	big := contentModerationTask{enqueuedAt: time.Now(), content: ContentModerationInput{Images: []string{string(make([]byte, contentModerationRetryMaxBytes))}}}
	require.True(t, svc.retryLater(cfg, big, resting))
	require.False(t, svc.retryLater(cfg, contentModerationTask{enqueuedAt: time.Now(), content: ContentModerationInput{Text: "x"}}, resting), "waiting checks stay within their memory")
	cfg.QueueSize = 3
	require.False(t, svc.retryLater(cfg, fresh, resting), "and within the queue size")
}

func TestContentModerationDaily_CountsWithoutText(t *testing.T) {
	cache := &contentModerationTestHashCache{dailyErr: context.DeadlineExceeded}
	svc := &ContentModerationService{hashCache: cache}
	svc.countDailyCheck(map[string]float64{"violence": 0.8, "hate": 0.29}, false)
	svc.countDailyCheck(map[string]float64{"violence": 0.96}, true)
	svc.countDaily(contentModerationDailyRefused, 1)
	svc.flushDailyCounts(context.Background())
	require.Empty(t, cache.daily)

	cache.dailyErr = nil // nothing was lost while the store was away
	daily, scores := svc.dailyStatus(context.Background())
	require.Equal(t, []ContentModerationDailyCounts{{Date: timezone.Now().Format(time.DateOnly), Checked: 2, Flagged: 1, Refused: 1}}, daily)
	require.Equal(t, []ContentModerationScoreReach{{Category: "violence", Reached: []int64{2, 2, 2, 2, 1, 1}}}, scores)

	empty, none := (&ContentModerationService{}).dailyStatus(context.Background())
	require.NotNil(t, empty)
	require.NotNil(t, none)
}

func TestComputeRuleMetric_ContentAuditLost(t *testing.T) {
	end := time.Now()
	start := end.Add(-5 * time.Minute)
	var asked *OpsSystemLogFilter
	svc := &OpsAlertEvaluatorService{opsRepo: &opsRepoMock{ListSystemLogsFn: func(_ context.Context, filter *OpsSystemLogFilter) (*OpsSystemLogList, error) {
		asked = filter
		return &OpsSystemLogList{Total: 4}, nil
	}}}
	value, ok := svc.computeRuleMetric(context.Background(), &OpsAlertRule{MetricType: "content_audit_lost_count"}, nil, start, end, "", nil)
	require.True(t, ok)
	require.Equal(t, 4.0, value)
	require.Equal(t, ContentModerationLostCheckMessage, asked.Query)
	require.Equal(t, start, *asked.StartTime)
}
