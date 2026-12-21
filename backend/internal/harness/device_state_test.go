package harness

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestDeviceAllowanceOmitsUnconfiguredFieldsAndPreservesZero(t *testing.T) {
	now := time.Now().UTC()
	e := &employeeRecord{Employee: Employee{ID: "employee", GroupID: 31, KeyID: 72}, OwnerID: 1}
	d := &deviceRecord{Device: Device{ID: "desk", KeyMode: "legacy"}}
	key := &service.APIKey{Key: "private", UserID: 1, User: &service.User{Balance: 12345}}
	var data map[string]any
	require.NoError(t, json.Unmarshal(jsonFixture(t, deviceAllowance(d, e, key, nil, now)), &data))
	require.Equal(t, map[string]any{
		"version": 2.0, "employee_id": "employee", "device_id": "desk", "group_id": 31.0,
		"key_mode": "legacy", "scope": "employee_key", "shared_across_devices": true,
		"currency": "USD", "observed_at": now.Format(time.RFC3339Nano), "used": 0.0, "windows": []any{},
	}, data)
	expires := now.Add(35 * 24 * time.Hour)
	issued := now.Add(-31 * 24 * time.Hour)
	start := now.Add(-time.Hour)
	key.Quota, key.QuotaUsed, key.RateLimit7d, key.ExpiresAt = 8, 8, 4, &expires
	d.KeyMode, d.IssuedAt = "dedicated", &issued
	limits := &service.APIKeyRateLimitData{Window7dStart: &start, Usage7d: 4}
	key.Usage7d, key.Window7dStart = 4, &start
	require.True(t, allowanceExhausted(key))
	a := deviceAllowance(d, e, key, limits, now)
	require.NotNil(t, a.Remaining)
	require.Zero(t, *a.Remaining)
	require.Len(t, a.Windows, 1)
	require.Equal(t, "7d", a.Windows[0].Name)
	require.Equal(t, start.Add(service.RateLimitWindow7d), *a.Windows[0].ResetsAt)
	require.Zero(t, a.Windows[0].Remaining)
	require.Equal(t, &issued, a.IssuedAt)
	require.Equal(t, &expires, a.ExpiresAt)
	require.Contains(t, string(jsonFixture(t, a)), `"remaining":0`)
	require.NotContains(t, string(jsonFixture(t, a)), "private")
	stale := now.Add(-8 * 24 * time.Hour)
	key.Quota, key.Window7dStart = 0, &stale
	require.False(t, allowanceExhausted(key))
	limits.Window7dStart = &stale
	a = deviceAllowance(d, e, key, limits, now)
	require.Nil(t, a.Windows[0].ResetsAt)
	require.Zero(t, a.Windows[0].Used)
}
