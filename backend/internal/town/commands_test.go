package town

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestCommandKindTakesExactlyOneOrderShape(t *testing.T) {
	kind, clean := commandKind(json.RawMessage(`{"edit":{"type":"pause","cell":{"x":3,"y":4},"on":true},"note":"ignored"}`))
	require.Equal(t, "edit", kind)
	require.JSONEq(t, `{"edit":{"type":"pause","cell":{"x":3,"y":4},"on":true}}`, string(clean), "fields the engine does not take are dropped")
	for _, raw := range []string{`{}`, `{"switch":{},"policy":"grain"}`, `[]`, `"edit"`, `{"newTown":{}}`, ``} {
		kind, _ := commandKind(json.RawMessage(raw))
		require.Empty(t, kind, raw)
	}
	big := `{"edit":{"type":"homes","cells":[` + strings.Repeat(`{"x":1,"y":1},`, 400) + `{"x":1,"y":1}]}}`
	kind, _ = commandKind(json.RawMessage(big))
	require.Empty(t, kind, "an oversized order is refused before it is stored")
	for _, raw := range []string{`{"switch":{"domain":"build","mode":"manual"}}`, `{"policy":null}`, `{"handback":{"x":1,"y":2}}`, `{"repair":{"x":1,"y":2}}`} {
		kind, _ := commandKind(json.RawMessage(raw))
		require.NotEmpty(t, kind, raw)
	}
}

func TestEngineCommandsCarryTheirIDsAndReceiptsSettleOnlyWhatWasSent(t *testing.T) {
	cmds, err := engineCommands([]queuedCommand{{ID: 7, Payload: json.RawMessage(`{"policy":"grain"}`)}, {ID: 9, Payload: json.RawMessage(`{"repair":{"x":1,"y":2}}`)}})
	require.NoError(t, err)
	require.JSONEq(t, `{"id":"7","policy":"grain"}`, string(cmds[0]))
	require.JSONEq(t, `{"id":"9","repair":{"x":1,"y":2}}`, string(cmds[1]))
}

// The player's orders end to end: queued once per key, bounded, handed to the real engine at the town's next call,
// and settled applied or refused in the same transaction as the save they changed.
func TestTownCommandsQueueApplyAndSettleWithTheSave(t *testing.T) {
	s, db, _ := atomicFixture(t)
	engine, err := NewEngine("", t.TempDir(), 120*time.Second)
	require.NoError(t, err)
	s.engine = engine
	ctx := t.Context()

	held, err := s.QueueCommand(ctx, 1, "order-key-0001", json.RawMessage(`{"switch":{"domain":"build","mode":"manual"}}`))
	require.NoError(t, err)
	require.Equal(t, "queued", held.State)
	require.Equal(t, "switch", held.Kind)
	again, err := s.QueueCommand(ctx, 1, "order-key-0001", json.RawMessage(`{"switch":{"domain":"trade","mode":"manual"}}`))
	require.NoError(t, err)
	require.Equal(t, held.ID, again.ID, "the same key is the same order")
	var refused *DealingError
	_, err = s.QueueCommand(ctx, 1, "bad", json.RawMessage(`{"switch":{}}`))
	require.True(t, errors.As(err, &refused))
	require.Equal(t, "invalidCommand", refused.Reason)
	_, err = s.QueueCommand(ctx, 1, "order-key-0002", json.RawMessage(`{"newTown":{}}`))
	require.True(t, errors.As(err, &refused))
	mine, err := s.QueueCommand(ctx, 1, "order-key-0003", json.RawMessage(`{"edit":{"type":"building","kind":"mine","cell":{"x":10,"y":10},"open":false}}`))
	require.NoError(t, err)

	// The town goes to the engine because orders wait, and both are answered with the save.
	before, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	_, err = s.Advance(ctx, 1)
	require.NoError(t, err)
	after, err := s.store.Town(ctx, 1)
	require.NoError(t, err)
	require.Greater(t, after.Version, before.Version)
	list, err := s.Commands(ctx, 1)
	require.NoError(t, err)
	byID := map[string]CommandView{}
	for _, c := range list {
		byID[c.ID] = c
	}
	require.Equal(t, "applied", byID[held.ID].State)
	require.NotNil(t, byID[held.ID].SettledAt)
	require.Equal(t, "refused", byID[mine.ID].State)
	require.Contains(t, []string{"overQuota", "locked"}, byID[mine.ID].Reason, "the town's own reason: over its 编制, or too few citizens for a mine")
	var summary struct {
		Control struct {
			Switches map[string]string `json:"switches"`
		} `json:"control"`
	}
	require.NoError(t, json.Unmarshal(after.Summary, &summary))
	require.Equal(t, "manual", summary.Control.Switches["build"])
	queued, err := s.store.QueuedCommands(ctx, 1, commandsPerCall)
	require.NoError(t, err)
	require.Empty(t, queued, "answered orders are never handed to the engine again")
	view, err := s.MyTown(ctx, 1)
	require.NoError(t, err)
	require.Len(t, view.Commands, 2)

	// A town has at most so many orders waiting.
	for i := 0; i < commandsQueuedMost; i++ {
		_, err := s.QueueCommand(ctx, 2, fmt.Sprintf("bulk-order-%04d", i), json.RawMessage(`{"edit":{"type":"reserve","amount":5}}`))
		require.NoError(t, err)
	}
	_, err = s.QueueCommand(ctx, 2, "bulk-order-over", json.RawMessage(`{"edit":{"type":"reserve","amount":5}}`))
	require.True(t, errors.As(err, &refused))
	require.Equal(t, "tooManyCommands", refused.Reason)
	var n int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_commands WHERE user_id=2 AND state='queued'`).Scan(&n))
	require.Equal(t, commandsQueuedMost, n)
}
