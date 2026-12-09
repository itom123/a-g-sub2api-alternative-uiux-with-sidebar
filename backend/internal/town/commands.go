package town

// The player's hand (stage 4, engine ag-town-20, and stage 5's 事件 orders, ag-town-21; town/src/commands.ts). A customer's order to their town is queued
// here with their idempotency key and applied by the engine at the town's next call (the service is kicked at once),
// in order, each answered applied or refused with the town's own reason. The answer is written in the same
// transaction as the save the order changed, so a lost save never loses or doubles an order. The engine checks every
// field again; the server only bounds and classifies what it queues.

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"time"
)

const (
	// commandsPerCall matches the engine's ORDERS_PER_CALL: the rest wait for the next call.
	commandsPerCall = 24
	// commandsQueuedMost is how many orders a town may have waiting at once.
	commandsQueuedMost = 64
	commandPayloadMost = 4096
	commandsRecent     = 30
)

var commandKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// CommandView is one of a town's orders and what became of it.
type CommandView struct {
	ID        string          `json:"id"`
	Key       string          `json:"key"`
	Kind      string          `json:"kind"`
	Command   json.RawMessage `json:"command"`
	State     string          `json:"state"`
	Reason    string          `json:"reason,omitempty"`
	Partial   bool            `json:"partial,omitempty"`
	CreatedAt time.Time       `json:"createdAt"`
	SettledAt *time.Time      `json:"settledAt,omitempty"`
}

// CommandReceipt is the engine's answer to one order.
type CommandReceipt struct {
	ID      string `json:"id"`
	Applied bool   `json:"applied"`
	Reason  string `json:"reason,omitempty"`
	Partial bool   `json:"partial,omitempty"`
}

type queuedCommand struct {
	ID      int64
	Payload json.RawMessage
}

// commandKind says which of the engine's order shapes a command is (exactly one of its fields), or "".
func commandKind(raw json.RawMessage) (string, json.RawMessage) {
	if len(raw) == 0 || len(raw) > commandPayloadMost {
		return "", nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return "", nil
	}
	kind := ""
	// 事件 (ag-town-21 on): an answer to an event that waits, 平反 for the 牛棚, the player's stance.
	kinds := map[string]string{"edit": "edit", "switch": "switch", "policy": "policy", "handback": "handback", "repair": "repair",
		"respond": "respond", "rehabilitate": "rehabilitate", "stance": "stance"}
	clean := map[string]json.RawMessage{}
	for k, v := range fields {
		name, ok := kinds[k]
		if !ok {
			continue
		}
		if kind != "" {
			return "", nil
		}
		kind = name
		clean[k] = v
	}
	if kind == "" {
		return "", nil
	}
	out, err := json.Marshal(clean)
	if err != nil {
		return "", nil
	}
	return kind, out
}

// QueueCommand queues an order for a customer's town; the same key returns the order already queued.
func (s *Service) QueueCommand(ctx context.Context, userID int64, key string, command json.RawMessage) (CommandView, error) {
	if !s.Enabled() {
		return CommandView{}, refuse("notFounded")
	}
	if !commandKeyPattern.MatchString(key) {
		return CommandView{}, refuse("invalidCommand")
	}
	kind, payload := commandKind(command)
	if kind == "" {
		return CommandView{}, refuse("invalidCommand")
	}
	t, err := s.store.Town(ctx, userID)
	if err != nil {
		return CommandView{}, err
	}
	if t == nil || t.SaveGz == nil {
		return CommandView{}, refuse("notFounded")
	}
	v, fresh, err := s.store.QueueCommand(ctx, userID, key, kind, payload)
	if err != nil {
		return CommandView{}, err
	}
	if fresh {
		// Applied at the town's next call: start one now rather than at the next tick.
		s.Kick()
	}
	return v, nil
}

// Commands are a customer's recent orders, newest first.
func (s *Service) Commands(ctx context.Context, userID int64) ([]CommandView, error) {
	if !s.Enabled() {
		return []CommandView{}, nil
	}
	return s.store.RecentCommands(ctx, userID, commandsRecent)
}

// QueueCommand inserts an order unless its key is already used (then that order is returned, fresh false).
func (s Store) QueueCommand(ctx context.Context, userID int64, key, kind string, payload json.RawMessage) (CommandView, bool, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return CommandView{}, false, err
	}
	defer func() { _ = tx.Rollback() }()
	// One writer at a time per town, so the queue's bound holds.
	if _, err := tx.ExecContext(ctx, `SELECT 1 FROM towns WHERE user_id=$1 FOR UPDATE`, userID); err != nil {
		return CommandView{}, false, err
	}
	existing, err := scanCommand(tx.QueryRowContext(ctx, `SELECT id,command_key,kind,payload,state,COALESCE(reason,''),partial,created_at,settled_at
		FROM town_commands WHERE user_id=$1 AND command_key=$2`, userID, key))
	if err == nil {
		return existing, false, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return CommandView{}, false, err
	}
	var queued int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM town_commands WHERE user_id=$1 AND state='queued'`, userID).Scan(&queued); err != nil {
		return CommandView{}, false, err
	}
	if queued >= commandsQueuedMost {
		return CommandView{}, false, refuse("tooManyCommands")
	}
	v, err := scanCommand(tx.QueryRowContext(ctx, `INSERT INTO town_commands(user_id,command_key,kind,payload) VALUES($1,$2,$3,$4)
		RETURNING id,command_key,kind,payload,state,COALESCE(reason,''),partial,created_at,settled_at`, userID, key, kind, []byte(payload)))
	if err != nil {
		return CommandView{}, false, err
	}
	return v, true, tx.Commit()
}

type rowScanner interface{ Scan(dest ...any) error }

func scanCommand(row rowScanner) (CommandView, error) {
	var v CommandView
	var id int64
	var payload []byte
	var settled sql.NullTime
	if err := row.Scan(&id, &v.Key, &v.Kind, &payload, &v.State, &v.Reason, &v.Partial, &v.CreatedAt, &settled); err != nil {
		return CommandView{}, err
	}
	v.ID, v.Command = strconv.FormatInt(id, 10), json.RawMessage(payload)
	if settled.Valid {
		at := settled.Time
		v.SettledAt = &at
	}
	return v, nil
}

// RecentCommands are a town's last orders, newest first.
func (s Store) RecentCommands(ctx context.Context, userID int64, limit int) ([]CommandView, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT id,command_key,kind,payload,state,COALESCE(reason,''),partial,created_at,settled_at
		FROM town_commands WHERE user_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []CommandView{}
	for rows.Next() {
		v, err := scanCommand(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// QueuedCommands are a town's orders waiting for the engine, oldest first.
func (s Store) QueuedCommands(ctx context.Context, userID int64, limit int) ([]queuedCommand, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT id,payload FROM town_commands WHERE user_id=$1 AND state='queued' ORDER BY id LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []queuedCommand
	for rows.Next() {
		var c queuedCommand
		var payload []byte
		if err := rows.Scan(&c.ID, &payload); err != nil {
			return nil, err
		}
		c.Payload = payload
		out = append(out, c)
	}
	return out, rows.Err()
}

// engineCommands are the queued orders as the engine takes them: each with its id.
func engineCommands(queued []queuedCommand) ([]json.RawMessage, error) {
	out := make([]json.RawMessage, 0, len(queued))
	for _, c := range queued {
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(c.Payload, &fields); err != nil {
			return nil, fmt.Errorf("town command %d: %w", c.ID, err)
		}
		id, _ := json.Marshal(strconv.FormatInt(c.ID, 10))
		fields["id"] = id
		raw, err := json.Marshal(fields)
		if err != nil {
			return nil, err
		}
		out = append(out, raw)
	}
	return out, nil
}

// settleCommands writes the engine's answers to the orders it was given, in the save's own transaction. An answer to
// an order it was not given is an engine failure; an order without an answer stays queued for the next call.
func settleCommands(ctx context.Context, tx *sql.Tx, userID int64, sent []int64, receipts []CommandReceipt) error {
	given := map[string]bool{}
	for _, id := range sent {
		given[strconv.FormatInt(id, 10)] = true
	}
	for _, r := range receipts {
		if !given[r.ID] || len(r.Reason) > 32 || (!r.Applied && r.Reason == "") {
			return errors.New("invalid town command receipt")
		}
		delete(given, r.ID)
		state, reason := "applied", sql.NullString{}
		if !r.Applied {
			state, reason = "refused", sql.NullString{String: r.Reason, Valid: true}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE town_commands SET state=$3,reason=$4,partial=$5,settled_at=NOW() WHERE id=$1 AND user_id=$2 AND state='queued'`,
			r.ID, userID, state, reason, r.Partial); err != nil {
			return err
		}
	}
	return nil
}
