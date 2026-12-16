package harness

import (
	"context"
	"database/sql"
	"errors"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
)

type ledgerIssuer interface {
	CreateHarnessLedger(context.Context, int64, string, int64, service.APIKeyLimitSnapshot, *time.Time) (*service.APIKey, error)
}

func usableBillingKey(key *service.APIKey, employee string, dedicated bool) bool {
	if dedicated {
		return employee != "" && key.Status == harnessidentity.LedgerStatus && key.Key == harnessidentity.LedgerKey(employee)
	}
	return key.IsActive() || key.Status == service.StatusAPIKeyQuotaExhausted
}

// Recheck the exact billing binding under the same lock that issues a key.
// A legacy account key remains an ordinary, separately owned credential.
func lockBillingKey(ctx context.Context, tx *sql.Tx, e *employeeRecord) error {
	var k service.APIKey
	err := tx.QueryRowContext(ctx, `SELECT key,status FROM api_keys
 WHERE id=$1 AND user_id=$2 AND group_id=$3 AND deleted_at IS NULL
 AND (expires_at IS NULL OR expires_at>NOW()) FOR SHARE`, e.KeyID, e.OwnerID, e.GroupID).Scan(&k.Key, &k.Status)
	if errors.Is(err, sql.ErrNoRows) {
		return Reauthorize
	}
	if err != nil {
		return err
	}
	if digest(k.Key) != e.Fingerprint || !usableBillingKey(&k, e.ID, e.DeviceKeysOnly) {
		return Reauthorize
	}
	return nil
}

func (b *Broker) createLedgerEmployee(ctx context.Context, owner int64, in EmployeeEdit) (string, error) {
	if in.GroupID != b.groupID || in.KeyID != 0 || in.Version != 0 || in.Status == "deleted" || in.Reauthorize ||
		(in.ExpiresAt != nil && !in.ExpiresAt.After(b.now())) {
		return "", Invalid
	}
	zero := 0.0
	limits := service.APIKeyLimitSnapshot{Quota: &zero, RateLimit5h: &zero, RateLimit1d: &zero, RateLimit7d: &zero}
	if in.Limits != nil {
		if !in.Limits.Valid() {
			return "", Invalid
		}
		limits = *in.Limits
	}
	issuer, ok := b.keys.(ledgerIssuer)
	if !ok || b.client == nil || !b.admitted(owner) {
		return "", Unavailable
	}
	tx, err := b.client.Tx(ctx)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback() }()
	client := tx.Client()
	ctx = dbent.NewTxContext(ctx, tx)
	rows, err := client.QueryContext(ctx, ownerLockSQL, owner, b.groupID, service.PlatformComposite, service.SubscriptionTypeStandard)
	if err != nil {
		return "", err
	}
	eligible := rows.Next()
	if err = rows.Close(); err != nil {
		return "", err
	}
	if !eligible || rows.Err() != nil {
		return "", AccessUnavailable
	}
	id := uuid.NewString()
	key, err := issuer.CreateHarnessLedger(ctx, owner, id, b.groupID, limits, in.ExpiresAt)
	if errors.Is(err, service.ErrAPIKeyCountExceeded) || errors.Is(err, service.ErrAPIKeyCreateLimited) {
		return "", AssignmentBlocked
	}
	if err != nil {
		return "", err
	}
	if key == nil || key.ID <= 0 || key.UserID != owner || key.GroupID == nil || *key.GroupID != b.groupID || !usableBillingKey(key, id, true) {
		return "", Denied
	}
	if _, err = client.ExecContext(ctx, `INSERT INTO harness_employees
 (id,owner_id,name,team,status,api_key_id,group_id,key_fingerprint,images,device_keys_only)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)`, id, owner, in.Name, in.Team, in.Status, key.ID, b.groupID, digest(key.Key), in.Images); err != nil {
		return "", err
	}
	if _, err = client.ExecContext(ctx, `INSERT INTO harness_audit(owner_id,employee_id,action) VALUES($1,$2,'employee.created')`, owner, id); err != nil {
		return "", err
	}
	return id, tx.Commit()
}
