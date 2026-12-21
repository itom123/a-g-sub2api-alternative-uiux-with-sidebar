package service

import (
	"context"
	"errors"
	"time"
)

// ActiveUser is a user with a call inside the active window, and the time of their last call.
type ActiveUser struct {
	UserID     int64     `json:"user_id"`
	LastCallAt time.Time `json:"last_call_at"`
}

// ActiveUserWindow is how recent a call must be for its user to count as using AG_> now.
const ActiveUserWindow = 5 * time.Minute

// ErrActiveUsersUnavailable is returned when the usage store cannot list recent users.
var ErrActiveUsersUnavailable = errors.New("active users are not available")

// activeUserReader is implemented by the usage log repository; it is optional so that test doubles of
// UsageLogRepository need not implement it.
type activeUserReader interface {
	ListActiveUsersSince(ctx context.Context, since time.Time, limit int) ([]ActiveUser, error)
}

// ListActiveUsers returns the users with a call in the last window, the most recent first.
func (s *DashboardService) ListActiveUsers(ctx context.Context, window time.Duration) ([]ActiveUser, error) {
	reader, ok := s.usageRepo.(activeUserReader)
	if !ok {
		return nil, ErrActiveUsersUnavailable
	}
	if window <= 0 {
		window = ActiveUserWindow
	}
	return reader.ListActiveUsersSince(ctx, time.Now().Add(-window), 1000)
}
