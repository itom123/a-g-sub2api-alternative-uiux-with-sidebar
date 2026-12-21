package openclawworker

import (
	"context"
	"encoding/json"
)

// ChannelState is one messaging channel of a cell as its gateway reports it. The control plane reads it to keep
// its connection records true: a WeChat login confirmed on the phone but never "checked" in AG, or a channel set
// up by an operator inside the cell, is otherwise invisible to it (6 December 2026: u32's WeChat ran for weeks
// while AG had no record of it).
type ChannelState struct {
	Kind       string `json:"kind"`
	Configured bool   `json:"configured"`
	Running    bool   `json:"running"`
}

// cellChannelKinds maps the gateway's channel ids to the control plane's connection kinds, in a fixed order.
var cellChannelKinds = []struct{ id, kind string }{
	{id: "openclaw-weixin", kind: "wechat"},
	{id: "telegram", kind: "telegram"},
}

// channels is read-only: one channels.status call inside the cell, summarised per kind.
func (w *Worker) channels(ctx context.Context, tenant string) (Result, error) {
	out, err := w.cellCommand(ctx, tenant, "openclaw", "gateway", "call", "channels.status", "--json", "--timeout", "15000")
	if err != nil {
		return Result{}, err
	}
	states, err := summarizeChannels(out)
	if err != nil {
		return Result{}, err
	}
	return Result{State: "ready", Channels: states}, nil
}

// summarizeChannels reports, for every known kind, whether any account is configured and whether a configured
// account is running. An account that is not configured (an empty Telegram slot) counts for nothing.
func summarizeChannels(status []byte) ([]ChannelState, error) {
	var parsed struct {
		ChannelAccounts map[string][]struct {
			Configured bool `json:"configured"`
			Running    bool `json:"running"`
		} `json:"channelAccounts"`
	}
	if err := json.Unmarshal(status, &parsed); err != nil {
		return nil, err
	}
	states := make([]ChannelState, 0, len(cellChannelKinds))
	for _, known := range cellChannelKinds {
		state := ChannelState{Kind: known.kind}
		for _, account := range parsed.ChannelAccounts[known.id] {
			if !account.Configured {
				continue
			}
			state.Configured = true
			if account.Running {
				state.Running = true
			}
		}
		states = append(states, state)
	}
	return states, nil
}
