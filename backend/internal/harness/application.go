package harness

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
)

type Application struct {
	Revision    int64     `json:"revision"`
	Status      string    `json:"status"`
	Reason      string    `json:"reason"`
	RequestedAt time.Time `json:"requested_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

func (b *Broker) application(ctx context.Context, uid int64) (Application, error) {
	var a Application
	err := b.db.QueryRowContext(ctx, `SELECT revision,status,reason,requested_at,updated_at FROM harness_access_applications WHERE user_id=$1`, uid).Scan(&a.Revision, &a.Status, &a.Reason, &a.RequestedAt, &a.UpdatedAt)
	if err == sql.ErrNoRows {
		return Application{Status: "none"}, nil
	}
	return a, err
}

func (b *Broker) ApplicationState(ctx context.Context, uid int64) (Application, error) {
	return b.application(ctx, uid)
}

func (b *Broker) RequestApplication(ctx context.Context, uid int64, reason string) (Application, error) {
	reason = strings.TrimSpace(reason)
	if len([]rune(reason)) > 500 {
		return Application{}, Invalid
	}
	_, err := b.db.ExecContext(ctx, `INSERT INTO harness_access_applications(user_id,status,reason) VALUES($1,'pending',$2) ON CONFLICT(user_id) DO UPDATE SET status='pending',reason=EXCLUDED.reason,revision=harness_access_applications.revision+1,requested_at=NOW(),decided_at=NULL,decided_by=NULL,updated_at=NOW() WHERE harness_access_applications.status IN ('rejected','revoked')`, uid, reason)
	if err != nil {
		return Application{}, err
	}
	return b.application(ctx, uid)
}

func (b *Broker) ReviewApplication(ctx context.Context, uid, adminID int64, action string, expectedRevision int64) (Application, error) {
	if uid <= 0 || adminID <= 0 || expectedRevision <= 0 {
		return Application{}, Invalid
	}
	if action != "approve" && action != "reject" && action != "revoke" {
		return Application{}, Invalid
	}
	status := map[string]string{"approve": "approved", "reject": "rejected", "revoke": "revoked"}[action]
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return Application{}, err
	}
	defer func() { _ = tx.Rollback() }()
	var currentRevision int64
	var currentStatus string
	err = tx.QueryRowContext(ctx, `SELECT revision,status FROM harness_access_applications WHERE user_id=$1 FOR UPDATE`, uid).Scan(&currentRevision, &currentStatus)
	if errors.Is(err, sql.ErrNoRows) {
		return Application{}, Invalid
	}
	if err != nil {
		return Application{}, err
	}
	if currentRevision != expectedRevision {
		return Application{}, Conflict
	}
	valid := ((action == "approve" || action == "reject") && currentStatus == "pending") || (action == "revoke" && currentStatus == "approved")
	if !valid {
		return Application{}, Conflict
	}
	if _, err = tx.ExecContext(ctx, `UPDATE harness_access_applications SET status=$1,decided_at=NOW(),decided_by=$2,revision=revision+1,updated_at=NOW() WHERE user_id=$3`, status, adminID, uid); err != nil {
		return Application{}, err
	}
	if err = tx.Commit(); err != nil {
		return Application{}, err
	}
	return b.application(ctx, uid)
}
