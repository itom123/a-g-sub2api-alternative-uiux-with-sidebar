package harness

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"
)

type PairStart struct {
	Invitation       string `json:"invitation"`
	PublicKey        string `json:"public_key"`
	ClientProtocol   int    `json:"client_protocol"`
	Alias            string `json:"alias"`
	Hostname         string `json:"hostname"`
	OS               string `json:"os"`
	AppVersion       string `json:"app_version"`
	DeviceKeyVersion int    `json:"device_key_version"`
}

type PairTicket struct {
	ID        string    `json:"request_id"`
	PollToken string    `json:"poll_token"`
	Code      string    `json:"matching_code"`
	ExpiresAt time.Time `json:"expires_at"`
	Interval  int       `json:"interval"`
}

type PairPoll struct {
	ID      string `json:"request_id"`
	Token   string `json:"poll_token"`
	Recover bool   `json:"recover,omitempty"`
}

type requestSecret struct {
	ID               string
	Owner            int64
	Employee         string
	Device           string
	Public           string
	State            string
	Kind             string
	Code             string
	Expires          time.Time
	Security         int64
	Alias            string
	Hostname         string
	OS               string
	App              string
	DeviceKeyVersion int
	ReplaceVersion   int64
	ReplaceDevice    string
}

func scanRequestSecret(row rowScanner) (*requestSecret, error) {
	r := &requestSecret{}
	err := row.Scan(&r.ID, &r.Owner, &r.Employee, &r.Device, &r.Public, &r.State, &r.Kind, &r.Code, &r.Expires, &r.Security, &r.Alias, &r.Hostname, &r.OS, &r.App, &r.DeviceKeyVersion, &r.ReplaceVersion, &r.ReplaceDevice)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, Expired
	}
	return r, err
}

const requestSecretColumns = `id::text,owner_id,employee_id::text,device_id,public_key,state,kind,matching_code,
 expires_at,security_version,alias,hostname,os,app_version,device_key_version,replace_version,replace_device_id`

func (b *Broker) PairStart(ctx context.Context, r *http.Request, body []byte, in PairStart) (*PairTicket, error) {
	if in.DeviceKeyVersion != 2 {
		return nil, UpgradeRequired
	}
	if in.ClientProtocol != 1 || !validToken(in.Invitation, "hgi1.") || !label(in.Alias, 80, true) || !label(in.Hostname, 80, true) || !label(in.AppVersion, 40, false) || (in.OS != "windows" && in.OS != "macos") {
		return nil, Invalid
	}
	id, _, err := publicDeviceID(in.PublicKey)
	if err != nil {
		return nil, err
	}
	if err = b.checkProof(ctx, r, body, in.PublicKey); err != nil {
		return nil, err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	var requestID, employeeID, state, target string
	var owner, security, replaceVersion int64
	var expires time.Time
	err = tx.QueryRowContext(ctx, `SELECT id::text,employee_id::text,owner_id,security_version,state,expires_at,replace_device_id,replace_version
 FROM harness_requests WHERE invite_hash=$1 AND kind='pairing' FOR UPDATE`, digest(in.Invitation)).Scan(&requestID, &employeeID, &owner, &security, &state, &expires, &target, &replaceVersion)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, Expired
	}
	if err != nil {
		return nil, err
	}
	if err = b.lockOwner(ctx, tx, owner); err != nil {
		return nil, err
	}
	if state != "invited" {
		return nil, Used
	}
	if !b.now().Before(expires) {
		return nil, Expired
	}
	e, err := b.employee(ctx, tx, employeeID, owner, false)
	if err != nil {
		return nil, err
	}
	if e.GroupID != b.groupID || e.Status != "active" || e.SecurityVersion != security {
		return nil, Reauthorize
	}
	// Existing installation identities cannot silently change employee/owner.
	var priorEmployee string
	var version int64
	err = tx.QueryRowContext(ctx, `SELECT employee_id::text,version FROM harness_devices WHERE id=$1`, id).Scan(&priorEmployee, &version)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if err == nil && (priorEmployee != employeeID || target != id || replaceVersion != version) {
		return nil, Denied
	}
	ticket := &PairTicket{ID: requestID, PollToken: "hgp1." + randomSecret(), Code: matchingCode(), ExpiresAt: expires, Interval: 5}
	_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='pending',device_key_version=2,poll_hash=$1,device_id=$2,public_key=$3,
 matching_code=$4,alias=$5,hostname=$6,os=$7,app_version=$8,version=version+1,updated_at=NOW() WHERE id=$9`,
		digest(ticket.PollToken), id, in.PublicKey, ticket.Code, in.Alias, in.Hostname, in.OS, in.AppVersion, requestID)
	if err != nil {
		return nil, err
	}
	if err = audit(ctx, tx, owner, employeeID, id, "pairing.pending"); err != nil {
		return nil, err
	}
	return ticket, tx.Commit()
}

func (b *Broker) readPoll(ctx context.Context, q rowQuery, in PairPoll, lock bool) (*requestSecret, error) {
	if !validToken(in.Token, "hgp1.") {
		return nil, Expired
	}
	suffix := ""
	if lock {
		suffix = " FOR UPDATE"
	}
	return scanRequestSecret(q.QueryRowContext(ctx, "SELECT "+requestSecretColumns+` FROM harness_requests
 WHERE id=$1 AND poll_hash=$2`+suffix, in.ID, digest(in.Token)))
}

func (b *Broker) PairStatus(ctx context.Context, r *http.Request, body []byte, in PairPoll) (map[string]any, error) {
	p, err := b.readPoll(ctx, b.db, in, false)
	if err != nil {
		return nil, err
	}
	if err = b.checkProof(ctx, r, body, p.Public); err != nil {
		return nil, err
	}
	if !b.OwnerEligible(ctx, p.Owner) {
		return nil, AccessUnavailable
	}
	state := p.State
	if (state == "pending" || state == "approved") && !b.now().Before(p.Expires) {
		state = "expired"
	}
	return map[string]any{"request_id": p.ID, "state": state, "expires_at": p.Expires, "server_time": b.now()}, nil
}

type Enrollment struct {
	Protocol     int    `json:"protocol"`
	Mode         string `json:"mode"`
	EmployeeID   string `json:"employee_id"`
	EmployeeName string `json:"employee_name"`
	DeviceID     string `json:"device_id"`
	Alias        string `json:"alias"`
	DeviceToken  string `json:"device_token"`
	GroupID      int64  `json:"group_id"`
	GroupName    string `json:"group_name"`
	PINSet       bool   `json:"pin_set"`
}

func (b *Broker) RedeemPair(ctx context.Context, r *http.Request, body []byte, in PairPoll) (*Enrollment, error) {
	p, err := b.readPoll(ctx, b.db, in, false)
	if err != nil {
		return nil, err
	}
	if err = b.checkProof(ctx, r, body, p.Public); err != nil {
		return nil, err
	}
	e, err := b.employee(ctx, b.db, p.Employee, p.Owner, false)
	if err != nil {
		return nil, err
	}
	if _, err = b.employeeKey(ctx, e); err != nil {
		return nil, err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	current, err := b.employee(ctx, tx, p.Employee, p.Owner, true)
	if err != nil {
		return nil, err
	}
	p, err = b.readPoll(ctx, tx, in, true)
	if err != nil {
		return nil, err
	}
	if !b.now().Before(p.Expires) {
		return nil, Expired
	}
	if p.State == "pending" {
		return nil, Pending
	}
	if p.State == "denied" {
		return nil, PairDenied
	}
	if p.DeviceKeyVersion != 2 {
		return nil, UpgradeRequired
	}
	recovering := in.Recover && p.State == "consumed"
	if p.State != "approved" && !recovering {
		return nil, Used
	}
	if p.Kind != "pairing" || current.GroupID != b.groupID || current.Status != "active" || current.SecurityVersion != p.Security || current.Fingerprint != e.Fingerprint {
		return nil, Reauthorize
	}
	if err = lockBillingKey(ctx, tx, current); err != nil {
		return nil, err
	}
	enrollment := func(token string) *Enrollment {
		return &Enrollment{Protocol: 1, Mode: "managed", EmployeeID: current.ID, EmployeeName: current.Name, DeviceID: p.Device, Alias: p.Alias,
			DeviceToken: token, GroupID: current.GroupID, GroupName: current.GroupName, PINSet: current.PINSet}
	}
	if recovering {
		d, readErr := scanDevice(tx.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE id=$1 FOR UPDATE", p.Device))
		if readErr != nil || d.EmployeeID != current.ID || d.PublicKey != p.Public || d.SecurityVersion != current.SecurityVersion {
			return nil, Revoked
		}
		token, readErr := b.deviceCredential(ctx, tx, d, current, p.ID)
		if readErr != nil {
			return nil, readErr
		}
		return enrollment(token), tx.Commit()
	}
	generation, token, rotated, err := b.issueDeviceKey(ctx, tx, current, p)
	if err != nil {
		return nil, err
	}
	// The WHERE prevents an installation from being transferred to another
	// employee by a racing pairing. A transfer requires a new identity.
	result, err := tx.ExecContext(ctx, `INSERT INTO harness_devices(id,employee_id,owner_id,public_key,secret_hash,security_version,alias,hostname,os,app_version,device_key_id)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
 ON CONFLICT(id) DO UPDATE SET device_key_id=EXCLUDED.device_key_id,secret_hash=EXCLUDED.secret_hash,security_version=EXCLUDED.security_version,
 alias=EXCLUDED.alias,hostname=EXCLUDED.hostname,os=EXCLUDED.os,app_version=EXCLUDED.app_version,
 status='active',version=harness_devices.version+1,last_seen=NOW()
 WHERE harness_devices.id=$13 AND harness_devices.version=$12 AND harness_devices.employee_id=EXCLUDED.employee_id AND harness_devices.owner_id=EXCLUDED.owner_id AND harness_devices.public_key=EXCLUDED.public_key`,
		p.Device, p.Employee, p.Owner, p.Public, digest(token), p.Security, p.Alias, p.Hostname, p.OS, p.App, generation, p.ReplaceVersion, p.ReplaceDevice)
	if err != nil {
		return nil, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, Denied
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE device_id=$1`, p.Device)
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='consumed',version=version+1,updated_at=NOW() WHERE id=$1`, p.ID)
	if err != nil {
		return nil, err
	}
	if err = audit(ctx, tx, p.Owner, p.Employee, p.Device, "pairing.consumed"); err != nil {
		return nil, err
	}
	action := "device.key.issued"
	if rotated {
		action = "device.key.rotated"
	}
	if p.ReplaceVersion > 0 {
		// A reset approval from the previous generation cannot cross the switch.
		if _, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='cancelled',version=version+1,updated_at=NOW()
 WHERE device_id=$1 AND kind='pin_reset' AND state IN ('pending','approved')`, p.ReplaceDevice); err != nil {
			return nil, err
		}
	}
	if err = audit(ctx, tx, p.Owner, p.Employee, p.Device, action); err != nil {
		return nil, err
	}
	return enrollment(token), tx.Commit()
}
