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

func TestWorkspaceModelChoiceNarrowsTheGroupOffer(t *testing.T) {
	mapping := OpenClawModelMapping{DefaultModel: "gpt-5.6-sol", Models: []OpenClawModelAlias{{Alias: "gpt-5.6-sol", Model: "gpt-5.6-sol"}, {Alias: "gpt-6-astra", Model: "gpt-6-astra"}, {Alias: "gpt-6.1-sol", Model: "gpt-6.1-sol"}}}
	narrowed := applyWorkspaceModels(mapping, &OpenClawWorkspaceModels{Models: []string{"gpt-6.1-sol", "gpt-6-astra"}, DefaultModel: "gpt-6.1-sol"})
	if len(narrowed.Models) != 2 || narrowed.Models[0].Alias != "gpt-6-astra" || narrowed.DefaultModel != "gpt-6.1-sol" {
		t.Fatalf("narrowed = %+v", narrowed)
	}
	// The default falls back inside the choice when the chosen one is gone.
	if got := applyWorkspaceModels(mapping, &OpenClawWorkspaceModels{Models: []string{"gpt-6-astra"}}); got.DefaultModel != "gpt-6-astra" {
		t.Fatalf("default = %q", got.DefaultModel)
	}
	// A choice the group no longer offers leaves the group mapping as it is.
	if got := applyWorkspaceModels(mapping, &OpenClawWorkspaceModels{Models: []string{"retired-model"}}); len(got.Models) != 3 {
		t.Fatalf("got = %+v", got)
	}
}

func TestNormalizeWorkspaceModelsOnlyNarrows(t *testing.T) {
	offered := []string{"gpt-5.6-sol", "gpt-6-astra", "gpt-6.1-sol"}
	choice, err := normalizeWorkspaceModels(offered, []string{"OpenAI/GPT-6.1-SOL", "gpt-5.6-sol"}, "gpt-6.1-sol")
	if err != nil || len(choice.Models) != 2 || choice.Models[0] != "gpt-5.6-sol" || choice.DefaultModel != "gpt-6.1-sol" {
		t.Fatalf("choice = %+v, err = %v", choice, err)
	}
	if _, err := normalizeWorkspaceModels(offered, []string{"claude-fable-5"}, ""); err != ErrOpenClawWorkspaceModelsUnknown {
		t.Fatalf("a model the group does not allow must be refused, got %v", err)
	}
	if _, err := normalizeWorkspaceModels(offered, nil, ""); err != ErrOpenClawWorkspaceModelsEmpty {
		t.Fatalf("an empty choice must be refused, got %v", err)
	}
	if _, err := normalizeWorkspaceModels(offered, []string{"gpt-5.6-sol"}, "gpt-6-astra"); err != ErrOpenClawWorkspaceModelsUnknown {
		t.Fatalf("a default outside the choice must be refused, got %v", err)
	}
}
