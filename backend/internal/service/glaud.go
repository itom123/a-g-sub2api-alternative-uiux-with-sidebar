package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/google/uuid"
)

var (
	errGlaudDisabled = infraerrors.ServiceUnavailable("GLAUD_DISABLED", "Glaud is unavailable")
	errGlaudAccess   = infraerrors.Forbidden("GLAUD_ACCESS_REQUIRED", "An active Glaud membership is required")
	errGlaudAccount  = infraerrors.NotFound("GLAUD_ACCOUNT_NOT_FOUND", "Active account not found")
	errGlaudRequest  = infraerrors.Conflict("GLAUD_REQUEST_MISSING", "There is no current pending access request")
	errGlaudCapacity = infraerrors.Conflict("GLAUD_CAPACITY", "Glaud member capacity is full")
)

type GlaudPreferences struct {
	Language     string   `json:"language"`
	ExportFormat string   `json:"export_format"`
	SpeakerNames []string `json:"speaker_names"`
}
type GlaudState struct {
	Enabled     bool             `json:"enabled"`
	Access      string           `json:"access"`
	Preferences GlaudPreferences `json:"preferences"`
}
type GlaudEntry struct {
	Revision    string     `json:"revision"`
	UserID      int64      `json:"user_id"`
	Email       string     `json:"email"`
	Access      string     `json:"access"`
	Reason      string     `json:"reason"`
	RequestedAt *time.Time `json:"requested_at,omitempty"`
	Delivery    string     `json:"delivery"`
}
type GlaudAdmin struct {
	Enabled  bool         `json:"enabled"`
	Capacity int          `json:"capacity"`
	Approved int          `json:"approved"`
	Reserved int          `json:"reserved"`
	Entries  []GlaudEntry `json:"entries"`
}

type GlaudService struct {
	db       *sql.DB
	email    *EmailService
	settings *SettingService
	// Used by the real SMTP path and isolated delivery tests.
	sendApproval func(context.Context, string) (string, error)
}

func NewGlaudService(db *sql.DB, email *EmailService, settings *SettingService) *GlaudService {
	s := &GlaudService{db: db, email: email, settings: settings}
	s.sendApproval = s.sendApprovalEmail
	return s
}
func GlaudEnabled() bool { return os.Getenv("GLAUD_ENABLED") == "true" }

func defaultGlaudPreferences() GlaudPreferences {
	return GlaudPreferences{ExportFormat: "txt", SpeakerNames: []string{}}
}
func (p *GlaudPreferences) normalize() error {
	if !slices.Contains([]string{"", "zh", "en", "ja", "ko", "fr", "es", "de"}, p.Language) || !slices.Contains([]string{"txt", "md", "docx"}, p.ExportFormat) || len(p.SpeakerNames) > 30 {
		return infraerrors.BadRequest("GLAUD_BAD_PREFERENCES", "Unsupported Glaud preferences")
	}
	names := make([]string, 0, len(p.SpeakerNames))
	for _, value := range p.SpeakerNames {
		name := strings.TrimSpace(value)
		if name == "" || utf8.RuneCountInString(name) > 40 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
			return infraerrors.BadRequest("GLAUD_BAD_SPEAKER", "Speaker names must contain 1 to 40 printable characters")
		}
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	p.SpeakerNames = names
	return nil
}

const glaudAccessSQL = `CASE WHEN w.approved THEN 'approved' WHEN r.status IS NOT NULL THEN r.status
    WHEN w.user_id IS NOT NULL THEN 'revoked' ELSE 'none' END`
const glaudAccountJoins = ` FROM users u
    LEFT JOIN glaud_workspaces w ON w.user_id=u.id
    LEFT JOIN glaud_access_requests r ON r.user_id=u.id AND r.expires_at>NOW() `

// The revision distinguishes an old request or grant from the same user's
// later application. Always compare it while holding the admission lock.
const glaudRevisionSQL = `CASE WHEN r.user_id IS NOT NULL THEN 'request:'||r.status||':'||EXTRACT(EPOCH FROM r.requested_at)::text
    WHEN w.user_id IS NOT NULL THEN 'grant:'||w.grant_version::text ELSE '' END`

func checkGlaudRevision(ctx context.Context, tx *sql.Tx, userID int64, expected string) error {
	var current string
	err := tx.QueryRowContext(ctx, `SELECT `+glaudRevisionSQL+glaudAccountJoins+` WHERE u.id=$1`, userID).Scan(&current)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if expected == "" || current != expected {
		return infraerrors.Conflict("GLAUD_STALE_DECISION", "The membership changed. Refresh the queue and review the current entry.")
	}
	return nil
}

func (s *GlaudService) State(ctx context.Context, userID int64) (GlaudState, error) {
	state := GlaudState{Enabled: GlaudEnabled(), Access: "none", Preferences: defaultGlaudPreferences()}
	if !state.Enabled {
		return state, nil
	}
	var prefs []byte
	err := s.db.QueryRowContext(ctx, `SELECT `+glaudAccessSQL+`,CASE WHEN w.approved THEN w.preferences END`+
		glaudAccountJoins+` WHERE u.id=$1 AND u.status='active' AND u.deleted_at IS NULL`, userID).Scan(&state.Access, &prefs)
	if errors.Is(err, sql.ErrNoRows) {
		return state, errGlaudAccount
	}
	if err != nil || prefs == nil {
		return state, err
	}
	err = json.Unmarshal(prefs, &state.Preferences)
	return state, err
}

// Workspace checks the account and entitlement together on each operation.
func (s *GlaudService) Workspace(ctx context.Context, userID int64) (string, error) {
	if !GlaudEnabled() {
		return "", errGlaudDisabled
	}
	var id string
	err := s.db.QueryRowContext(ctx, `SELECT w.workspace_id FROM glaud_workspaces w JOIN users u ON u.id=w.user_id
        WHERE w.user_id=$1 AND w.approved AND u.status='active' AND u.deleted_at IS NULL`, userID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errGlaudAccess
	}
	return id, err
}

// All admission changes take the same settings lock before inspecting capacity
// or request state. READ COMMITTED then observes the previous holder's commit.
func (s *GlaudService) admission(ctx context.Context, fn func(*sql.Tx, int) error) error {
	if !GlaudEnabled() {
		return errGlaudDisabled
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var cap int
	if err = tx.QueryRowContext(ctx, `SELECT capacity FROM glaud_settings WHERE singleton FOR UPDATE`).Scan(&cap); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM glaud_access_requests WHERE expires_at<=NOW()`); err != nil {
		return err
	}
	if err = fn(tx, cap); err != nil {
		return err
	}
	return tx.Commit()
}
func glaudActiveAccount(ctx context.Context, tx *sql.Tx, id int64, admin bool) error {
	var found int64
	err := tx.QueryRowContext(ctx, `SELECT id FROM users WHERE id=$1 AND status='active' AND deleted_at IS NULL
        AND (NOT $2::bool OR role='admin') FOR SHARE`, id, admin).Scan(&found)
	if errors.Is(err, sql.ErrNoRows) {
		return errGlaudAccount
	}
	return err
}

func (s *GlaudService) Request(ctx context.Context, userID int64, reason string) (GlaudState, error) {
	reason = strings.TrimSpace(reason)
	if utf8.RuneCountInString(reason) > 500 || strings.ContainsRune(reason, 0) {
		return GlaudState{}, infraerrors.BadRequest("GLAUD_BAD_REASON", "Reason must fit in 500 characters")
	}
	err := s.admission(ctx, func(tx *sql.Tx, _ int) error {
		if err := glaudActiveAccount(ctx, tx, userID, false); err != nil {
			return err
		}
		var full bool
		if err := tx.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM glaud_access_requests)>=1000
            AND NOT EXISTS(SELECT 1 FROM glaud_access_requests WHERE user_id=$1)
            AND NOT EXISTS(SELECT 1 FROM glaud_workspaces WHERE user_id=$1 AND approved)`, userID).Scan(&full); err != nil {
			return err
		}
		if full {
			return infraerrors.TooManyRequests("GLAUD_REQUEST_LIMIT", "The Glaud waiting list is full")
		}
		// A retry returns the current state. Rejected applications may be
		// submitted again once their 90-day record expires.
		_, err := tx.ExecContext(ctx, `INSERT INTO glaud_access_requests(user_id,reason,status)
            SELECT $1,$2,'pending' WHERE NOT EXISTS(SELECT 1 FROM glaud_workspaces WHERE user_id=$1 AND approved)
            ON CONFLICT(user_id) DO NOTHING`, userID, reason)
		return err
	})
	if err != nil {
		return GlaudState{}, err
	}
	return s.State(ctx, userID)
}
func (s *GlaudService) SavePreferences(ctx context.Context, userID int64, p GlaudPreferences) (GlaudPreferences, error) {
	if !GlaudEnabled() {
		return p, errGlaudDisabled
	}
	if err := p.normalize(); err != nil {
		return p, err
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return p, err
	}
	result, err := s.db.ExecContext(ctx, `UPDATE glaud_workspaces w SET preferences=$2::jsonb FROM users u
        WHERE w.user_id=$1 AND u.id=w.user_id AND w.approved AND u.status='active' AND u.deleted_at IS NULL`, userID, string(raw))
	if err != nil {
		return p, err
	}
	n, err := result.RowsAffected()
	if err == nil && n == 0 {
		return p, errGlaudAccess
	}
	return p, err
}

const glaudCountsSQL = `SELECT
    (SELECT COUNT(*) FROM glaud_workspaces WHERE approved),
    (SELECT COUNT(*) FROM glaud_legacy_slots WHERE reserved AND workspace_id IS NULL)`

func (s *GlaudService) Admin(ctx context.Context, adminID int64) (GlaudAdmin, error) {
	a := GlaudAdmin{Enabled: GlaudEnabled(), Entries: []GlaudEntry{}}
	if !a.Enabled {
		return a, nil
	}
	err := s.admission(ctx, func(tx *sql.Tx, capacity int) error {
		if err := glaudActiveAccount(ctx, tx, adminID, true); err != nil {
			return err
		}
		a.Capacity = capacity
		if err := tx.QueryRowContext(ctx, glaudCountsSQL).Scan(&a.Approved, &a.Reserved); err != nil {
			return err
		}
		rows, err := tx.QueryContext(ctx, `SELECT u.id,u.email,`+glaudAccessSQL+`,COALESCE(r.reason,''),r.requested_at,`+glaudRevisionSQL+`,
            CASE WHEN m.status='sending' AND m.attempted_at<NOW()-INTERVAL '2 minutes' THEN 'unknown' ELSE COALESCE(m.status,'none') END`+
			glaudAccountJoins+` LEFT JOIN glaud_approval_mail m ON m.user_id=u.id
            WHERE u.deleted_at IS NULL AND (w.user_id IS NOT NULL OR r.user_id IS NOT NULL)
            ORDER BY (r.status='pending') DESC NULLS LAST,r.requested_at ASC,u.id`)
		if err != nil {
			return err
		}
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var e GlaudEntry
			if err := rows.Scan(&e.UserID, &e.Email, &e.Access, &e.Reason, &e.RequestedAt, &e.Revision, &e.Delivery); err != nil {
				return err
			}
			a.Entries = append(a.Entries, e)
		}
		return rows.Err()
	})
	return a, err
}
func (s *GlaudService) Capacity(ctx context.Context, adminID int64, capacity int) error {
	if capacity < 1 || capacity > 50 {
		return infraerrors.BadRequest("GLAUD_BAD_CAPACITY", "Capacity must be between 1 and 50")
	}
	return s.admission(ctx, func(tx *sql.Tx, _ int) error {
		if err := glaudActiveAccount(ctx, tx, adminID, true); err != nil {
			return err
		}
		var used, reserved int
		if err := tx.QueryRowContext(ctx, glaudCountsSQL).Scan(&used, &reserved); err != nil {
			return err
		}
		if capacity < used+reserved {
			return infraerrors.Conflict("GLAUD_CAPACITY", "Current members and legacy reservations exceed the requested capacity")
		}
		_, err := tx.ExecContext(ctx, `UPDATE glaud_settings SET capacity=$1 WHERE singleton`, capacity)
		return err
	})
}

func (s *GlaudService) Approve(ctx context.Context, adminID, userID int64, revision string) error {
	var version int64
	err := s.admission(ctx, func(tx *sql.Tx, capacity int) error {
		if err := glaudActiveAccount(ctx, tx, adminID, true); err != nil {
			return err
		}
		if err := checkGlaudRevision(ctx, tx, userID, revision); err != nil {
			return err
		}
		if err := glaudActiveAccount(ctx, tx, userID, false); err != nil {
			return err
		}
		var approved, pending bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM glaud_workspaces WHERE user_id=$1 AND approved),
            EXISTS(SELECT 1 FROM glaud_access_requests WHERE user_id=$1 AND status='pending')`, userID).Scan(&approved, &pending); err != nil {
			return err
		}
		if approved {
			return nil
		}
		if !pending {
			return errGlaudRequest
		}
		var used, reserved int
		if err := tx.QueryRowContext(ctx, glaudCountsSQL).Scan(&used, &reserved); err != nil {
			return err
		}
		if used+reserved >= capacity {
			return errGlaudCapacity
		}
		workspaceID, err := uuid.NewRandom()
		if err != nil {
			return err
		}
		if err = tx.QueryRowContext(ctx, `INSERT INTO glaud_workspaces(user_id,workspace_id,approved,decided_by) VALUES($1,$2,TRUE,$3)
            ON CONFLICT(user_id) DO UPDATE SET approved=TRUE,grant_version=glaud_workspaces.grant_version+1,decided_at=NOW(),decided_by=$3
            RETURNING grant_version`, userID, workspaceID, adminID).Scan(&version); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM glaud_access_requests WHERE user_id=$1`, userID); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO glaud_approval_mail(user_id,grant_version,status) VALUES($1,$2,'pending')
            ON CONFLICT(user_id) DO UPDATE SET grant_version=$2,status='pending',attempts=0,attempted_at=NULL`, userID, version)
		return err
	})
	if err != nil || version == 0 {
		return err
	}
	return s.deliverApproval(ctx, adminID, userID, version, "")
}

func (s *GlaudService) Reject(ctx context.Context, adminID, userID int64, revision string) error {
	return s.admission(ctx, func(tx *sql.Tx, _ int) error {
		if err := glaudActiveAccount(ctx, tx, adminID, true); err != nil {
			return err
		}
		if err := checkGlaudRevision(ctx, tx, userID, revision); err != nil {
			return err
		}
		r, err := tx.ExecContext(ctx, `UPDATE glaud_access_requests SET status='rejected',decided_by=$2,
            expires_at=CASE WHEN status='pending' THEN NOW()+INTERVAL '90 days' ELSE expires_at END
            WHERE user_id=$1`, userID, adminID)
		if err != nil {
			return err
		}
		n, err := r.RowsAffected()
		if n == 0 && err == nil {
			return errGlaudRequest
		}
		return err
	})
}
func (s *GlaudService) Revoke(ctx context.Context, adminID, userID int64, revision string) error {
	return s.admission(ctx, func(tx *sql.Tx, _ int) error {
		if err := glaudActiveAccount(ctx, tx, adminID, true); err != nil {
			return err
		}
		if err := checkGlaudRevision(ctx, tx, userID, revision); err != nil {
			return err
		}
		// Same row-lock order as delivery. A mail operation in flight finishes
		// before revocation commits; new mail cannot start after revocation.
		result, err := tx.ExecContext(ctx, `UPDATE glaud_workspaces SET approved=FALSE,
            decided_at=CASE WHEN approved THEN NOW() ELSE decided_at END, decided_by=CASE WHEN approved THEN $2 ELSE decided_by END,
            grant_version=grant_version+CASE WHEN approved THEN 1 ELSE 0 END WHERE user_id=$1`, userID, adminID)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if n == 0 {
			return errGlaudAccess
		}
		_, err = tx.ExecContext(ctx, `UPDATE glaud_approval_mail SET status='cancelled' WHERE user_id=$1 AND status IN ('pending','sending','failed')`, userID)
		return err
	})
}

func (s *GlaudService) TrimExpiredRequests(ctx context.Context) error {
	// Disabling intake during rollback must not extend waiting-list retention.
	// A build staged before the separately reviewed migration has no table yet.
	if !GlaudEnabled() {
		var installed bool
		if err := s.db.QueryRowContext(ctx, "SELECT to_regclass('glaud_access_requests') IS NOT NULL").Scan(&installed); err != nil {
			return err
		}
		if !installed {
			return nil
		}
	}
	_, err := s.db.ExecContext(ctx, `DELETE FROM glaud_access_requests WHERE expires_at<=NOW()`)
	return err
}
