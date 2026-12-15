package repository

import (
	"context"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

// WithOwnerLimitLock serializes account changes with Harness and assignment
// changes. The second statement sees any assignment committed while waiting.
func (r *apiKeyRepository) WithOwnerLimitLock(ctx context.Context, id, owner int64, expected *service.APIKeyLimitSnapshot, update func(context.Context) error) error {
	tx, err := r.client.Tx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	ctx = dbent.NewTxContext(ctx, tx)
	client := tx.Client()
	rows, err := client.QueryContext(ctx, `SELECT id FROM api_keys
 WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL FOR UPDATE`, id, owner)
	if err != nil {
		return err
	}
	found := rows.Next()
	if err = rows.Close(); err != nil {
		return err
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if !found {
		return service.ErrAPIKeyNotFound
	}
	if expected != nil {
		// Compare exactly in the stored numeric domain, without converting
		// rounded money labels, counters or updated_at into edit versions.
		rows, err = client.QueryContext(ctx, `SELECT 1 FROM api_keys WHERE id=$1
 AND quota=$2::numeric AND rate_limit_5h=$3::numeric AND rate_limit_1d=$4::numeric AND rate_limit_7d=$5::numeric`,
			id, expected.Quota, expected.RateLimit5h, expected.RateLimit1d, expected.RateLimit7d)
	} else {
		// Legacy clients retain ordinary updates. An assigned key requires
		// the four reviewed original values even from an older owner tab.
		rows, err = client.QueryContext(ctx, `SELECT 1 WHERE NOT EXISTS (
 SELECT 1 FROM harness_employees WHERE api_key_id=$1 AND owner_id=$2 AND status<>'deleted'
 ) AND NOT EXISTS (
 SELECT 1 FROM desktop_installations d JOIN desktop_user_policies p ON p.user_id=d.user_id
 CROSS JOIN LATERAL jsonb_each_text(d.assignments) a
 WHERE d.user_id=$2 AND p.managed AND a.value=($1::bigint)::text)`, id, owner)
	}
	if err != nil {
		return err
	}
	matched := rows.Next()
	if err = rows.Close(); err != nil {
		return err
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if !matched {
		return service.ErrAPIKeyLimitsChanged
	}
	if err = update(ctx); err != nil {
		return err
	}
	return tx.Commit()
}
