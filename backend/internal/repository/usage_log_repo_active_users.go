package repository

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// ListActiveUsersSince returns the users with a usage log at or after since, the most recent first, with the time of
// their last call (owner, 6 December 2026: the dashboard and the users page show who is using AG_> right now). It reads
// idx_usage_logs_created_at over a few minutes of rows.
func (r *usageLogRepository) ListActiveUsersSince(ctx context.Context, since time.Time, limit int) (result []service.ActiveUser, err error) {
	if limit <= 0 || limit > 1000 {
		limit = 1000
	}
	rows, err := r.sql.QueryContext(ctx, `
		SELECT user_id, MAX(created_at) AS last_call_at
		FROM usage_logs
		WHERE created_at >= $1
		GROUP BY user_id
		ORDER BY last_call_at DESC, user_id ASC
		LIMIT $2`, since, limit)
	if err != nil {
		return nil, err
	}
	defer func() {
		if closeErr := rows.Close(); closeErr != nil && err == nil {
			err = closeErr
			result = nil
		}
	}()
	result = make([]service.ActiveUser, 0)
	for rows.Next() {
		var user service.ActiveUser
		if err = rows.Scan(&user.UserID, &user.LastCallAt); err != nil {
			return nil, err
		}
		result = append(result, user)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return result, nil
}
