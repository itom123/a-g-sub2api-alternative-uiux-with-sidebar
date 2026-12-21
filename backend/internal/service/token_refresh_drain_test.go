//go:build unit

package service

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type drainRefreshCache struct {
	refreshAPICacheStub
	mu   sync.Mutex
	held bool
	down bool
}

func (c *drainRefreshCache) AcquireRefreshLock(context.Context, string, time.Duration) (bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.down {
		return false, errors.New("synthetic Redis unavailable")
	}
	if c.held {
		return false, nil
	}
	c.held = true
	return true, nil
}

func (c *drainRefreshCache) ReleaseRefreshLock(context.Context, string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.held = false
	return nil
}

type drainRefreshExecutor struct {
	refreshAPIExecutorStub
	entered chan struct{}
	release chan struct{}
	calls   atomic.Int32
}

func (e *drainRefreshExecutor) NeedsRefresh(account *Account, _ time.Duration) bool {
	return account.Credentials["access_token"] != "rotated"
}

func (e *drainRefreshExecutor) Refresh(ctx context.Context, _ *Account) (map[string]any, error) {
	e.calls.Add(1)
	if e.entered != nil {
		close(e.entered)
		<-e.release
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return map[string]any{"access_token": "rotated", "refresh_token": "rotated-refresh"}, nil
}

func TestTokenRefreshDrainPersistsRotationAndReusesExistingLock(t *testing.T) {
	for _, down := range []bool{false, true} {
		t.Run(map[bool]string{false: "lock-held-and-fresh-read", true: "Redis-down-existing-fail-open"}[down], func(t *testing.T) {
			account := &Account{ID: 42, Platform: PlatformGemini, Type: AccountTypeOAuth, Status: StatusActive, Credentials: map[string]any{"access_token": "old", "refresh_token": "old-refresh"}}
			repo := &refreshAPIAccountRepo{account: account}
			cache := &drainRefreshCache{down: down}
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			old := &TokenRefreshService{runCtx: ctx, runCancel: cancel, stopCh: make(chan struct{}), refreshAPI: NewOAuthRefreshAPI(repo, cache)}
			executor := &drainRefreshExecutor{entered: make(chan struct{}), release: make(chan struct{})}
			oldResult := make(chan error, 1)
			old.wg.Add(1)
			go func() {
				defer old.wg.Done()
				oldResult <- old.refreshWithRetry(ctx, account, executor, executor, time.Hour)
			}()
			<-executor.entered
			drained := make(chan struct{})
			go func() { old.Drain(); close(drained) }()
			<-old.stopCh
			require.NoError(t, ctx.Err(), "drain must not cancel an admitted token rotation")
			require.Len(t, old.PendingRefreshAccountHashes(), 1)
			select {
			case <-drained:
				t.Fatal("drain returned before credential persistence")
			default:
			}
			next := &drainRefreshExecutor{}
			successorAPI := NewOAuthRefreshAPI(repo, cache)
			result, err := successorAPI.RefreshIfNeeded(context.Background(), account, next, time.Hour)
			require.NoError(t, err)
			if down {
				require.True(t, result.Refreshed, "existing Redis-down path remains fail-open")
				require.EqualValues(t, 1, next.calls.Load())
			} else {
				require.True(t, result.LockHeld)
				require.Zero(t, next.calls.Load(), "successor must not rotate the same token twice")
			}
			close(executor.release)
			require.NoError(t, <-oldResult)
			<-drained
			require.Equal(t, "rotated-refresh", repo.account.Credentials["refresh_token"])
			require.Empty(t, old.PendingRefreshAccountHashes())
			result, err = successorAPI.RefreshIfNeeded(context.Background(), account, next, time.Hour)
			require.NoError(t, err)
			require.False(t, result.Refreshed, "DB reread must see the completed rotation")
			require.ErrorIs(t, old.refreshWithRetry(context.Background(), account, next, next, time.Hour), errRefreshSkipped)
			require.EqualValues(t, 1, executor.calls.Load())
			require.EqualValues(t, map[bool]int{false: 0, true: 1}[down], next.calls.Load())
		})
	}
}

func TestTokenRefreshImmediateStopStillCancels(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	s := &TokenRefreshService{runCtx: ctx, runCancel: cancel, stopCh: make(chan struct{})}
	s.wg.Add(1)
	go func() { defer s.wg.Done(); <-ctx.Done() }()
	s.Stop()
	require.ErrorIs(t, ctx.Err(), context.Canceled)
}

type drainAdmissionGate struct{ service *TokenRefreshService }

func (g drainAdmissionGate) acquire(context.Context) (func(), error) {
	g.service.stopOnce.Do(func() { close(g.service.stopCh) })
	return func() {}, nil
}

func TestTokenRefreshDrainStopsAdmissionAfterRateWait(t *testing.T) {
	for _, unified := range []bool{false, true} {
		account := &Account{ID: 7, Platform: PlatformGemini, Type: AccountTypeOAuth, Status: StatusActive, Credentials: map[string]any{"access_token": "old"}}
		repo := &refreshAPIAccountRepo{account: account}
		s := &TokenRefreshService{stopCh: make(chan struct{})}
		if unified {
			s.refreshAPI = NewOAuthRefreshAPI(repo, &drainRefreshCache{})
		}
		executor := &drainRefreshExecutor{}
		err := s.refreshWithRetryWithRateGate(context.Background(), account, executor, executor, time.Hour, drainAdmissionGate{s})
		require.ErrorIs(t, err, errRefreshSkipped)
		require.Zero(t, executor.calls.Load(), "stop during rate admission must prevent a new provider call")
	}
}
