package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"

	"github.com/google/uuid"
)

// Private input from the reviewed legacy inventory. No email, display-name or
// Telegram matching is performed. Unmapped active accounts reserve capacity.
type GlaudImportManifest struct {
	Capacity int                 `json:"capacity"`
	Members  []GlaudImportMember `json:"members"`
}
type GlaudImportMember struct {
	Slot          int               `json:"slot"`
	LegacyUID     string            `json:"legacy_uid"`
	Active        *bool             `json:"active"`
	UserID        int64             `json:"ag_user_id,omitempty"`
	OwnerVerified bool              `json:"owner_verified,omitempty"`
	Preferences   *GlaudPreferences `json:"preferences,omitempty"`
}
type GlaudImportReceipt struct {
	Applied        bool `json:"applied"`
	Members        int  `json:"members"`
	Mapped         int  `json:"mapped"`
	ActiveUnmapped int  `json:"active_unmapped"`
}

var glaudLegacyID = regexp.MustCompile("^[a-f0-9]{16}$")

func (m GlaudImportManifest) validate() error {
	if m.Capacity < 1 || m.Capacity > 50 || len(m.Members) != 3 {
		return errors.New("expected a 1–50 capacity and all three historical members")
	}
	slots := map[int]bool{}
	uids := map[string]bool{}
	users := map[int64]bool{}
	for _, item := range m.Members {
		if item.Slot < 1 || item.Slot > 3 || slots[item.Slot] || !glaudLegacyID.MatchString(item.LegacyUID) || uids[item.LegacyUID] || item.Active == nil {
			return errors.New("invalid, duplicate or incomplete legacy identity")
		}
		if item.UserID < 0 || (item.UserID > 0) != item.OwnerVerified || item.UserID > 0 && users[item.UserID] {
			return errors.New("each AG mapping needs unique verified account control")
		}
		if item.Preferences != nil {
			if err := item.Preferences.normalize(); err != nil {
				return err
			}
		}
		slots[item.Slot] = true
		uids[item.LegacyUID] = true
		users[item.UserID] = true
	}
	return nil
}
func (s *GlaudService) ImportMemberships(ctx context.Context, m GlaudImportManifest, apply bool) (GlaudImportReceipt, error) {
	receipt := GlaudImportReceipt{Members: len(m.Members)}
	if err := m.validate(); err != nil {
		return receipt, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return receipt, err
	}
	defer func() { _ = tx.Rollback() }()
	var original sql.NullInt64
	if err = tx.QueryRowContext(ctx, `SELECT imported_capacity FROM glaud_settings WHERE singleton FOR UPDATE`).Scan(&original); err != nil {
		return receipt, err
	}
	if original.Valid && original.Int64 != int64(m.Capacity) {
		return receipt, errors.New("inventory changed since initial import; reconcile the new snapshot before proceeding")
	}
	if !original.Valid {
		if _, err = tx.ExecContext(ctx, `UPDATE glaud_settings SET capacity=$1,imported_capacity=$1 WHERE singleton`, m.Capacity); err != nil {
			return receipt, err
		}
	}
	for _, item := range m.Members {
		var uid, workspace sql.NullString
		var linked bool
		var wasActive sql.NullBool
		if err = tx.QueryRowContext(ctx, `SELECT legacy_uid,workspace_id,linked_at IS NOT NULL,legacy_active FROM glaud_legacy_slots WHERE slot=$1 FOR UPDATE`, item.Slot).Scan(&uid, &workspace, &linked, &wasActive); err != nil {
			return receipt, err
		}
		if uid.Valid && uid.String != item.LegacyUID || wasActive.Valid && wasActive.Bool != *item.Active {
			return receipt, errors.New("legacy slot conflicts with the imported inventory")
		}
		if _, err = tx.ExecContext(ctx, `UPDATE glaud_legacy_slots SET legacy_uid=$2,legacy_active=$3,reconciled=TRUE,
            reserved=CASE WHEN linked_at IS NULL THEN $3 ELSE reserved END WHERE slot=$1`, item.Slot, item.LegacyUID, *item.Active); err != nil {
			return receipt, err
		}
		if item.UserID == 0 {
			if linked {
				return receipt, errors.New("manifest omits a previously linked account")
			}
			if *item.Active {
				receipt.ActiveUnmapped++
			}
			continue
		}
		receipt.Mapped++
		if linked {
			var matches bool
			if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM glaud_workspaces WHERE workspace_id=$1 AND user_id=$2)`, workspace, item.UserID).Scan(&matches); err != nil {
				return receipt, err
			}
			if !matches {
				return receipt, errors.New("linked account was removed or belongs to a different workspace")
			}
			// Repeated imports never regrant a revoked account or reset preferences.
			continue
		}
		if err = glaudActiveAccount(ctx, tx, item.UserID, false); err != nil {
			return receipt, err
		}
		preferences := defaultGlaudPreferences()
		if item.Preferences != nil {
			preferences = *item.Preferences
		}
		raw, err := json.Marshal(preferences)
		if err != nil {
			return receipt, err
		}
		newID, err := uuid.NewRandom()
		if err != nil {
			return receipt, err
		}
		// Existing AG workspaces need separate reconciliation; never merge their media.
		result, err := tx.ExecContext(ctx, `INSERT INTO glaud_workspaces(user_id,workspace_id,approved,preferences)
            VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(user_id) DO NOTHING`, item.UserID, newID, *item.Active, string(raw))
		if err != nil {
			return receipt, err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return receipt, err
		}
		if count != 1 {
			return receipt, errors.New("AG user already owns a different Glaud workspace")
		}
		if _, err = tx.ExecContext(ctx, `UPDATE glaud_legacy_slots SET workspace_id=$2,linked_at=NOW() WHERE slot=$1`, item.Slot, newID); err != nil {
			return receipt, err
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM glaud_access_requests WHERE user_id=$1`, item.UserID); err != nil {
			return receipt, err
		}
	}
	var used, reserved, cap int
	if err = tx.QueryRowContext(ctx, glaudCountsSQL).Scan(&used, &reserved); err != nil {
		return receipt, err
	}
	if err = tx.QueryRowContext(ctx, `SELECT capacity FROM glaud_settings WHERE singleton`).Scan(&cap); err != nil {
		return receipt, err
	}
	if used+reserved > cap {
		return receipt, fmt.Errorf("reconciled occupancy %d exceeds capacity %d", used+reserved, cap)
	}
	if apply {
		err = tx.Commit()
		receipt.Applied = err == nil
	}
	return receipt, err
}
