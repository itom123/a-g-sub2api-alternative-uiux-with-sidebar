package harness

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"

	"github.com/google/uuid"
)

// The random generation is an identifier, not a bearer. Domain separation
// keeps issuance independent from PIN hashes. Only the verifier is stored.
// A delivery retry can reconstruct the installation credential without
// persisting either it or the server-side key in a receipt.
func (b *Broker) deriveDeviceKey(e *employeeRecord, device, generation, request string) (string, string) {
	mac := hmac.New(sha256.New, []byte(b.pepper))
	_, _ = fmt.Fprintf(mac, "harness/device-key/v2\n%s\n%s\n%s\n%s\n%d\n%d\n%d", generation, request, device, e.ID, e.OwnerID, e.GroupID, e.KeyID)
	key := mac.Sum(nil)
	credential := hmac.New(sha256.New, key)
	_, _ = credential.Write([]byte("harness/installation/v2"))
	return digest(string(key)), "hgd1." + base64.RawURLEncoding.EncodeToString(credential.Sum(nil))
}

// Resolve the current key on every signed operation, including gateway calls.
// Never accept a cached authorization or the installation's public ID alone.
func (b *Broker) deviceCredential(ctx context.Context, q rowQuery, d *deviceRecord, e *employeeRecord, delivery string) (string, error) {
	if d.Generation == "" {
		if e.DeviceKeysOnly || delivery != "" {
			return "", Revoked
		}
		return "", nil
	}
	var request, verifier string
	err := q.QueryRowContext(ctx, `SELECT k.request_id::text,k.verifier FROM harness_device_keys k
 JOIN harness_devices d ON d.device_key_id=k.id AND d.id=k.device_id AND d.employee_id=k.employee_id
 WHERE k.id=$1 AND k.device_id=$2 AND k.employee_id=$3 AND k.owner_id=$4 AND k.group_id=$5
 AND k.billing_key_id=$6 AND k.retired_at IS NULL AND d.status='active' AND d.secret_hash=$7`,
		d.Generation, d.ID, e.ID, e.OwnerID, e.GroupID, e.KeyID, d.SecretHash).Scan(&request, &verifier)
	if errors.Is(err, sql.ErrNoRows) {
		return "", Revoked
	}
	if err != nil {
		return "", Unavailable
	}
	want, token := b.deriveDeviceKey(e, d.ID, d.Generation, request)
	if !hmac.Equal([]byte(want), []byte(verifier)) || !hmac.Equal([]byte(digest(token)), []byte(d.SecretHash)) ||
		(delivery != "" && delivery != request) {
		return "", Revoked
	}
	return token, nil
}

// The employee and request are already locked. Serializing on the installation
// makes two concurrent approvals for the same previous version mutually exclusive.
func (b *Broker) issueDeviceKey(ctx context.Context, tx *sql.Tx, e *employeeRecord, p *requestSecret) (string, string, bool, error) {
	rotated := false
	if p.ReplaceDevice != "" {
		prior, err := scanDevice(tx.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE id=$1 FOR UPDATE", p.ReplaceDevice))
		if err != nil || prior.EmployeeID != e.ID || prior.OwnerID != e.OwnerID || prior.Version != p.ReplaceVersion {
			return "", "", false, Conflict
		}
		// The existing audit event distinguishes an actual rotation from
		// a fresh grant for a paused, superseded or already retired target.
		rotated = prior.Status == "active" && prior.SecurityVersion == e.SecurityVersion
		if p.Device != prior.ID {
			// A reinstall may have lost its signing identity. Retain the old
			// installation and usage while retiring only its authorization.
			if _, err = tx.ExecContext(ctx, `UPDATE harness_devices SET status='revoked',version=version+1 WHERE id=$1`, prior.ID); err != nil {
				return "", "", false, err
			}
			if _, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE device_id=$1`, prior.ID); err != nil {
				return "", "", false, err
			}
		} else if prior.PublicKey != p.Public {
			return "", "", false, Denied
		}
		if _, err = tx.ExecContext(ctx, `UPDATE harness_device_keys SET retired_at=NOW()
 WHERE device_id=$1 AND employee_id=$2 AND retired_at IS NULL`, prior.ID, e.ID); err != nil {
			return "", "", false, err
		}
	} else if p.ReplaceVersion != 0 {
		return "", "", false, Conflict
	}
	generation := uuid.NewString()
	verifier, token := b.deriveDeviceKey(e, p.Device, generation, p.ID)
	_, err := tx.ExecContext(ctx, `INSERT INTO harness_device_keys(id,request_id,device_id,employee_id,owner_id,group_id,billing_key_id,verifier)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, generation, p.ID, p.Device, e.ID, e.OwnerID, e.GroupID, e.KeyID, verifier)
	if err != nil {
		return "", "", false, err
	}
	return generation, token, rotated, nil
}
