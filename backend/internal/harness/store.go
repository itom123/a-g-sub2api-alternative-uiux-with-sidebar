package harness

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

type rowScanner interface{ Scan(...any) error }
type rowQuery interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

const employeeColumns = `e.id::text,e.owner_id,e.name,e.team,e.status,e.api_key_id,e.group_id,
 e.key_fingerprint,e.images,e.security_version,e.version,e.pin_hash,e.pin_version,e.pin_failed,e.pin_locked,
 CASE WHEN position(k.key in k.name)=0 THEN k.name ELSE '' END,COALESCE(g.name,''),
 EXISTS (SELECT 1 FROM desktop_issued_keys i WHERE i.key_id=e.api_key_id),e.device_keys_only,
 e.device_keys_only OR EXISTS (SELECT 1 FROM harness_device_keys dk WHERE dk.employee_id=e.id)`

const employeeJoin = ` FROM harness_employees e LEFT JOIN api_keys k ON k.id=e.api_key_id
 LEFT JOIN groups g ON g.id=e.group_id `

func scanEmployee(row rowScanner) (*employeeRecord, error) {
	e := &employeeRecord{}
	err := row.Scan(&e.ID, &e.OwnerID, &e.Name, &e.Team, &e.Status, &e.KeyID, &e.GroupID,
		&e.Fingerprint, &e.Images, &e.SecurityVersion, &e.Version, &e.PINHash, &e.PINVersion, &e.Failed, &e.Locked,
		&e.KeyName, &e.GroupName, &e.issued, &e.DeviceKeysOnly, &e.KeyLocked)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, Denied
	}
	e.PINSet = e.PINHash != ""
	e.Devices = []Device{}
	return e, err
}

const ownerLockSQL = `SELECT 1 FROM users u
 JOIN harness_access_applications h ON h.user_id=u.id AND h.status='approved'
 JOIN user_allowed_groups a ON a.user_id=u.id
 JOIN groups g ON g.id=a.group_id
 WHERE u.id=$1 AND g.id=$2 AND u.status='active' AND u.deleted_at IS NULL
 AND u.applications_enabled=TRUE
 AND g.status='active' AND g.deleted_at IS NULL AND g.is_exclusive
 AND g.platform=$3 AND g.subscription_type=$4 FOR SHARE OF u,h,a,g`

// Hold the entitlement through the commit that releases a credential. A
// concurrent removal either commits first and denies the grant, or waits for
// commit and is enforced again on the very next request. Retirement uses its
// own proof-only path and never takes this lock.
func (b *Broker) lockOwner(ctx context.Context, q rowQuery, owner int64) error {
	if !b.Enabled() {
		return AccessUnavailable
	}
	var ok int
	err := q.QueryRowContext(ctx, ownerLockSQL,
		owner, b.groupID, service.PlatformComposite, service.SubscriptionTypeStandard).Scan(&ok)
	if err != nil {
		return AccessUnavailable
	}
	return nil
}

func (b *Broker) employee(ctx context.Context, q rowQuery, id string, owner int64, lock bool) (*employeeRecord, error) {
	suffix := ""
	if lock {
		if err := b.lockOwner(ctx, q, owner); err != nil {
			return nil, err
		}
		suffix = " FOR UPDATE OF e"
	}
	return scanEmployee(q.QueryRowContext(ctx, "SELECT "+employeeColumns+employeeJoin+
		" WHERE e.id=$1 AND ($2::bigint=0 OR e.owner_id=$2) AND e.status<>'deleted'"+suffix, id, owner))
}

const deviceColumns = `id,employee_id::text,owner_id,public_key,secret_hash,security_version,
 alias,hostname,os,app_version,status,version,registered_at,last_seen,COALESCE(device_key_id::text,''),
 (SELECT issued_at FROM harness_device_keys WHERE id=harness_devices.device_key_id)`

func scanDevice(row rowScanner) (*deviceRecord, error) {
	d := &deviceRecord{}
	err := row.Scan(&d.ID, &d.EmployeeID, &d.OwnerID, &d.PublicKey, &d.SecretHash, &d.SecurityVersion,
		&d.Alias, &d.Hostname, &d.OS, &d.AppVersion, &d.Status, &d.Version, &d.RegisteredAt, &d.LastSeen, &d.Generation, &d.IssuedAt)
	d.KeyMode = "legacy"
	if d.Generation != "" {
		d.KeyMode = "dedicated"
	}
	if errors.Is(err, sql.ErrNoRows) {
		return nil, Revoked
	}
	return d, err
}

func (b *Broker) deviceByID(ctx context.Context, id string) (*deviceRecord, error) {
	return scanDevice(b.db.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE id=$1", id))
}

// Transactions that touch several kinds of row always lock employee, request,
// device, session in that order. Re-read the device after acquiring its lock.
func transactionDevice(ctx context.Context, tx *sql.Tx, before *deviceRecord, e *employeeRecord) error {
	d, err := scanDevice(tx.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE id=$1 FOR UPDATE", before.ID))
	if err != nil {
		return err
	}
	if d.Status != "active" || d.SecretHash != before.SecretHash || d.Generation != before.Generation || d.SecurityVersion != e.SecurityVersion {
		return Reauthorize
	}
	return nil
}

func (b *Broker) deviceByToken(ctx context.Context, token string) (*deviceRecord, error) {
	if !validToken(token, "hgd1.") {
		return nil, Revoked
	}
	return scanDevice(b.db.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE secret_hash=$1", digest(token)))
}

func validToken(token, prefix string) bool {
	if !strings.HasPrefix(token, prefix) || len(token) != len(prefix)+43 {
		return false
	}
	return secretPattern.MatchString(token[len(prefix):])
}

func (b *Broker) employeeKey(ctx context.Context, e *employeeRecord) (*service.APIKey, error) {
	if e.issued {
		return nil, Reauthorize
	}
	if e.Status != "active" {
		return nil, Paused
	}
	g := b.ownerGroup(ctx, e.OwnerID)
	if g == nil {
		return nil, AccessUnavailable
	}
	k, err := b.keys.GetByID(ctx, e.KeyID)
	if err != nil && !errors.Is(err, service.ErrAPIKeyNotFound) {
		return nil, AccessUnavailable
	}
	if k == nil || k.UserID != e.OwnerID || k.GroupID == nil || *k.GroupID != e.GroupID || e.GroupID != b.groupID {
		return nil, b.invalidateBinding(ctx, e)
	}
	if digest(k.Key) != e.Fingerprint {
		// Persist the observed security transition. Reverting a key value later
		// must never revive a grant issued for an older security revision.
		_, updateErr := b.db.ExecContext(ctx, `UPDATE harness_employees SET key_fingerprint=$1,
 security_version=security_version+1,version=version+1,updated_at=NOW()
 WHERE id=$2 AND key_fingerprint=$3 AND security_version=$4`, digest(k.Key), e.ID, e.Fingerprint, e.SecurityVersion)
		if updateErr != nil {
			return nil, Unavailable
		}
		return nil, Reauthorize
	}
	if k.Key == "" || k.IsExpired() || !usableBillingKey(k, e.ID, e.DeviceKeysOnly) {
		return nil, b.invalidateBinding(ctx, e)
	}
	k.Group = g
	return k, nil
}

func (b *Broker) invalidateBinding(ctx context.Context, e *employeeRecord) error {
	_, err := b.db.ExecContext(ctx, `UPDATE harness_employees SET security_version=security_version+1,
 version=version+1,updated_at=NOW() WHERE id=$1 AND security_version=$2`, e.ID, e.SecurityVersion)
	if err != nil {
		return Unavailable
	}
	return Reauthorize
}

func (b *Broker) liveDevice(ctx context.Context, d *deviceRecord) (*employeeRecord, *service.APIKey, error) {
	if d.Status == "revoked" {
		return nil, nil, Revoked
	}
	if d.Status != "active" {
		return nil, nil, Paused
	}
	e, err := b.employee(ctx, b.db, d.EmployeeID, d.OwnerID, false)
	if err != nil {
		return nil, nil, Revoked
	}
	if d.SecurityVersion != e.SecurityVersion {
		return nil, nil, Reauthorize
	}
	if _, err := b.deviceCredential(ctx, b.db, d, e, ""); err != nil {
		return nil, nil, err
	}
	k, err := b.employeeKey(ctx, e)
	return e, k, err
}

func audit(ctx context.Context, tx *sql.Tx, owner int64, employee, device, action string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO harness_audit(owner_id,employee_id,device_id,action)
 VALUES($1,NULLIF($2,'')::uuid,NULLIF($3,''),$4)`, owner, employee, device, action)
	return err
}

func (b *Broker) expireRequests(ctx context.Context, owner int64) error {
	_, err := b.db.ExecContext(ctx, `UPDATE harness_requests SET state='expired',version=version+1,updated_at=NOW()
 WHERE owner_id=$1 AND state IN ('invited','pending','approved') AND expires_at<=NOW()`, owner)
	return err
}

const requestColumns = `r.id::text,r.employee_id::text,e.name,r.device_id,r.kind,r.state,r.matching_code,
 r.alias,r.hostname,r.os,r.app_version,r.expires_at,r.updated_at,r.version,r.replace_device_id`

func scanRequest(row rowScanner) (*Request, error) {
	r := &Request{}
	err := row.Scan(&r.ID, &r.EmployeeID, &r.EmployeeName, &r.DeviceID, &r.Kind, &r.State, &r.Code,
		&r.Alias, &r.Hostname, &r.OS, &r.AppVersion, &r.ExpiresAt, &r.UpdatedAt, &r.Version, &r.ReplaceDeviceID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, Denied
	}
	return r, err
}
