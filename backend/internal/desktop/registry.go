package desktop

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// Devices is deliberately separate from the short-lived Redis grant. Evicting
// a cache entry must never reset a supervisor restriction to the open default.
type Devices struct{ db *sql.DB }

func NewDevices(db *sql.DB) *Devices {
	if db == nil {
		return nil
	}
	return &Devices{db: db}
}
func (b *Broker) WithDevices(d *Devices) *Broker {
	if d != nil {
		b.devices = d
	}
	return b
}

func (d *Devices) markIssued(ctx context.Context, keyID int64) error {
	const insert = `INSERT INTO desktop_issued_keys(key_id) VALUES($1) ON CONFLICT DO NOTHING`
	// Receipt allocation and the inventory exclusion must commit together.
	if tx := dbent.TxFromContext(ctx); tx != nil {
		_, err := tx.Client().ExecContext(ctx, insert, keyID)
		return err
	}
	_, err := d.db.ExecContext(ctx, insert, keyID)
	return err
}

func (d *Devices) enroll(ctx context.Context, uid int64, id string) error {
	if !deviceIDPattern.MatchString(id) || uid <= 0 {
		return errRequest
	}
	tx, err := d.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err = tx.ExecContext(ctx, `INSERT INTO desktop_user_policies(user_id) VALUES ($1) ON CONFLICT DO NOTHING`, uid); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO desktop_installations(user_id,device_id) VALUES($1,$2)
   ON CONFLICT (user_id,device_id) DO UPDATE SET last_login=now()`, uid, id)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (d *Devices) policy(ctx context.Context, uid int64, id string) (devicePolicy, error) {
	var p devicePolicy
	var assignments, paused []byte
	err := d.db.QueryRowContext(ctx, `SELECT u.managed,u.mode_revision,COALESCE(d.device_id,''),COALESCE(d.note,''),
   COALESCE(d.access_revision,0),COALESCE(d.revision,0),COALESCE(d.assignments,'{}'::jsonb),COALESCE(d.paused,'[]'::jsonb)
   FROM desktop_user_policies u LEFT JOIN desktop_installations d ON d.user_id=u.user_id AND d.device_id=$2
   WHERE u.user_id=$1`, uid, id).Scan(&p.Managed, &p.ModeRevision, &p.DeviceID, &p.Note, &p.AccessRevision, &p.Revision, &assignments, &paused)
	if errors.Is(err, sql.ErrNoRows) && id == "" {
		return p, nil
	} // unchanged pre-enrollment grants
	if err != nil {
		return p, err
	}
	if p.DeviceID != id {
		return p, errChanged
	}
	if err = json.Unmarshal(assignments, &p.Assignments); err == nil {
		err = json.Unmarshal(paused, &p.Paused)
	}
	return p, err
}

func (d *Devices) save(ctx context.Context, uid int64, id string, rev int64, note string, paused []int64) error {
	data, err := json.Marshal(paused)
	if err != nil {
		return err
	}
	result, err := d.db.ExecContext(ctx, `UPDATE desktop_installations SET note=$4, paused=$5::jsonb,revision=revision+1
   WHERE user_id=$1 AND device_id=$2 AND revision=$3`, uid, id, rev, note, string(data))
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return errConflict
	}
	return nil
}

type deviceRow struct {
	ID        string    `json:"device_id"`
	Note      string    `json:"note"`
	LastLogin time.Time `json:"last_login"`
	Keys      []int64   `json:"key_ids"`
}
type keyRow struct {
	ID      int64  `json:"id"`
	GroupID int64  `json:"group_id"`
	Group   string `json:"group"`
	Name    string `json:"name"`
}
type supervisorView struct {
	UserID   int64       `json:"user_id"`
	Managed  bool        `json:"managed"`
	Revision int64       `json:"revision"`
	Devices  []deviceRow `json:"devices"`
	Keys     []keyRow    `json:"keys"`
}
type supervisorEdit struct {
	Managed  *bool    `json:"managed"`
	Revision *int64   `json:"revision"`
	DeviceID string   `json:"device_id"`
	Keys     *[]int64 `json:"key_ids"`
}

// Only references to active personal keys of this account can be assigned.
// Automatic desktop credentials have their own lifecycle and cannot be lent
// to another installation. Keep both issued name prefixes for historical
// records without an issuance row. starts_with treats the underscore literally.
// No key value is read into the panel response.
const availableKeys = `SELECT k.id,k.group_id,g.name,k.name FROM api_keys k
 JOIN groups g ON g.id=k.group_id AND g.deleted_at IS NULL AND g.status='active'
 WHERE k.user_id=$1 AND k.deleted_at IS NULL AND k.status='active'
 AND (k.expires_at IS NULL OR k.expires_at>NOW())
 AND NOT EXISTS (SELECT 1 FROM desktop_issued_keys i WHERE i.key_id=k.id)
 AND NOT starts_with(k.name,'AG Desktop · ')
 AND NOT starts_with(k.name,'AG_&gt; · ')
 AND NOT starts_with(k.name,'` + issuedNamePrefix + `') AND position(k.key in k.name)=0`

func (d *Devices) list(ctx context.Context, uid int64) (supervisorView, error) {
	v := supervisorView{UserID: uid, Devices: []deviceRow{}, Keys: []keyRow{}}
	tx, err := d.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return v, err
	}
	defer func() { _ = tx.Rollback() }()
	err = tx.QueryRowContext(ctx, `SELECT COALESCE(p.managed,false),COALESCE(p.revision,0)
 FROM users u LEFT JOIN desktop_user_policies p ON p.user_id=u.id WHERE u.id=$1 AND u.deleted_at IS NULL`, uid).Scan(&v.Managed, &v.Revision)
	if errors.Is(err, sql.ErrNoRows) {
		return v, errRequest
	}
	if err != nil {
		return v, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT device_id,note,last_login,assignments FROM desktop_installations WHERE user_id=$1 ORDER BY last_login DESC,device_id`, uid)
	if err != nil {
		return v, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var data []byte
		row := deviceRow{Keys: []int64{}}
		if err = rows.Scan(&row.ID, &row.Note, &row.LastLogin, &data); err != nil {
			return v, err
		}
		var keys map[int64]int64
		if err = json.Unmarshal(data, &keys); err != nil {
			return v, err
		}
		for _, kid := range keys {
			row.Keys = append(row.Keys, kid)
		}
		slices.Sort(row.Keys)
		v.Devices = append(v.Devices, row)
	}
	if err = rows.Err(); err != nil {
		return v, err
	}
	if err = rows.Close(); err != nil {
		return v, err
	}
	keys, err := tx.QueryContext(ctx, availableKeys+" ORDER BY g.name,k.id", uid)
	if err != nil {
		return v, err
	}
	defer func() { _ = keys.Close() }()
	for keys.Next() {
		var k keyRow
		if err = keys.Scan(&k.ID, &k.GroupID, &k.Group, &k.Name); err != nil {
			return v, err
		}
		v.Keys = append(v.Keys, k)
	}
	if err = keys.Err(); err != nil {
		return v, err
	}
	if err = keys.Close(); err != nil {
		return v, err
	}
	return v, tx.Commit()
}

// One optimistic version covers all administrator edits for this user. A
// setting changed in another tab cannot silently be overwritten. Device note
// edits do not modify this version, or grant any extra authority.
func (d *Devices) update(ctx context.Context, uid int64, req supervisorEdit) error {
	if req.Managed == nil || req.Revision == nil || req.Keys == nil || *req.Revision < 0 || len(*req.Keys) > maxWallets ||
		(req.DeviceID != "" && !deviceIDPattern.MatchString(req.DeviceID)) ||
		(len(*req.Keys) > 0 && (req.DeviceID == "" || !*req.Managed)) {
		return errRequest
	}
	tx, err := d.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err = tx.ExecContext(ctx, `INSERT INTO desktop_user_policies(user_id)
   SELECT id FROM users WHERE id=$1 AND deleted_at IS NULL ON CONFLICT DO NOTHING`, uid); err != nil {
		return err
	}
	var mode bool
	var rev int64
	err = tx.QueryRowContext(ctx, `SELECT managed,revision FROM desktop_user_policies WHERE user_id=$1 FOR UPDATE`, uid).Scan(&mode, &rev)
	if errors.Is(err, sql.ErrNoRows) {
		return errRequest
	}
	if err != nil {
		return err
	}
	if rev != *req.Revision {
		return errConflict
	}
	bound := map[int64]int64{}
	for _, id := range *req.Keys {
		if id <= 0 {
			return errRequest
		}
		var k keyRow
		err = tx.QueryRowContext(ctx, availableKeys+" AND k.id=$2 FOR SHARE OF k", uid, id).Scan(&k.ID, &k.GroupID, &k.Group, &k.Name)
		if errors.Is(err, sql.ErrNoRows) {
			return errAccess
		}
		if err != nil {
			return err
		}
		if bound[k.GroupID] != 0 {
			return errRequest
		}
		bound[k.GroupID] = id
	}
	if mode != *req.Managed {
		// Removing supervision retires the saved assignments as well. A later
		// re-enable always starts unassigned and never revives a revoked grant.
		_, err = tx.ExecContext(ctx, `UPDATE desktop_installations SET assignments='{}'::jsonb,revision=revision+1,
         access_revision=access_revision+1 WHERE user_id=$1`, uid)
		if err != nil {
			return err
		}
	}
	if req.DeviceID != "" {
		data, e := json.Marshal(bound)
		if e != nil {
			return e
		}
		result, e := tx.ExecContext(ctx, `UPDATE desktop_installations SET assignments=$3::jsonb,revision=revision+1,
    access_revision=access_revision+CASE WHEN assignments<>$3::jsonb THEN 1 ELSE 0 END
    WHERE user_id=$1 AND device_id=$2`, uid, req.DeviceID, string(data))
		if e != nil {
			return e
		}
		n, e := result.RowsAffected()
		if e != nil {
			return e
		}
		if n != 1 {
			return errRequest
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE desktop_user_policies SET managed=$2,
    mode_revision=mode_revision+CASE WHEN managed<>$2 THEN 1 ELSE 0 END,revision=revision+1,updated_at=NOW()
    WHERE user_id=$1`, uid, *req.Managed)
	if err != nil {
		return err
	}
	return tx.Commit()
}

// The existing panel group supplies admin, compliance, throttling and audit
// middleware. Require a human admin session even if step-up is disabled.
func (d *Devices) Admin(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	if c.GetString("auth_method") != "jwt" {
		fail(c, errAccess)
		return
	}
	uid, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || uid <= 0 {
		fail(c, errRequest)
		return
	}
	ctx := c.Request.Context()
	if c.Request.Method == http.MethodPut {
		middleware.SetAuditAction(c, "admin.user.desktop.assign")
		var req supervisorEdit
		if !decode(c, &req) {
			return
		}
		if err = d.update(ctx, uid, req); err != nil {
			fail(c, err)
			return
		}
	} else {
		middleware.SetAuditAction(c, "admin.user.desktop.list")
	}
	v, err := d.list(ctx, uid)
	if err != nil {
		fail(c, err)
		return
	}
	response.Success(c, v)
}
