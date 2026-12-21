package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"io"
	"log/slog"
	"net/http"
	"time"
)

type mediaInventory struct {
	Jobs     json.RawMessage `json:"jobs"`
	Uploads  json.RawMessage `json:"uploads"`
	Used     int64           `json:"used_bytes"`
	Reserved int64           `json:"reserved_bytes"`
}

func (h *GlaudMediaHandler) syncInventory(ctx context.Context, workspace string) error {
	// Take a database lock before observing the worker. An older snapshot
	// cannot overwrite a newer one after concurrent requests or across AG nodes.
	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var present int
	if err = tx.QueryRowContext(ctx, `SELECT 1 FROM glaud_workspaces WHERE workspace_id=$1 FOR NO KEY UPDATE`, workspace).Scan(&present); err != nil {
		return err
	}
	resp, err := h.workerRequest(ctx, workspace, http.MethodGet, "inventory", nil, "", "", "")
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != 200 {
		return fmt.Errorf("worker inventory returned %d", resp.StatusCode)
	}
	var inv mediaInventory
	if err = json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&inv); err != nil {
		return err
	}
	if len(inv.Jobs) == 0 || inv.Jobs[0] != '[' || len(inv.Uploads) == 0 || inv.Uploads[0] != '[' || inv.Used < 0 || inv.Reserved < 0 {
		return errors.New("incomplete worker inventory")
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM glaud_media_jobs WHERE workspace_id=$1`, workspace); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO glaud_media_jobs(workspace_id,job_id,status,bytes,created_at,finished_at,source_expires_at,result_expires_at)
        SELECT $1,job_id,status,bytes,created_at,finished_at,source_expires_at,result_expires_at FROM jsonb_to_recordset($2::jsonb)
        AS i(job_id text,status text,bytes bigint,created_at timestamptz,finished_at timestamptz,source_expires_at timestamptz,result_expires_at timestamptz)`, workspace, string(inv.Jobs)); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM glaud_media_uploads WHERE workspace_id=$1`, workspace); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO glaud_media_uploads(workspace_id,upload_id,bytes,received_bytes,expires_at,job_id)
        SELECT $1,upload_id,bytes,"offset",to_timestamp(expires),job_id FROM jsonb_to_recordset($2::jsonb)
        AS i(upload_id text,bytes bigint,"offset" bigint,expires bigint,job_id text)`, workspace, string(inv.Uploads)); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO glaud_media_usage(workspace_id,used_bytes,reserved_bytes,observed_at)
        VALUES($1,$2,$3,NOW()) ON CONFLICT (workspace_id) DO UPDATE SET used_bytes=EXCLUDED.used_bytes,
        reserved_bytes=EXCLUDED.reserved_bytes,observed_at=EXCLUDED.observed_at`, workspace, inv.Used, inv.Reserved); err != nil {
		return err
	}
	return tx.Commit()
}

// RunMediaMaintenance reconciles cleanup and processing receipts and drains
// account-deletion tombstones even if no customer has a browser window open.
func (h *GlaudMediaHandler) RunMediaMaintenance(ctx context.Context) {
	if h.db == nil {
		return
	}
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		if err := h.maintain(ctx); err != nil && ctx.Err() == nil {
			// Avoid writing workspace IDs or recording information to routine logs.
			slog.Warn("Glaud media maintenance has outstanding work")
		}
		select {
		case <-ticker.C:
		case <-ctx.Done():
			return
		}
	}
}

func (h *GlaudMediaHandler) workspaceIDs(ctx context.Context, query string) ([]string, error) {
	rows, err := h.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (h *GlaudMediaHandler) maintain(ctx context.Context) error {
	if h.authority != nil {
		if err := h.authority.TrimExpiredRequests(ctx); err != nil {
			return err
		}
	}
	if h.client == nil {
		return nil
	}
	purges, err := h.workspaceIDs(ctx, `SELECT workspace_id FROM glaud_workspace_purges WHERE confirmed_at IS NULL ORDER BY requested_at`)
	if err != nil {
		return err
	}
	var pending error
	for _, w := range purges {
		r, e := h.workerRequest(ctx, w, http.MethodDelete, "workspace", nil, "", "", "")
		if e != nil {
			pending = e
			continue
		}
		var receipt struct {
			OK bool `json:"ok"`
		}
		e = json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&receipt)
		_ = r.Body.Close()
		if e != nil || r.StatusCode != 200 || !receipt.OK {
			pending = errors.New("workspace purge pending")
			continue
		}
		_, e = h.db.ExecContext(ctx, `UPDATE glaud_workspace_purges SET confirmed_at=NOW() WHERE workspace_id=$1 AND confirmed_at IS NULL`, w)
		if e != nil {
			pending = e
		}
	}
	ids, err := h.workspaceIDs(ctx, `SELECT w.workspace_id FROM glaud_workspaces w LEFT JOIN glaud_media_usage m ON m.workspace_id=w.workspace_id
        WHERE w.approved OR m.used_bytes>0 OR m.reserved_bytes>0 ORDER BY m.observed_at NULLS FIRST`)
	if err != nil {
		return err
	}
	for _, w := range ids {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err = h.syncInventory(ctx, w); err != nil && !errors.Is(err, sql.ErrNoRows) {
			pending = err
		}
	}
	return pending
}
