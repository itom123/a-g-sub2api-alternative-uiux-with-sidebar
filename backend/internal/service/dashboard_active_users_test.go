package service

import (
	"context"
	"errors"
	"testing"
	"time"
)

type activeUsersRepo struct {
	UsageLogRepository
	since time.Time
	users []ActiveUser
}

func (r *activeUsersRepo) ListActiveUsersSince(_ context.Context, since time.Time, _ int) ([]ActiveUser, error) {
	r.since = since
	return r.users, nil
}

func TestListActiveUsersReadsTheLastWindow(t *testing.T) {
	repo := &activeUsersRepo{users: []ActiveUser{{UserID: 7, LastCallAt: time.Now()}}}
	svc := &DashboardService{usageRepo: repo}
	got, err := svc.ListActiveUsers(context.Background(), 0)
	if err != nil || len(got) != 1 || got[0].UserID != 7 {
		t.Fatalf("got %+v, err %v", got, err)
	}
	if age := time.Since(repo.since); age < ActiveUserWindow-time.Second || age > ActiveUserWindow+time.Second {
		t.Fatalf("window started %s ago, want about %s", age, ActiveUserWindow)
	}
	// A usage store without the listing reports it plainly instead of failing obscurely.
	if _, err := (&DashboardService{}).ListActiveUsers(context.Background(), time.Minute); !errors.Is(err, ErrActiveUsersUnavailable) {
		t.Fatalf("err = %v", err)
	}
}
