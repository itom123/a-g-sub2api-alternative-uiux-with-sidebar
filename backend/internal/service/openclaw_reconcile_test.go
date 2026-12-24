package service

import (
	"testing"
	"time"
)

func actionsOf(changes []openClawConnectionChange) map[string]string {
	out := map[string]string{}
	for _, change := range changes {
		out[change.kind] = change.action
	}
	return out
}

func TestPlanOpenClawConnectionsFollowsTheCell(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	t.Run("a channel the cell runs but AG never recorded is added (u32's WeChat)", func(t *testing.T) {
		changes := planOpenClawConnections(nil, []OpenClawChannelState{{Kind: "wechat", Configured: true, Running: true}, {Kind: "telegram"}}, now)
		if got := actionsOf(changes); len(got) != 1 || got["wechat"] != "add" {
			t.Fatalf("changes = %+v", changes)
		}
	})
	t.Run("a pending set-up the phone confirmed becomes connected", func(t *testing.T) {
		rows := []openClawConnectionRow{{id: 1, kind: "wechat", status: OpenClawConnectionPending, updatedAt: now.Add(-time.Hour)}}
		changes := planOpenClawConnections(rows, []OpenClawChannelState{{Kind: "wechat", Configured: true}}, now)
		if got := actionsOf(changes); got["wechat"] != "connect" {
			t.Fatalf("changes = %+v", changes)
		}
	})
	t.Run("an abandoned set-up older than a day is removed (u13's WeChat)", func(t *testing.T) {
		rows := []openClawConnectionRow{
			{id: 1, kind: "wechat", status: OpenClawConnectionPending, updatedAt: now.Add(-51 * 24 * time.Hour)},
			{id: 2, kind: "telegram", status: OpenClawConnectionConnected, updatedAt: now.Add(-50 * 24 * time.Hour)},
		}
		changes := planOpenClawConnections(rows, []OpenClawChannelState{{Kind: "wechat"}, {Kind: "telegram", Configured: true, Running: true}}, now)
		if got := actionsOf(changes); len(got) != 1 || got["wechat"] != "expire" {
			t.Fatalf("changes = %+v", changes)
		}
	})
	t.Run("a set-up still in progress is left alone", func(t *testing.T) {
		rows := []openClawConnectionRow{{id: 1, kind: "wechat", status: OpenClawConnectionPending, updatedAt: now.Add(-10 * time.Minute)}}
		if changes := planOpenClawConnections(rows, []OpenClawChannelState{{Kind: "wechat"}}, now); len(changes) != 0 {
			t.Fatalf("changes = %+v", changes)
		}
	})
	t.Run("a channel the cell no longer has is marked disconnected", func(t *testing.T) {
		rows := []openClawConnectionRow{{id: 1, kind: "telegram", status: OpenClawConnectionConnected, updatedAt: now}}
		if got := actionsOf(planOpenClawConnections(rows, []OpenClawChannelState{{Kind: "telegram"}}, now)); got["telegram"] != "disconnect" {
			t.Fatalf("got %+v", got)
		}
	})
	t.Run("without the cell's report only week-old set-ups go, and nothing else changes", func(t *testing.T) {
		rows := []openClawConnectionRow{
			{id: 1, kind: "wechat", status: OpenClawConnectionPending, updatedAt: now.Add(-3 * 24 * time.Hour)},
			{id: 2, kind: "telegram", status: OpenClawConnectionPending, updatedAt: now.Add(-8 * 24 * time.Hour)},
			{id: 3, kind: "gws", status: OpenClawConnectionPending, updatedAt: now.Add(-25 * time.Hour)},
			{id: 4, kind: "wechat", status: OpenClawConnectionConnected, updatedAt: now.Add(-90 * 24 * time.Hour)},
		}
		changes := planOpenClawConnections(rows, nil, now)
		expired := map[int64]bool{}
		for _, change := range changes {
			if change.action != "expire" {
				t.Fatalf("unexpected change without a report: %+v", change)
			}
			expired[change.id] = true
		}
		if len(expired) != 2 || !expired[2] || !expired[3] {
			t.Fatalf("expired = %+v", expired)
		}
	})
}
