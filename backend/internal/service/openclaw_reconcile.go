package service

import (
	"context"
	"errors"
	"time"
)

// Connection records follow what each workspace really runs (owner, 6 December 2026). AG used to learn about a
// WeChat or Telegram link only when the customer pressed "check" after scanning; a scan confirmed on the phone but
// never checked, or a channel an operator set up inside the cell, stayed "Set-up not finished" or invisible
// (u32's WeChat ran for weeks with no record), and a set-up abandoned half-way stayed pending forever (u13's WeChat,
// pending since October). ReconcileConnections reads every live cell's channels and:
//   - adds a connected record for a channel the cell runs but AG does not know;
//   - marks a pending record connected once the cell runs that channel;
//   - marks a connected record disconnected once the cell no longer has that channel;
//   - removes a pending record older than openClawPendingSetupTTL that the cell does not run.
// Without a channel report (a worker that predates it, or a cell that is down) it changes nothing it cannot prove,
// and only removes set-ups pending longer than openClawPendingSetupStaleTTL.

const (
	OpenClawConnectionConnected    = "connected"
	OpenClawConnectionPending      = "pending"
	OpenClawConnectionDisconnected = "disconnected"
)

// openClawPendingSetupTTL: a set-up nobody finished in a day is abandoned (QR codes and device codes expire long before).
const openClawPendingSetupTTL = 24 * time.Hour

// openClawPendingSetupStaleTTL: without the cell's word, a set-up is only removed once it is a week old.
const openClawPendingSetupStaleTTL = 7 * 24 * time.Hour

// OpenClawChannelState is one messaging channel as the worker reads it from a cell (openclawworker.ChannelState).
type OpenClawChannelState struct {
	Kind       string `json:"kind"`
	Configured bool   `json:"configured"`
	Running    bool   `json:"running"`
}

// OpenClawChannelReader is implemented by fleet clients that can read a cell's channels.
type OpenClawChannelReader interface {
	Channels(ctx context.Context, tenant string) ([]OpenClawChannelState, error)
}

// Channels asks the private bridge for a cell's channels. A worker without the action answers 400, which is an
// error here: the caller then changes nothing it cannot prove.
func (c *HTTPOpenClawFleetClient) Channels(ctx context.Context, tenant string) ([]OpenClawChannelState, error) {
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	result, err := c.call(ctx, "channels", tenant)
	if err != nil {
		return nil, err
	}
	if result.Channels == nil {
		return nil, errors.New("openclaw worker returned no channel report")
	}
	return result.Channels, nil
}

// openClawReconciledKinds are the connection kinds a cell's channels.status describes.
var openClawReconciledKinds = map[string]bool{OpenClawConnectionWeChat: true, OpenClawConnectionTelegram: true}

type openClawConnectionRow struct {
	id        int64
	kind      string
	status    string
	updatedAt time.Time
}

// openClawConnectionChange is what reconciling one record decided; an empty action leaves it alone.
type openClawConnectionChange struct {
	id     int64
	kind   string
	action string // "connect", "disconnect", "expire", "add"
}

// planOpenClawConnections decides, without touching the database, how a workspace's records follow its channels.
// channels is nil when the cell gave no report.
func planOpenClawConnections(rows []openClawConnectionRow, channels []OpenClawChannelState, now time.Time) []openClawConnectionChange {
	var changes []openClawConnectionChange
	running := map[string]bool{}
	for _, channel := range channels {
		if channel.Configured {
			running[channel.Kind] = true
		}
	}
	confirmed := channels != nil
	known := map[string]bool{}
	for _, row := range rows {
		known[row.kind] = true
		age := now.Sub(row.updatedAt)
		if !openClawReconciledKinds[row.kind] || !confirmed {
			// Kinds a cell does not report (Google Workspace) and records without a report: only age decides.
			limit := openClawPendingSetupStaleTTL
			if !openClawReconciledKinds[row.kind] {
				limit = openClawPendingSetupTTL
			}
			if row.status == OpenClawConnectionPending && age > limit {
				changes = append(changes, openClawConnectionChange{id: row.id, kind: row.kind, action: "expire"})
			}
			continue
		}
		switch {
		case running[row.kind] && row.status != OpenClawConnectionConnected:
			changes = append(changes, openClawConnectionChange{id: row.id, kind: row.kind, action: "connect"})
		case !running[row.kind] && row.status == OpenClawConnectionConnected:
			changes = append(changes, openClawConnectionChange{id: row.id, kind: row.kind, action: "disconnect"})
		case !running[row.kind] && row.status == OpenClawConnectionPending && age > openClawPendingSetupTTL:
			changes = append(changes, openClawConnectionChange{id: row.id, kind: row.kind, action: "expire"})
		}
	}
	if confirmed {
		for _, channel := range channels {
			if channel.Configured && openClawReconciledKinds[channel.Kind] && !known[channel.Kind] {
				changes = append(changes, openClawConnectionChange{kind: channel.Kind, action: "add"})
			}
		}
	}
	return changes
}

// reconcileInstanceConnections brings one workspace's records in line with its cell.
func (s *OpenClawService) reconcileInstanceConnections(ctx context.Context, instanceID int64, tenant string, live bool) error {
	var channels []OpenClawChannelState
	if live && s.fleet != nil && s.fleet.Enabled() {
		if reader, ok := s.fleet.(OpenClawChannelReader); ok {
			if read, err := reader.Channels(ctx, tenant); err == nil {
				channels = read
			}
		}
	}
	rows, err := s.db.QueryContext(ctx, `SELECT id, kind, status, updated_at FROM openclaw_connections WHERE instance_id = $1 ORDER BY id`, instanceID)
	if err != nil {
		return err
	}
	var records []openClawConnectionRow
	for rows.Next() {
		var row openClawConnectionRow
		if err := rows.Scan(&row.id, &row.kind, &row.status, &row.updatedAt); err != nil {
			_ = rows.Close()
			return err
		}
		records = append(records, row)
	}
	_ = rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	var failures []error
	for _, change := range planOpenClawConnections(records, channels, time.Now()) {
		var err error
		switch change.action {
		case "connect":
			_, err = s.db.ExecContext(ctx, `UPDATE openclaw_connections SET status = $1, updated_at = NOW() WHERE id = $2 AND instance_id = $3`, OpenClawConnectionConnected, change.id, instanceID)
		case "disconnect":
			_, err = s.db.ExecContext(ctx, `UPDATE openclaw_connections SET status = $1, updated_at = NOW() WHERE id = $2 AND instance_id = $3`, OpenClawConnectionDisconnected, change.id, instanceID)
		case "expire":
			// Only a record still pending: a customer who finished the set-up meanwhile keeps it.
			_, err = s.db.ExecContext(ctx, `DELETE FROM openclaw_connections WHERE id = $1 AND instance_id = $2 AND status = $3`, change.id, instanceID, OpenClawConnectionPending)
		case "add":
			_, err = s.db.ExecContext(ctx, `
				INSERT INTO openclaw_connections (instance_id, kind, status, label)
				SELECT $1, $2, $3, '' WHERE NOT EXISTS (SELECT 1 FROM openclaw_connections WHERE instance_id = $1 AND kind = $2)`,
				instanceID, change.kind, OpenClawConnectionConnected)
		}
		if err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}

// ReconcileConnections runs reconcileInstanceConnections for every workspace not queued for deletion.
func (s *OpenClawService) ReconcileConnections(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, `SELECT id, tenant_slug, status FROM openclaw_instances WHERE deletion_scheduled_at IS NULL ORDER BY id`)
	if err != nil {
		return err
	}
	type instance struct {
		id     int64
		tenant string
		live   bool
	}
	var instances []instance
	for rows.Next() {
		var item instance
		var status string
		if err := rows.Scan(&item.id, &item.tenant, &status); err != nil {
			_ = rows.Close()
			return err
		}
		item.live = status == "ready" || status == "running"
		instances = append(instances, item)
	}
	_ = rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	var failures []error
	for _, item := range instances {
		if err := s.reconcileInstanceConnections(ctx, item.id, item.tenant, item.live); err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}

// StartConnectionReconciler keeps connection records true shortly after start and then on every interval.
func (s *OpenClawService) StartConnectionReconciler(initialDelay, interval time.Duration) {
	if s == nil || s.db == nil {
		return
	}
	if interval <= 0 {
		interval = 5 * time.Minute
	}
	go func() {
		timer := time.NewTimer(initialDelay)
		defer timer.Stop()
		for range timer.C {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
			_ = s.ReconcileConnections(ctx)
			cancel()
			timer.Reset(interval)
		}
	}()
}
