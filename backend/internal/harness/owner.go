package harness

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/desktopkeys"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
)

const employeeKeyEligibility = ` k.status IN ('active','quota_exhausted')
 AND (k.expires_at IS NULL OR k.expires_at>NOW()) AND` + desktopkeys.Assignable

type KeyOption struct {
	ID        int64   `json:"id"`
	Name      string  `json:"name"`
	GroupID   int64   `json:"group_id"`
	GroupName string  `json:"group_name"`
	Limit     float64 `json:"limit"`
	Used      float64 `json:"used"`
}

type Audit struct {
	EmployeeID string    `json:"employee_id"`
	DeviceID   string    `json:"device_id"`
	Action     string    `json:"action"`
	At         time.Time `json:"at"`
}

// AssignmentGroup is only returned in the privately authorized owner snapshot.
// An empty eligible-key list still needs a real group name for setup.
type AssignmentGroup struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Images bool   `json:"images"`
}

type Snapshot struct {
	Employees  []Employee  `json:"employees"`
	Keys       []KeyOption `json:"keys"`
	Requests   []Request   `json:"requests"`
	Audit      []Audit     `json:"audit"`
	ObservedAt time.Time   `json:"observed_at"`
	UsageFrom  time.Time   `json:"usage_from"`

	AssignmentGroup AssignmentGroup `json:"assignment_group"`
}

func (b *Broker) OwnerSnapshot(ctx context.Context, owner int64) (*Snapshot, error) {
	if !b.OwnerEligible(ctx, owner) {
		return nil, Denied
	}
	if err := b.expireRequests(ctx, owner); err != nil {
		return nil, err
	}
	out := &Snapshot{Employees: []Employee{}, Keys: []KeyOption{}, Requests: []Request{}, Audit: []Audit{}, ObservedAt: b.now(), UsageFrom: b.now().Add(-30 * 24 * time.Hour)}
	rows, err := b.db.QueryContext(ctx, "SELECT "+employeeColumns+employeeJoin+" WHERE e.owner_id=$1 AND e.status<>'deleted' ORDER BY e.created_at,e.id", owner)
	if err != nil {
		return nil, err
	}
	var records []*employeeRecord
	for rows.Next() {
		e, e1 := scanEmployee(rows)
		if e1 != nil {
			_ = rows.Close()
			return nil, e1
		}
		records = append(records, e)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return nil, err
	}
	for _, e := range records {
		// Paused employees still have a key quota; key lookup never serializes
		// the owner's User object or the raw key.
		if k, e1 := b.keys.GetByID(ctx, e.KeyID); !e.issued && e1 == nil && k != nil && k.UserID == owner {
			if limits, e2 := b.keys.GetRateLimitData(ctx, k.ID); e2 == nil && (limits != nil || !k.HasRateLimits()) {
				q := employeeQuota(e.ID, k, limits, b.now())
				e.Quota = &q
			}
		}
		out.Employees = append(out.Employees, e.Employee)
	}
	rows, err = b.db.QueryContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE owner_id=$1 ORDER BY registered_at DESC", owner)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		d, e1 := scanDevice(rows)
		if e1 != nil {
			_ = rows.Close()
			return nil, e1
		}
		for i := range out.Employees {
			if out.Employees[i].ID == d.EmployeeID {
				d.Reauthorize = d.SecurityVersion != out.Employees[i].SecurityVersion
				out.Employees[i].Devices = append(out.Employees[i].Devices, d.Device)
			}
		}
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return nil, err
	}
	// Only server-derived session attribution can identify a computer. Other
	// key calls stay unattributed, so the same-period key totals reconcile.
	rows, err = b.db.QueryContext(ctx, `SELECT e.id::text,COALESCE(d.id,''),COUNT(u.id),COALESCE(SUM(u.actual_cost),0)
 FROM harness_employees e JOIN usage_logs u ON u.user_id=e.owner_id AND u.api_key_id=e.api_key_id
 LEFT JOIN harness_devices d ON d.employee_id=e.id AND d.owner_id=e.owner_id
 AND (u.session_id='harness-v1/'||e.id::text||'/'||d.id OR EXISTS (
 SELECT 1 FROM harness_device_keys dk WHERE dk.device_id=d.id AND dk.employee_id=e.id AND dk.billing_key_id=e.api_key_id
 AND u.session_id='harness-v1/'||e.id::text||'/'||d.id||'/'||dk.id::text))
 WHERE e.owner_id=$1 AND e.status<>'deleted' AND u.created_at >= $2 AND u.created_at < $3
 GROUP BY e.id,d.id`, owner, out.UsageFrom, out.ObservedAt)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var eid, did string
		var count int64
		var cost float64
		if err = rows.Scan(&eid, &did, &count, &cost); err != nil {
			_ = rows.Close()
			return nil, err
		}
		for i := range out.Employees {
			e := &out.Employees[i]
			if e.ID != eid {
				continue
			}
			e.Usage30d += cost
			if did == "" {
				e.Unattributed30d += cost
			}
			for j := range e.Devices {
				if e.Devices[j].ID == did {
					e.Devices[j].Usage30d, e.Devices[j].Requests30d = cost, count
				}
			}
		}
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return nil, err
	}
	rows, err = b.db.QueryContext(ctx, `SELECT k.id,k.name,k.group_id,g.name,k.quota,k.quota_used
 FROM api_keys k JOIN groups g ON g.id=k.group_id AND g.status='active' AND g.deleted_at IS NULL
 WHERE k.user_id=$2 AND k.group_id=$3 AND k.deleted_at IS NULL
 AND`+employeeKeyEligibility+` ORDER BY k.id`, b.cutover, owner, b.groupID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var k KeyOption
		if err = rows.Scan(&k.ID, &k.Name, &k.GroupID, &k.GroupName, &k.Limit, &k.Used); err != nil {
			_ = rows.Close()
			return nil, err
		}
		out.Keys = append(out.Keys, k)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return nil, err
	}
	rows, err = b.db.QueryContext(ctx, "SELECT "+requestColumns+` FROM harness_requests r JOIN harness_employees e ON e.id=r.employee_id
 WHERE r.owner_id=$1 AND r.updated_at>NOW()-INTERVAL '1 day' ORDER BY r.updated_at DESC,r.id`, owner)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		r, e1 := scanRequest(rows)
		if e1 != nil {
			_ = rows.Close()
			return nil, e1
		}
		out.Requests = append(out.Requests, *r)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return nil, err
	}
	rows, err = b.db.QueryContext(ctx, `SELECT COALESCE(employee_id::text,''),COALESCE(device_id,''),action,created_at
 FROM harness_audit WHERE owner_id=$1 ORDER BY id DESC LIMIT 100`, owner)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var a Audit
		if err = rows.Scan(&a.EmployeeID, &a.DeviceID, &a.Action, &a.At); err != nil {
			return nil, err
		}
		out.Audit = append(out.Audit, a)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	group := b.ownerGroup(ctx, owner)
	if group == nil {
		return nil, Denied
	}
	out.AssignmentGroup = AssignmentGroup{ID: group.ID, Name: group.Name, Images: group.AllowImageGeneration}
	return out, nil
}

type EmployeeEdit struct {
	Name        string                       `json:"name"`
	Team        string                       `json:"team"`
	KeyID       int64                        `json:"key_id"`
	Status      string                       `json:"status"`
	Images      bool                         `json:"images"`
	Version     int64                        `json:"version"`
	Reauthorize bool                         `json:"reauthorize"`
	KeyMode     string                       `json:"key_mode,omitempty"`
	GroupID     int64                        `json:"group_id,omitempty"`
	Limits      *service.APIKeyLimitSnapshot `json:"limits,omitempty"`
	ExpiresAt   *time.Time                   `json:"expires_at,omitempty"`
}

func (b *Broker) lockAssignableKey(ctx context.Context, tx *sql.Tx, id, owner, group int64) error {
	var ok bool
	err := tx.QueryRowContext(ctx, `SELECT TRUE FROM api_keys k
 WHERE k.id=$2 AND k.user_id=$3 AND k.group_id=$4 AND k.deleted_at IS NULL
 AND`+employeeKeyEligibility+` FOR SHARE OF k`, b.cutover, id, owner, group).Scan(&ok)
	if errors.Is(err, sql.ErrNoRows) {
		return Denied
	}
	return err
}

func (b *Broker) EditEmployee(ctx context.Context, owner int64, id string, in EmployeeEdit) (string, error) {
	if !b.Enabled() {
		return "", Unavailable
	}
	if !label(in.Name, 80, false) || !label(in.Team, 80, true) ||
		(in.Status != "active" && in.Status != "paused" && in.Status != "deleted") {
		return "", Invalid
	}
	g := b.ownerGroup(ctx, owner)
	if g == nil || in.Images && !g.AllowImageGeneration {
		return "", Denied
	}
	if id == "" && in.KeyMode == "dedicated" {
		return b.createLedgerEmployee(ctx, owner, in)
	}
	if in.KeyID <= 0 || in.KeyMode != "" || in.GroupID != 0 || in.Limits != nil || in.ExpiresAt != nil {
		return "", Invalid
	}
	k, err := b.keys.GetByID(ctx, in.KeyID)
	if err != nil || k == nil || k.UserID != owner || k.GroupID == nil || *k.GroupID != b.groupID || k.IsExpired() {
		return "", Denied
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback() }()
	var e *employeeRecord
	if id != "" {
		e, err = b.employee(ctx, tx, id, owner, true)
		if err != nil {
			return "", err
		}
		if e.Version != in.Version {
			return "", Conflict
		}
	} else if err = b.lockOwner(ctx, tx, owner); err != nil {
		return "", err
	}
	if (e != nil && e.KeyLocked && k.ID != e.KeyID) || !usableBillingKey(k, id, e != nil && e.DeviceKeysOnly) {
		return "", Denied
	}
	if e != nil && e.DeviceKeysOnly {
		err = lockBillingKey(ctx, tx, e)
	} else {
		err = b.lockAssignableKey(ctx, tx, k.ID, owner, b.groupID)
	}
	if err != nil {
		return "", err
	}
	if id == "" {
		id = uuid.NewString()
		_, err = tx.ExecContext(ctx, `INSERT INTO harness_employees(id,owner_id,name,team,status,api_key_id,group_id,key_fingerprint,images)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, id, owner, in.Name, in.Team, in.Status, k.ID, b.groupID, digest(k.Key), in.Images)
	} else {
		changed := in.Reauthorize || e.KeyID != k.ID || e.GroupID != b.groupID || e.Fingerprint != digest(k.Key) || (!e.Images && in.Images) || in.Status == "deleted"
		_, err = tx.ExecContext(ctx, `UPDATE harness_employees SET name=$1,team=$2,status=$3,api_key_id=$4,
 key_fingerprint=$5,images=$6,security_version=security_version+CASE WHEN $7 THEN 1 ELSE 0 END,
 version=version+1,group_id=$10,updated_at=NOW() WHERE id=$8 AND owner_id=$9`, in.Name, in.Team, in.Status, k.ID, digest(k.Key), in.Images, changed, id, owner, b.groupID)
		if err == nil && (changed || in.Status != "active") {
			_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='cancelled',version=version+1,updated_at=NOW() WHERE employee_id=$1 AND state IN ('invited','pending','approved')`, id)
		}
		if err == nil && in.Status == "deleted" {
			_, err = tx.ExecContext(ctx, `UPDATE harness_devices SET status='revoked',version=version+1 WHERE employee_id=$1`, id)
		}
		if err == nil && (changed || in.Status != "active") {
			_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE employee_id=$1`, id)
		}
	}
	if err != nil {
		return "", Conflict
	}
	if err = audit(ctx, tx, owner, id, "", "employee.update"); err != nil {
		return "", err
	}
	return id, tx.Commit()
}

type EmployeeStatusEdit struct {
	Status  string `json:"status"`
	Version int64  `json:"version"`
}

// Retiring staff must remain possible even if their former key no longer
// exists. This narrow operation cannot assign a key or widen permissions.
func (b *Broker) ChangeEmployeeStatus(ctx context.Context, owner int64, id string, in EmployeeStatusEdit) error {
	if in.Status != "active" && in.Status != "paused" && in.Status != "deleted" {
		return Invalid
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	e, err := b.employee(ctx, tx, id, owner, true)
	if err != nil {
		return err
	}
	if e.Version != in.Version {
		return Conflict
	}
	if in.Status == "active" {
		if e.DeviceKeysOnly {
			err = lockBillingKey(ctx, tx, e)
		} else {
			err = b.lockAssignableKey(ctx, tx, e.KeyID, owner, b.groupID)
		}
		if err != nil {
			return err
		}
		// Resume never reinstates an unusable or replaced key.
		// employeeKey can persist an invalid epoch; avoid a nested write while this
		// employee is locked. Read and validate the actual binding here instead.
		k, er := b.keys.GetByID(ctx, e.KeyID)
		if er != nil || k == nil || k.UserID != owner || k.GroupID == nil || *k.GroupID != b.groupID || e.GroupID != b.groupID || k.IsExpired() || !usableBillingKey(k, e.ID, e.DeviceKeysOnly) || digest(k.Key) != e.Fingerprint {
			return Reauthorize
		}
		if !b.OwnerEligible(ctx, owner) {
			return AccessUnavailable
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_employees SET status=$1::text,version=version+1,
 security_version=security_version+CASE WHEN $1::text='deleted' THEN 1 ELSE 0 END,updated_at=NOW() WHERE id=$2`, in.Status, id)
	if err == nil && in.Status != "active" {
		_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='cancelled',version=version+1,updated_at=NOW() WHERE employee_id=$1 AND state IN ('invited','pending','approved')`, id)
	}
	if err == nil && in.Status == "deleted" {
		_, err = tx.ExecContext(ctx, `UPDATE harness_devices SET status='revoked',version=version+1 WHERE employee_id=$1`, id)
	}
	if err == nil && in.Status != "active" {
		_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE employee_id=$1`, id)
	}
	if err != nil {
		return err
	}
	if err = audit(ctx, tx, owner, id, "", "employee."+in.Status); err != nil {
		return err
	}
	return tx.Commit()
}

type LimitsEdit struct {
	ExpectedLimits *service.APIKeyLimitSnapshot `json:"expected_limits"`

	KeyID     int64    `json:"key_id"`
	Unlimited bool     `json:"unlimited"`
	Version   int64    `json:"version"`
	Quota     *float64 `json:"quota"`
	FiveHours *float64 `json:"rate_limit_5h"`
	Day       *float64 `json:"rate_limit_1d"`
	Week      *float64 `json:"rate_limit_7d"`
}

func (b *Broker) EditLimits(ctx context.Context, owner int64, id string, in LimitsEdit) error {
	if in.Version <= 0 || owner <= 0 || in.KeyID <= 0 || !in.ExpectedLimits.Valid() {
		return Invalid
	}
	// Missing fields must not silently remove a spending limit.
	for _, v := range []*float64{in.Quota, in.FiveHours, in.Day, in.Week} {
		if v == nil || *v < 0 || math.IsNaN(*v) || math.IsInf(*v, 0) {
			return Invalid
		}
	}
	if in.Unlimited != (*in.Quota == 0 && *in.FiveHours == 0 && *in.Day == 0 && *in.Week == 0) {
		return Invalid
	}
	if !b.Enabled() || b.client == nil {
		return Unavailable
	}
	if !b.OwnerEligible(ctx, owner) {
		return Denied
	}
	tx, err := b.client.Tx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	ctx = dbent.NewTxContext(ctx, tx)
	client := tx.Client()
	// Serialize concurrent owner edits and key reassignment. Never reset the
	// running usage counters, which are shared by all approved installations.
	expected := in.ExpectedLimits
	rows, err := client.QueryContext(ctx, `SELECT e.version,e.api_key_id,e.key_fingerprint,e.device_keys_only,
 k.quota=$4::numeric AND k.rate_limit_5h=$5::numeric AND k.rate_limit_1d=$6::numeric AND k.rate_limit_7d=$7::numeric
 FROM harness_employees e JOIN api_keys k ON k.id=e.api_key_id
 JOIN users u ON u.id=e.owner_id AND u.applications_enabled AND u.status='active' AND u.deleted_at IS NULL
 JOIN harness_access_applications h ON h.user_id=u.id AND h.status='approved'
 JOIN user_allowed_groups a ON a.user_id=u.id AND a.group_id=e.group_id
 JOIN groups g ON g.id=a.group_id AND g.status='active' AND g.deleted_at IS NULL
 WHERE e.id=$1 AND e.owner_id=$2 AND e.status<>'deleted' AND e.group_id=$3
 AND g.is_exclusive AND g.platform=$8 AND g.subscription_type=$9
 AND k.user_id=e.owner_id AND k.group_id=e.group_id AND k.deleted_at IS NULL
 AND`+desktopkeys.Unissued+` FOR UPDATE OF e,k FOR SHARE OF u,h,a,g`, id, owner, b.groupID,
		expected.Quota, expected.RateLimit5h, expected.RateLimit1d, expected.RateLimit7d,
		service.PlatformComposite, service.SubscriptionTypeStandard)
	if err != nil {
		return err
	}
	var version, keyID int64
	var fingerprint string
	var unchanged, dedicated bool
	if !rows.Next() {
		_ = rows.Close()
		if err = rows.Err(); err != nil {
			return err
		}
		return Denied
	}
	if err = rows.Scan(&version, &keyID, &fingerprint, &dedicated, &unchanged); err != nil {
		_ = rows.Close()
		return err
	}
	if err = rows.Close(); err != nil {
		return err
	}
	if !unchanged || version != in.Version || keyID != in.KeyID {
		return Conflict
	}
	var key *service.APIKey
	if dedicated {
		editor, ok := b.keys.(interface {
			UpdateHarnessLimits(context.Context, int64, int64, string, service.APIKeyLimitSnapshot) (*service.APIKey, error)
		})
		if !ok {
			return Unavailable
		}
		key, err = editor.UpdateHarnessLimits(ctx, keyID, owner, id, service.APIKeyLimitSnapshot{
			Quota: in.Quota, RateLimit5h: in.FiveHours, RateLimit1d: in.Day, RateLimit7d: in.Week,
		})
	} else {
		key, err = b.keys.Update(ctx, keyID, owner, service.UpdateAPIKeyRequest{
			Quota: in.Quota, RateLimit5h: in.FiveHours, RateLimit1d: in.Day, RateLimit7d: in.Week,
		})
	}
	if err != nil || key == nil || key.ID != keyID || key.UserID != owner || key.GroupID == nil ||
		*key.GroupID != b.groupID || key.Key == "" || digest(key.Key) != fingerprint {
		return Denied
	}
	if _, err = client.ExecContext(ctx, `UPDATE harness_employees SET version=version+1,updated_at=NOW() WHERE id=$1 AND owner_id=$2`, id, owner); err != nil {
		return err
	}
	if _, err = client.ExecContext(ctx, `INSERT INTO harness_audit(owner_id,employee_id,action) VALUES($1,$2,'employee.limits')`, owner, id); err != nil {
		return err
	}
	return tx.Commit()
}

type DeviceEdit struct {
	Alias   string `json:"alias"`
	Status  string `json:"status"`
	Version int64  `json:"version"`
}

func (b *Broker) EditDevice(ctx context.Context, owner int64, id string, in DeviceEdit) error {
	if !label(in.Alias, 80, true) || (in.Status != "active" && in.Status != "paused" && in.Status != "revoked") {
		return Invalid
	}
	before, err := b.deviceByID(ctx, id)
	if err != nil || before.OwnerID != owner {
		return Denied
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err = b.employee(ctx, tx, before.EmployeeID, owner, true); err != nil {
		return err
	}
	d, err := scanDevice(tx.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE id=$1 AND owner_id=$2 FOR UPDATE", id, owner))
	if err != nil {
		return Denied
	}
	if d.Version != in.Version {
		return Conflict
	}
	if d.Status == "revoked" && in.Status != "revoked" {
		return Reauthorize
	}
	if in.Status != "active" {
		_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='cancelled',version=version+1,updated_at=NOW() WHERE (device_id=$1 OR replace_device_id=$1) AND state IN ('invited','pending','approved')`, id)
		if err != nil {
			return err
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_devices SET alias=$1,status=$2,version=version+1 WHERE id=$3 AND owner_id=$4`, in.Alias, in.Status, id, owner)
	if err == nil && in.Status != "active" {
		_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE device_id=$1`, id)
	}
	if err != nil {
		return err
	}
	if err = audit(ctx, tx, owner, d.EmployeeID, id, "device."+in.Status); err != nil {
		return err
	}
	return tx.Commit()
}

type Invitation struct {
	ID        string    `json:"request_id"`
	Token     string    `json:"invitation"`
	ExpiresAt time.Time `json:"expires_at"`
}

func (b *Broker) Invite(ctx context.Context, owner int64, employee string) (*Invitation, error) {
	return b.inviteDevice(ctx, owner, employee, "", 0)
}

func (b *Broker) inviteDevice(ctx context.Context, owner int64, employee, target string, version int64) (*Invitation, error) {
	if (target == "") != (version == 0) || version < 0 {
		return nil, Invalid
	}
	if target != "" {
		d, err := b.deviceByID(ctx, target)
		if err != nil || d.OwnerID != owner || d.EmployeeID != employee || d.Version != version {
			return nil, Conflict
		}
	}
	e, err := b.employee(ctx, b.db, employee, owner, false)
	if err != nil {
		return nil, err
	}
	if _, err = b.employeeKey(ctx, e); err != nil {
		return nil, err
	}
	i := &Invitation{ID: uuid.NewString(), Token: "hgi1." + randomSecret(), ExpiresAt: b.now().Add(5 * time.Minute)}
	_, err = b.db.ExecContext(ctx, `INSERT INTO harness_requests(id,owner_id,employee_id,kind,state,invite_hash,security_version,expires_at,replace_device_id,replace_version)
 VALUES($1,$2,$3,'pairing','invited',$4,$5,$6,$7,$8)`, i.ID, owner, e.ID, digest(i.Token), e.SecurityVersion, i.ExpiresAt, target, version)
	return i, err
}

func (b *Broker) Decide(ctx context.Context, owner int64, id string, version int64, decision string) (*Request, error) {
	if decision != "approve" && decision != "deny" {
		return nil, Invalid
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	p, err := scanRequestSecret(tx.QueryRowContext(ctx, "SELECT "+requestSecretColumns+" FROM harness_requests WHERE id=$1 AND owner_id=$2", id, owner))
	if err != nil {
		return nil, err
	}
	e, err := b.employee(ctx, tx, p.Employee, owner, true)
	if err != nil {
		return nil, err
	}
	r, err := scanRequest(tx.QueryRowContext(ctx, "SELECT "+requestColumns+` FROM harness_requests r JOIN harness_employees e ON e.id=r.employee_id
 WHERE r.id=$1 AND r.owner_id=$2 FOR UPDATE OF r`, id, owner))
	if err != nil {
		return nil, err
	}
	if (r.State == "pending" || r.State == "approved") && !b.now().Before(r.ExpiresAt) {
		r.State = "expired"
	} else if r.State != "pending" {
		return r, tx.Commit()
	} else if e.Status != "active" || e.SecurityVersion != p.Security {
		r.State = "cancelled"
	} else {
		if r.Version != version {
			return nil, Conflict
		}
		r.State = "denied"
		if decision == "approve" {
			r.State = "approved"
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state=$1,version=version+1,updated_at=NOW() WHERE id=$2`, r.State, id)
	if err != nil {
		return nil, err
	}
	if r.State == "approved" && r.Kind == "pin_reset" {
		_, err = tx.ExecContext(ctx, `UPDATE harness_employees SET pin_locked=TRUE,pin_version=pin_version+1,version=version+1 WHERE id=$1 AND owner_id=$2`, r.EmployeeID, owner)
		if err == nil {
			_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE employee_id=$1`, r.EmployeeID)
		}
		if err != nil {
			return nil, err
		}
	}
	if err = audit(ctx, tx, owner, r.EmployeeID, r.DeviceID, "request."+r.State); err != nil {
		return nil, err
	}
	r.Version++
	r.UpdatedAt = b.now()
	return r, tx.Commit()
}
