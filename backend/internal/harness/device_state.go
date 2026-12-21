package harness

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// A failed API call or expired session alone is never proof of retirement.
// This one-shot, proof-bound read cannot issue or refresh a session.
func (b *Broker) binding(ctx context.Context, r *http.Request, token string) (map[string]any, error) {
	id := r.Header.Get("X-Harness-Device")
	if !validToken(token, "hgd1.") || !devicePattern.MatchString(id) {
		return nil, Reauthorize
	}
	d, err := b.deviceByID(ctx, id)
	if errors.Is(err, Revoked) {
		return nil, Reauthorize
	}
	if err != nil {
		return nil, Unavailable
	}
	if err = b.checkProof(ctx, r, nil, d.PublicKey); err != nil {
		return nil, err
	}
	var current, retired bool
	err = b.db.QueryRowContext(ctx, `SELECT secret_hash=$2,
 (secret_hash=$2 AND status='revoked') OR EXISTS (
   SELECT 1 FROM harness_retired_credentials r WHERE r.device_id=d.id AND r.secret_hash=$2)
 FROM harness_devices d WHERE id=$1`, id, digest(token)).Scan(&current, &retired)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, Reauthorize
	}
	if err != nil {
		return nil, Unavailable
	}
	out := map[string]any{"version": 2, "employee_id": d.EmployeeID, "device_id": d.ID}
	if retired {
		out["state"] = "retired"
		return out, nil
	}
	if !current || d.SecretHash != digest(token) {
		return nil, Reauthorize
	}
	_, _, err = b.liveDevice(ctx, d)
	switch {
	case err == nil:
		out["state"] = "active"
	case errors.Is(err, Paused):
		out["state"] = "paused"
	case errors.Is(err, Reauthorize):
		out["state"] = "reauthorize"
	case errors.Is(err, AccessUnavailable):
		out["state"] = "access_unavailable"
	default:
		return nil, Unavailable
	}
	return out, nil
}

type allowanceWindow struct {
	QuotaWindow
	ResetsAt *time.Time `json:"resets_at,omitempty"`
}

type allowance struct {
	Version    int               `json:"version"`
	EmployeeID string            `json:"employee_id"`
	DeviceID   string            `json:"device_id"`
	GroupID    int64             `json:"group_id"`
	KeyMode    string            `json:"key_mode"`
	Scope      string            `json:"scope"`
	Shared     bool              `json:"shared_across_devices"`
	Currency   string            `json:"currency"`
	ObservedAt time.Time         `json:"observed_at"`
	Used       float64           `json:"used"`
	Limit      *float64          `json:"limit,omitempty"`
	Remaining  *float64          `json:"remaining,omitempty"`
	ExpiresAt  *time.Time        `json:"expires_at,omitempty"`
	IssuedAt   *time.Time        `json:"issued_at,omitempty"`
	Windows    []allowanceWindow `json:"windows"`

	HistoryLocator string `json:"history_locator_v1,omitempty"`
}

func deviceAllowance(d *deviceRecord, e *employeeRecord, key *service.APIKey, limits *service.APIKeyRateLimitData, now time.Time) allowance {
	q := employeeQuota(e.ID, key, limits, now)
	a := allowance{Version: 2, EmployeeID: e.ID, DeviceID: d.ID, GroupID: e.GroupID, KeyMode: d.KeyMode,
		Scope: q.Scope, Shared: q.Shared, Currency: q.Currency, ObservedAt: now, Used: q.Used, Limit: q.Limit,
		Remaining: q.Remaining, ExpiresAt: key.ExpiresAt, IssuedAt: d.IssuedAt, Windows: []allowanceWindow{}}
	for _, w := range q.Windows {
		window := allowanceWindow{QuotaWindow: w}
		var start *time.Time
		var duration time.Duration
		switch w.Name {
		case "5h":
			start, duration = limits.Window5hStart, service.RateLimitWindow5h
		case "1d":
			start, duration = limits.Window1dStart, service.RateLimitWindow1d
		case "7d":
			start, duration = limits.Window7dStart, service.RateLimitWindow7d
		}
		if start != nil {
			reset := start.Add(duration)
			if reset.After(now) {
				window.ResetsAt = &reset
			}
		}
		a.Windows = append(a.Windows, window)
	}
	return a
}
