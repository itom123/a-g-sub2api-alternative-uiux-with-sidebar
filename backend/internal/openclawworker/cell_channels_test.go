package openclawworker

import "testing"

func TestSummarizeChannelsReportsConfiguredAndRunningKinds(t *testing.T) {
	// The shape of channels.status from a live cell (6 December 2026): a running WeChat account, a Telegram slot that
	// was never configured beside one that runs, and a channel the control plane does not track.
	status := []byte(`{"channelAccounts":{"openclaw-weixin":[{"accountId":"de63879843c8-im-bot","configured":true,"running":true}],"telegram":[{"configured":false,"running":false},{"configured":true,"running":true}],"slack":[{"configured":true,"running":true}]}}`)
	states, err := summarizeChannels(status)
	if err != nil {
		t.Fatal(err)
	}
	want := []ChannelState{{Kind: "wechat", Configured: true, Running: true}, {Kind: "telegram", Configured: true, Running: true}}
	if len(states) != len(want) {
		t.Fatalf("states = %+v", states)
	}
	for i := range want {
		if states[i] != want[i] {
			t.Fatalf("state %d = %+v, want %+v", i, states[i], want[i])
		}
	}
}

func TestSummarizeChannelsNeverCountsUnconfiguredOrMissingAccounts(t *testing.T) {
	states, err := summarizeChannels([]byte(`{"channelAccounts":{"openclaw-weixin":[],"telegram":[{"configured":false,"running":true}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	for _, state := range states {
		if state.Configured || state.Running {
			t.Fatalf("unexpected configured channel: %+v", state)
		}
	}
	if _, err := summarizeChannels([]byte(`not json`)); err == nil {
		t.Fatal("unreadable status must be an error, never an empty answer")
	}
}
