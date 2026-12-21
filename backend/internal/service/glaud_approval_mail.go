package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"html"
	"net/url"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

func (s *GlaudService) sendApprovalEmail(ctx context.Context, email string) (string, error) {
	if s.settings == nil || s.email == nil {
		return "failed", ErrEmailNotConfigured
	}
	base, err := url.Parse(s.settings.GetFrontendURL(ctx))
	if err != nil || base.Scheme != "https" || base.Hostname() == "" || base.User != nil {
		return "failed", errors.New("configure a canonical HTTPS panel URL before sending approval mail")
	}
	link := base.ResolveReference(&url.URL{Path: "/glaud"})
	body := fmt.Sprintf("<p>Your Glaud access request was approved. Sign in to your AG account to open your private workspace.</p><p><a href=\"%s\">Open Glaud</a></p>", html.EscapeString(link.String()))
	err = s.email.SendEmail(ctx, email, "Your Glaud workspace is ready", body)
	var uncertain *smtpDeliveryUncertain
	if errors.As(err, &uncertain) {
		return "unknown", err
	}
	if err != nil {
		return "failed", err
	}
	return "sent", nil
}

var errGlaudMailState = infraerrors.Conflict("GLAUD_MAIL_STATE", "There is no approval email available to retry")

func (s *GlaudService) RetryEmail(ctx context.Context, adminID, userID int64, revision string) error {
	return s.deliverApproval(ctx, adminID, userID, 0, revision)
}

// Commit the claim before contacting SMTP. A crash or ambiguous post-DATA
// disconnect leaves an observable uncertain delivery, never an automatic resend.
func (s *GlaudService) deliverApproval(ctx context.Context, adminID, userID, version int64, revision string) error {
	err := s.admission(ctx, func(tx *sql.Tx, _ int) error {
		if err := glaudActiveAccount(ctx, tx, adminID, true); err != nil {
			return err
		}
		if version == 0 {
			if err := checkGlaudRevision(ctx, tx, userID, revision); err != nil {
				return err
			}
		}
		err := tx.QueryRowContext(ctx, `UPDATE glaud_approval_mail m SET status='sending',attempted_at=NOW(),attempts=attempts+1
            FROM glaud_workspaces w,users u WHERE m.user_id=$1 AND w.user_id=m.user_id AND u.id=m.user_id
            AND u.status='active' AND u.deleted_at IS NULL AND w.approved AND w.grant_version=m.grant_version
            AND ($2::bigint=0 OR m.grant_version=$2) AND m.status IN ('pending','failed')
            RETURNING m.grant_version`, userID, version).Scan(&version)
		if errors.Is(err, sql.ErrNoRows) {
			return errGlaudMailState
		}
		return err
	})
	if err != nil {
		return err
	}
	// The grant transaction is already durable. Hold row locks during this one
	// bounded SMTP attempt to serialize against disablement, deletion and revocation.
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var recipient string
	// Lock account, then workspace, then delivery, in the same order as account
	// deletion and admission. User email is read fresh, never from the request body.
	err = tx.QueryRowContext(ctx, `SELECT email FROM users WHERE id=$1 AND deleted_at IS NULL AND status='active' FOR SHARE`, userID).Scan(&recipient)
	if err != nil {
		return err
	}
	var current int64
	err = tx.QueryRowContext(ctx, `SELECT grant_version FROM glaud_workspaces WHERE user_id=$1 AND approved AND grant_version=$2 FOR SHARE`, userID, version).Scan(&current)
	if errors.Is(err, sql.ErrNoRows) {
		return errGlaudMailState
	}
	if err != nil {
		return err
	}
	var state string
	err = tx.QueryRowContext(ctx, `SELECT status FROM glaud_approval_mail WHERE user_id=$1 AND grant_version=$2 FOR UPDATE`, userID, version).Scan(&state)
	if err != nil {
		return err
	}
	if state != "sending" {
		return errGlaudMailState
	}
	state, _ = s.sendApproval(ctx, recipient)
	if _, err = tx.ExecContext(ctx, `UPDATE glaud_approval_mail SET status=$3 WHERE user_id=$1 AND grant_version=$2`, userID, version, state); err != nil {
		return err
	}
	// SMTP rejection is a delivery outcome. The approval itself succeeded;
	// the overview exposes the receipt and an explicit retry for known failures.
	return tx.Commit()
}
