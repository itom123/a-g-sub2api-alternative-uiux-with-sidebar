//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

// The admin Usage speed snapshot against a known fixture: rates come from individual eligible requests (output tokens
// over the full duration, token requests only), percentiles are taken over those requests, requests without output, a
// duration, a token request type, or with image output do not count, and first-token time has its own sample count.
func TestUsageLog_GetUsagePerformance_KnownFixture(t *testing.T) {
	ctx := context.Background()
	tx := testEntTx(t)
	client := tx.Client()
	repo := newUsageLogRepositoryWithSQL(client, tx)

	alice := mustCreateUser(t, client, &service.User{Email: "perf-alice@test.com", Username: "alice"})
	bob := mustCreateUser(t, client, &service.User{Email: "perf-bob@test.com"})
	aliceKey := mustCreateApiKey(t, client, &service.APIKey{UserID: alice.ID, Key: "sk-perf-alice", Name: "a"})
	bobKey := mustCreateApiKey(t, client, &service.APIKey{UserID: bob.ID, Key: "sk-perf-bob", Name: "b"})
	account := mustCreateAccount(t, client, &service.Account{Name: "perf-account"})

	// A fixed past hour no other test writes to: the integration database is shared.
	base := time.Date(2001, 2, 3, 4, 0, 0, 0, time.UTC)
	intp := func(v int) *int { return &v }
	strp := func(v string) *string { return &v }
	create := func(userID, keyID int64, model string, upstream *string, output int, duration, firstToken *int, requestType service.RequestType, imageCount int, minute int) {
		t.Helper()
		_, err := repo.Create(ctx, &service.UsageLog{
			UserID: userID, APIKeyID: keyID, AccountID: account.ID,
			Model: model, RequestedModel: model, UpstreamModel: upstream,
			InputTokens: 10, OutputTokens: output, CacheReadTokens: 1000,
			TotalCost: 0.2, ActualCost: 0.1,
			DurationMs: duration, FirstTokenMs: firstToken,
			RequestType: requestType, ImageCount: imageCount,
			CreatedAt: base.Add(time.Duration(minute) * time.Minute),
		})
		require.NoError(t, err)
	}
	// Alice on perf-m1: 100 output tokens in 1, 2, 4 and 5 seconds → 100, 50, 25 and 20 tok/s. Cached input does not
	// enter the rate. First token reported on two of them (200 and 400 ms), absent on one, zero on one.
	create(alice.ID, aliceKey.ID, "perf-m1", strp("perf-up-1"), 100, intp(1000), intp(200), service.RequestTypeStream, 0, 1)
	create(alice.ID, aliceKey.ID, "perf-m1", strp("perf-up-1"), 100, intp(2000), intp(400), service.RequestTypeStream, 0, 2)
	create(alice.ID, aliceKey.ID, "perf-m1", strp("perf-up-1"), 100, intp(4000), nil, service.RequestTypeSync, 0, 3)
	create(alice.ID, aliceKey.ID, "perf-m1", strp("perf-up-1"), 100, intp(5000), intp(0), service.RequestTypeSync, 0, 4)
	// Bob on perf-m1: no output (a failure), and an image request — neither has a rate.
	create(bob.ID, bobKey.ID, "perf-m1", nil, 0, intp(1000), nil, service.RequestTypeSync, 0, 5)
	create(bob.ID, bobKey.ID, "perf-m1", nil, 50, intp(1000), nil, service.RequestTypeSync, 1, 6)
	// Bob on perf-m2: a live (non-token) request and a missing duration — counted as requests, never as rates. (An
	// unknown request type is normalised to sync on insert, so it would count.)
	create(bob.ID, bobKey.ID, "perf-m2", nil, 10, intp(1000), nil, service.RequestTypeLive, 0, 7)
	create(bob.ID, bobKey.ID, "perf-m2", nil, 10, nil, nil, service.RequestTypeSync, 0, 8)

	start, end := base, base.Add(time.Hour)
	filters := usagestats.UsageLogFilters{StartTime: &start, EndTime: &end}
	perf, err := repo.GetUsagePerformance(ctx, filters, usagestats.ModelSourceRequested, "hour")
	require.NoError(t, err)

	byModel := map[string]usagestats.PerformanceGroup{}
	for _, group := range perf.Models {
		byModel[group.Model] = group
	}
	m1 := byModel["perf-m1"]
	require.Equal(t, int64(6), m1.Requests)
	require.Equal(t, int64(2), m1.Users)
	require.Equal(t, int64(4), m1.OutputRate.Samples)
	require.NotNil(t, m1.OutputRate.P50)
	require.InDelta(t, 37.5, *m1.OutputRate.P50, 1e-9)
	require.InDelta(t, 21.5, *m1.OutputRate.P10, 1e-9)
	require.Equal(t, int64(2), m1.FirstToken.Samples)
	require.InDelta(t, 300, *m1.FirstToken.P50, 1e-9)

	m2 := byModel["perf-m2"]
	require.Equal(t, int64(2), m2.Requests)
	require.Equal(t, int64(0), m2.OutputRate.Samples)
	require.Nil(t, m2.OutputRate.P50, "no eligible request reads as missing, not zero")

	var bobPair *usagestats.PerformanceGroup
	for i := range perf.Pairs {
		if perf.Pairs[i].Model == "perf-m1" && perf.Pairs[i].UserID == bob.ID {
			bobPair = &perf.Pairs[i]
		}
	}
	require.NotNil(t, bobPair)
	require.Equal(t, int64(2), bobPair.Requests)
	require.Nil(t, bobPair.OutputRate.P50)

	for _, user := range perf.Users {
		if user.UserID == alice.ID {
			require.Equal(t, "alice", user.UserName)
			require.InDelta(t, 37.5, *user.OutputRate.P50, 1e-9)
		}
		if user.UserID == bob.ID {
			require.Equal(t, "perf-bob@test.com", user.UserName)
		}
	}

	var activity int64
	for _, point := range perf.Activity {
		activity += point.Requests
	}
	require.Equal(t, int64(8), activity)

	// The upstream basis groups by the model actually sent upstream (falling back to the recorded model).
	upstream, err := repo.GetUsagePerformance(ctx, filters, usagestats.ModelSourceUpstream, "day")
	require.NoError(t, err)
	found := false
	for _, group := range upstream.Models {
		if group.Model == "perf-up-1" {
			found = true
			require.Equal(t, int64(4), group.Requests)
		}
	}
	require.True(t, found)

	// Filters narrow the snapshot exactly as they narrow the usage stats.
	filters.UserID = bob.ID
	onlyBob, err := repo.GetUsagePerformance(ctx, filters, usagestats.ModelSourceRequested, "hour")
	require.NoError(t, err)
	for _, group := range onlyBob.Users {
		require.Equal(t, bob.ID, group.UserID)
	}
}
