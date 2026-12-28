package harness

import (
	"context"
	"encoding/json"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// legacyLocation reproduces JSON.stringify on the original four scalar
// fields. The resulting digest is a local directory name, never a credential.
func legacyLocation(previous, employee string, group int64) string {
	if !devicePattern.MatchString(previous) || employee == "" || group <= 0 || group > 9007199254740991 {
		return ""
	}
	raw, err := json.Marshal([]any{"employee-v1", previous, employee, group})
	if err != nil {
		return ""
	}
	return digest(string(raw))
}

// Called only after access has verified the signed request. Recheck the same
// session and generation in the snapshot that proves the direct predecessor.
// The consumed request supplies the relationship, never names or time order.
// Request versions advance from invited (1) to pending, approved and
// consumed (4). Legacy pairings have no generation, so require exactly one
// consumed original in this employee's security epoch (which pins the group).
// Require the rotation audit, retirement and issuance to be writes from the
// same transaction. A rewrite or logical restore can lose that corroboration,
// in which case the optional hint is omitted and normal access is unaffected.
func (b *Broker) historyLocator(ctx context.Context, d *deviceRecord, e *employeeRecord, token string) string {
	if d.Generation == "" || e.GroupID != b.groupID || !b.Enabled() || !validToken(token, "hga1.") {
		return ""
	}
	// This optional lookup must not hold up the signed allowance indefinitely.
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	var previous, public string
	err := b.db.QueryRowContext(ctx, `SELECT MIN(r.replace_device_id),MIN(prev.public_key)
 FROM harness_device_keys k
 JOIN harness_sessions s ON s.device_key_id=k.id AND s.employee_id=k.employee_id AND s.device_id=k.device_id
 JOIN harness_employees e ON e.id=k.employee_id AND e.owner_id=k.owner_id AND e.group_id=k.group_id AND e.api_key_id=k.billing_key_id
 JOIN harness_devices d ON d.id=k.device_id AND d.device_key_id=k.id AND d.employee_id=e.id AND d.owner_id=e.owner_id
 JOIN harness_requests r ON r.id=k.request_id AND r.employee_id=e.id AND r.owner_id=e.owner_id AND r.device_id=d.id
 JOIN harness_devices prev ON prev.id=r.replace_device_id AND prev.employee_id=e.id AND prev.owner_id=e.owner_id
 JOIN harness_retired_credentials retired ON retired.device_id=prev.id AND retired.secret_hash=prev.secret_hash
 JOIN harness_audit a ON a.owner_id=e.owner_id AND a.employee_id=e.id AND a.device_id=d.id
   AND a.action='device.key.rotated' AND a.created_at=k.issued_at
 WHERE k.id=$1 AND k.employee_id=$2 AND k.device_id=$3 AND k.owner_id=$4 AND k.group_id=$5 AND k.billing_key_id=$6
 AND EXISTS (SELECT 1 FROM users u JOIN user_allowed_groups m ON m.user_id=u.id JOIN groups g ON g.id=m.group_id
   JOIN harness_access_applications h ON h.user_id=u.id AND h.status='approved'
   WHERE u.id=e.owner_id AND g.id=e.group_id AND u.applications_enabled AND u.status='active' AND u.deleted_at IS NULL
   AND g.status='active' AND g.deleted_at IS NULL AND g.is_exclusive AND g.platform=$9 AND g.subscription_type=$10)
 AND EXISTS (SELECT 1 FROM api_keys bill WHERE bill.id=k.billing_key_id AND bill.user_id=e.owner_id
   AND bill.group_id=e.group_id AND bill.deleted_at IS NULL AND (bill.expires_at IS NULL OR bill.expires_at>NOW())
   AND ((e.device_keys_only AND bill.status='harness_ledger') OR (NOT e.device_keys_only AND bill.status IN ('active','quota_exhausted'))))
 AND k.retired_at IS NULL AND s.access_hash=$7 AND NOT s.revoked AND s.expires_at>NOW()
 AND e.status='active' AND NOT e.pin_locked AND s.pin_version=e.pin_version AND d.status='active'
 AND e.security_version=$8 AND s.security_version=e.security_version AND d.security_version=e.security_version
 AND r.kind='pairing' AND r.state='consumed' AND r.device_key_version=2 AND r.security_version=e.security_version
 AND r.version=4 AND r.public_key=d.public_key AND r.replace_version>0 AND prev.id<>d.id AND prev.status='revoked'
 AND prev.version=r.replace_version+1 AND prev.security_version=e.security_version
 AND retired.retired_at=k.issued_at AND prev.xmin=k.xmin AND r.xmin=k.xmin AND retired.xmin=k.xmin AND a.xmin=k.xmin
 AND ((prev.device_key_id IS NULL AND NOT e.device_keys_only AND (
     SELECT COUNT(*)=1 AND BOOL_AND(original.public_key=prev.public_key AND original.owner_id=e.owner_id
       AND original.employee_id=e.id AND original.device_key_version=0 AND original.version=4 AND original.security_version=e.security_version)
     FROM harness_requests original WHERE original.device_id=prev.id AND original.kind='pairing' AND original.state='consumed'))
   OR EXISTS (SELECT 1 FROM harness_device_keys prior WHERE prior.id=prev.device_key_id AND prior.device_id=prev.id
     AND prior.employee_id=e.id AND prior.owner_id=k.owner_id AND prior.group_id=k.group_id
     AND prior.billing_key_id=k.billing_key_id AND prior.retired_at=k.issued_at AND prior.xmin=k.xmin))
 HAVING COUNT(*)=1`, d.Generation, e.ID, d.ID, e.OwnerID, e.GroupID, e.KeyID, digest(token), e.SecurityVersion,
		service.PlatformComposite, service.SubscriptionTypeStandard).Scan(&previous, &public)
	if err != nil {
		return ""
	}
	id, _, err := publicDeviceID(public)
	if err != nil || id != previous {
		return ""
	}
	return legacyLocation(previous, e.ID, e.GroupID)
}
