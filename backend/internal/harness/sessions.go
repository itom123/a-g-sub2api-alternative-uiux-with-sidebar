package harness

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
)

type sessionRecord struct {
	ID                  string
	DeviceID            string
	EmployeeID          string
	Generation          string
	Security            int64
	PINVersion          int64
	Expires             time.Time
	RefreshExpires      time.Time
	Revoked             bool
	RefreshHash         string
	PreviousRefreshHash string
}

const sessionColumns = `id::text,device_id,employee_id::text,security_version,pin_version,expires_at,
 refresh_expires_at,revoked,refresh_hash,previous_refresh_hash,COALESCE(device_key_id::text,'')`

func scanSession(row rowScanner) (*sessionRecord, error) {
	s := &sessionRecord{}
	err := row.Scan(&s.ID, &s.DeviceID, &s.EmployeeID, &s.Security, &s.PINVersion, &s.Expires, &s.RefreshExpires, &s.Revoked, &s.RefreshHash, &s.PreviousRefreshHash, &s.Generation)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, SessionExpired
	}
	return s, err
}

func (b *Broker) enrolled(ctx context.Context, r *http.Request, body []byte, token string) (*deviceRecord, *employeeRecord, error) {
	d, err := b.deviceByToken(ctx, token)
	if err != nil {
		return nil, nil, err
	}
	if err = b.checkProof(ctx, r, body, d.PublicKey); err != nil {
		return nil, nil, err
	}
	e, _, err := b.liveDevice(ctx, d)
	return d, e, err
}

func (b *Broker) access(ctx context.Context, r *http.Request, body []byte, token string) (*deviceRecord, *employeeRecord, *service.APIKey, error) {
	if !validToken(token, "hga1.") {
		return nil, nil, nil, SessionExpired
	}
	s, err := scanSession(b.db.QueryRowContext(ctx, "SELECT "+sessionColumns+" FROM harness_sessions WHERE access_hash=$1", digest(token)))
	if err != nil {
		return nil, nil, nil, err
	}
	if s.Revoked || !b.now().Before(s.Expires) {
		return nil, nil, nil, SessionExpired
	}
	d, err := b.deviceByID(ctx, s.DeviceID)
	if err != nil {
		return nil, nil, nil, err
	}
	if err = b.checkProof(ctx, r, body, d.PublicKey); err != nil {
		return nil, nil, nil, err
	}
	e, key, err := b.liveDevice(ctx, d)
	if err != nil {
		return nil, nil, nil, err
	}
	if e.PINVersion != s.PINVersion || e.SecurityVersion != s.Security || e.Locked || e.ID != s.EmployeeID || s.Generation != d.Generation {
		return nil, nil, nil, SessionExpired
	}
	d.accessEnd = s.Expires
	return d, e, key, nil
}

func (b *Broker) issueSession(ctx context.Context, tx *sql.Tx, e *employeeRecord, d *deviceRecord) (*Session, error) {
	s := &Session{Mode: "managed", Protocol: 1, EmployeeID: e.ID, EmployeeName: e.Name, DeviceID: d.ID, Alias: d.Alias,
		GroupID: e.GroupID, GroupName: e.GroupName, AccessToken: "hga1." + randomSecret(), RefreshToken: "hgr1." + randomSecret(),
		ExpiresAt: b.now().Add(10 * time.Minute), RefreshExpiresAt: b.now().Add(30 * 24 * time.Hour)}
	if _, err := tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE device_id=$1`, d.ID); err != nil {
		return nil, err
	}
	_, err := tx.ExecContext(ctx, `INSERT INTO harness_sessions(id,device_id,employee_id,access_hash,refresh_hash,security_version,pin_version,expires_at,refresh_expires_at,device_key_id)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,NULLIF($10,'')::uuid)`, uuid.NewString(), d.ID, e.ID, digest(s.AccessToken), digest(s.RefreshToken), e.SecurityVersion, e.PINVersion, s.ExpiresAt, s.RefreshExpiresAt, d.Generation)
	return s, err
}

const pinAttemptLimit = 10

func pinAttemptsExhausted(employee, device int) bool {
	return employee >= pinAttemptLimit || device >= pinAttemptLimit
}

func (b *Broker) SignIn(ctx context.Context, r *http.Request, body []byte, token, pin string) (*Session, error) {
	d, e, err := b.enrolled(ctx, r, body, token)
	if err != nil {
		return nil, err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	current, err := b.employee(ctx, tx, e.ID, e.OwnerID, true)
	if err != nil {
		return nil, err
	}
	if current.GroupID != b.groupID || current.SecurityVersion != d.SecurityVersion || current.Status != "active" {
		return nil, Reauthorize
	}
	if err = transactionDevice(ctx, tx, d, current); err != nil {
		return nil, err
	}
	if current.Locked || current.Failed >= pinAttemptLimit {
		return nil, PINLocked
	}
	if current.PINHash == "" {
		return nil, PINRequired
	}
	if !b.verifyPIN(current.PINHash, pin) {
		// The employee and installation are already locked in that order.
		// A success on a sibling device cannot clear this device's failures.
		var failures int
		err = tx.QueryRowContext(ctx, `UPDATE harness_devices SET pin_failed=pin_failed+1
 WHERE id=$1 AND employee_id=$2 RETURNING pin_failed`, d.ID, e.ID).Scan(&failures)
		if err != nil {
			return nil, err
		}
		locked := pinAttemptsExhausted(current.Failed+1, failures)
		_, err = tx.ExecContext(ctx, `UPDATE harness_employees SET pin_failed=pin_failed+1,pin_locked=$2 WHERE id=$1`, e.ID, locked)
		if err != nil {
			return nil, err
		}
		if err = tx.Commit(); err != nil {
			return nil, err
		}
		if locked {
			return nil, PINLocked
		}
		return nil, PINInvalid
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_employees SET pin_failed=0 WHERE id=$1`, e.ID)
	if err != nil {
		return nil, err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE harness_devices SET pin_failed=0 WHERE id=$1 AND employee_id=$2 AND pin_failed<>0`, d.ID, e.ID); err != nil {
		return nil, err
	}
	s, err := b.issueSession(ctx, tx, current, d)
	if err != nil {
		return nil, err
	}
	if err = audit(ctx, tx, e.OwnerID, e.ID, d.ID, "employee.signin"); err != nil {
		return nil, err
	}
	return s, tx.Commit()
}

type PINEdit struct {
	PIN       string `json:"pin"`
	RequestID string `json:"request_id,omitempty"`
	PollToken string `json:"poll_token,omitempty"`
}

func (b *Broker) SetPIN(ctx context.Context, r *http.Request, body []byte, token string, in PINEdit) error {
	d, e, err := b.enrolled(ctx, r, body, token)
	if err != nil {
		return err
	}
	hash, err := b.hashPIN(in.PIN)
	if err != nil {
		return err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	current, err := b.employee(ctx, tx, e.ID, e.OwnerID, true)
	if err != nil {
		return err
	}
	if current.GroupID != b.groupID || current.SecurityVersion != d.SecurityVersion || current.Status != "active" {
		return Reauthorize
	}
	if in.RequestID != "" || in.PollToken != "" {
		request, er := b.readPoll(ctx, tx, PairPoll{ID: in.RequestID, Token: in.PollToken}, true)
		if er != nil {
			return er
		}
		if request.Kind != "pin_reset" || request.Device != d.ID || request.Employee != e.ID || request.Security != e.SecurityVersion {
			return Denied
		}
		if !b.now().Before(request.Expires) {
			return Expired
		}
		if request.State != "approved" {
			return Used
		}
		_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='consumed',version=version+1,updated_at=NOW() WHERE id=$1`, request.ID)
		if err != nil {
			return err
		}
	} else if current.PINHash != "" || current.Locked {
		return Conflict
	}
	if err = transactionDevice(ctx, tx, d, current); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_employees SET pin_hash=$1,pin_version=pin_version+1,pin_failed=0,pin_locked=FALSE,version=version+1,updated_at=NOW() WHERE id=$2`, hash, e.ID)
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE harness_devices SET pin_failed=0 WHERE employee_id=$1 AND pin_failed<>0`, e.ID); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE employee_id=$1`, e.ID)
	if err != nil {
		return err
	}
	if err = audit(ctx, tx, e.OwnerID, e.ID, d.ID, "employee.pin_set"); err != nil {
		return err
	}
	return tx.Commit()
}

func (b *Broker) ResetRequest(ctx context.Context, r *http.Request, body []byte, token string) (*PairTicket, error) {
	d, e, err := b.enrolled(ctx, r, body, token)
	if err != nil {
		return nil, err
	}
	if err = b.expireRequests(ctx, e.OwnerID); err != nil {
		return nil, err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	current, err := b.employee(ctx, tx, e.ID, e.OwnerID, true)
	if err != nil {
		return nil, err
	}
	if current.GroupID != b.groupID || current.Status != "active" || current.SecurityVersion != d.SecurityVersion {
		return nil, Reauthorize
	}
	if err = transactionDevice(ctx, tx, d, current); err != nil {
		return nil, err
	}
	request := &PairTicket{ID: uuid.NewString(), PollToken: "hgp1." + randomSecret(), Code: matchingCode(), ExpiresAt: b.now().Add(5 * time.Minute), Interval: 5}
	result, err := tx.ExecContext(ctx, `INSERT INTO harness_requests(id,owner_id,employee_id,kind,state,poll_hash,device_id,public_key,
 matching_code,security_version,alias,hostname,os,app_version,expires_at)
 SELECT $1,$2,$3,'pin_reset','pending',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13
 WHERE NOT EXISTS(SELECT 1 FROM harness_requests WHERE employee_id=$3 AND kind='pin_reset' AND state IN ('pending','approved'))`,
		request.ID, e.OwnerID, e.ID, digest(request.PollToken), d.ID, d.PublicKey, request.Code, e.SecurityVersion, d.Alias, d.Hostname, d.OS, d.AppVersion, request.ExpiresAt)
	if err != nil {
		return nil, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, Conflict
	}
	return request, tx.Commit()
}

func (b *Broker) Refresh(ctx context.Context, r *http.Request, body []byte, token string) (*Session, error) {
	if !validToken(token, "hgr1.") {
		return nil, SessionExpired
	}
	s, err := scanSession(b.db.QueryRowContext(ctx, "SELECT "+sessionColumns+` FROM harness_sessions WHERE refresh_hash=$1 OR previous_refresh_hash=$1 OR id IN (SELECT session_id FROM harness_refresh_replay WHERE refresh_hash=$1)`, digest(token)))
	if err != nil {
		return nil, err
	}
	d, err := b.deviceByID(ctx, s.DeviceID)
	if err != nil {
		return nil, err
	}
	if err = b.checkProof(ctx, r, body, d.PublicKey); err != nil {
		return nil, err
	}
	e, _, err := b.liveDevice(ctx, d)
	if err != nil {
		return nil, err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	current, err := b.employee(ctx, tx, e.ID, e.OwnerID, true)
	if err != nil {
		return nil, err
	}
	if err = transactionDevice(ctx, tx, d, current); err != nil {
		return nil, err
	}
	s, err = scanSession(tx.QueryRowContext(ctx, "SELECT "+sessionColumns+" FROM harness_sessions WHERE id=$1 FOR UPDATE", s.ID))
	if err != nil {
		return nil, err
	}
	if s.RefreshHash != digest(token) {
		_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE id=$1`, s.ID)
		if err != nil {
			return nil, err
		}
		if err = tx.Commit(); err != nil {
			return nil, err
		}
		return nil, SessionExpired
	}
	if s.Revoked || s.Generation != d.Generation || s.EmployeeID != d.EmployeeID || s.RefreshHash != digest(token) || !b.now().Before(s.RefreshExpires) || current.Locked || current.GroupID != b.groupID || current.Status != "active" || current.PINVersion != s.PINVersion || current.SecurityVersion != s.Security {
		return nil, SessionExpired
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO harness_refresh_replay(refresh_hash,session_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, s.RefreshHash, s.ID)
	if err != nil {
		return nil, err
	}
	next := &Session{Mode: "managed", Protocol: 1, EmployeeID: e.ID, EmployeeName: e.Name, DeviceID: d.ID, Alias: d.Alias, GroupID: e.GroupID, GroupName: e.GroupName,
		AccessToken: "hga1." + randomSecret(), RefreshToken: "hgr1." + randomSecret(), ExpiresAt: b.now().Add(10 * time.Minute), RefreshExpiresAt: s.RefreshExpires}
	_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET access_hash=$1,previous_refresh_hash=refresh_hash,refresh_hash=$2,expires_at=$3 WHERE id=$4`, digest(next.AccessToken), digest(next.RefreshToken), next.ExpiresAt, s.ID)
	if err != nil {
		return nil, err
	}
	return next, tx.Commit()
}

func (b *Broker) Retire(ctx context.Context, r *http.Request, body []byte, token string, disconnect bool) error {
	// Revocation remains available using the installation credential even when
	// the employee/key was paused or replaced; it can only reduce authority.
	d, err := b.deviceByToken(ctx, token)
	if err != nil {
		return err
	}
	if err = b.checkProof(ctx, r, body, d.PublicKey); err != nil {
		return err
	}
	tx, err := b.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var locked string
	if err = tx.QueryRowContext(ctx, `SELECT id::text FROM harness_employees WHERE id=$1 FOR UPDATE`, d.EmployeeID).Scan(&locked); err != nil {
		return err
	}
	fresh, err := scanDevice(tx.QueryRowContext(ctx, "SELECT "+deviceColumns+" FROM harness_devices WHERE id=$1 FOR UPDATE", d.ID))
	if err != nil || fresh.SecretHash != d.SecretHash {
		return Revoked
	}
	action := "employee.signout"
	if disconnect {
		action = "device.disconnect"
		_, err = tx.ExecContext(ctx, `UPDATE harness_requests SET state='cancelled',version=version+1,updated_at=NOW() WHERE (device_id=$1 OR replace_device_id=$1) AND state IN ('invited','pending','approved')`, d.ID)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE harness_devices SET status='revoked',version=version+1 WHERE id=$1`, d.ID)
		if err != nil {
			return err
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE harness_sessions SET revoked=TRUE WHERE device_id=$1`, d.ID)
	if err != nil {
		return err
	}
	if err = audit(ctx, tx, d.OwnerID, d.EmployeeID, d.ID, action); err != nil {
		return err
	}
	return tx.Commit()
}
