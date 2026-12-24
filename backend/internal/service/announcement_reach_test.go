package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/stretchr/testify/require"
)

type announcementUserRepoStub struct {
	UserRepository
	users        []User
	lastUsed     map[int64]*time.Time
	filters      UserListFilters
	lastUseReads int
}

func (s *announcementUserRepoStub) GetByID(_ context.Context, id int64) (*User, error) {
	for i := range s.users {
		if s.users[i].ID == id {
			return &s.users[i], nil
		}
	}
	return nil, ErrUserNotFound
}

func (s *announcementUserRepoStub) ListWithFilters(_ context.Context, params pagination.PaginationParams, filters UserListFilters) ([]User, *pagination.PaginationResult, error) {
	s.filters = filters
	start := min(params.Offset(), len(s.users))
	end := min(start+params.Limit(), len(s.users))
	return s.users[start:end], &pagination.PaginationResult{Total: int64(len(s.users))}, nil
}

func (s *announcementUserRepoStub) GetLatestUsedAtByUserIDs(context.Context, []int64) (map[int64]*time.Time, error) {
	s.lastUseReads++
	return s.lastUsed, nil
}

func (s *announcementUserRepoStub) GetLatestUsedAtByUserID(_ context.Context, id int64) (*time.Time, error) {
	s.lastUseReads++
	return s.lastUsed[id], nil
}

type announcementSubRepoStub struct {
	UserSubscriptionRepository
	reads int
}

func (s *announcementSubRepoStub) ListActiveByUserID(context.Context, int64) ([]UserSubscription, error) {
	s.reads++
	return []UserSubscription{{GroupID: 10}}, nil
}

type announcementReadRepoStub struct {
	AnnouncementReadRepository
	marked []int64
}

func (s *announcementReadRepoStub) GetReadMapByUsers(context.Context, int64, []int64) (map[int64]time.Time, error) {
	return map[int64]time.Time{}, nil
}

func (s *announcementReadRepoStub) MarkRead(_ context.Context, _, userID int64, _ time.Time) error {
	s.marked = append(s.marked, userID)
	return nil
}

func TestAnnouncementServicePreviewReachCountsEveryPage(t *testing.T) {
	users := make([]User, 1100)
	for i := range users {
		users[i] = User{ID: int64(i + 1), Balance: float64(i % 2)}
	}
	repo := &announcementUserRepoStub{users: users}
	svc := NewAnnouncementService(&announcementRepoStub{}, nil, repo, nil)

	reach, err := svc.PreviewReach(context.Background(), oneCondition(AnnouncementCondition{Type: "balance", Operator: "gt", Value: 0}))
	require.NoError(t, err)
	require.Equal(t, &AnnouncementReach{Matched: 550, Total: 1100}, reach)
	require.Equal(t, StatusActive, repo.filters.Status)
	require.Zero(t, repo.lastUseReads, "the last request is only read when a rule asks for it")

	reach, err = svc.PreviewReach(context.Background(), AnnouncementTargeting{})
	require.NoError(t, err)
	require.Equal(t, 1100, reach.Matched)

	_, err = svc.PreviewReach(context.Background(), oneCondition(AnnouncementCondition{Type: "user", Operator: "in"}))
	require.ErrorIs(t, err, ErrAnnouncementInvalidTarget)
}

func TestAnnouncementServiceReadStatusUsesSubscriptionsOfTheList(t *testing.T) {
	now := time.Now()
	repo := &announcementUserRepoStub{users: []User{
		{ID: 1, Subscriptions: []UserSubscription{{GroupID: 10, Status: SubscriptionStatusActive, ExpiresAt: now.Add(time.Hour)}}},
		{ID: 2, Subscriptions: []UserSubscription{{GroupID: 10, Status: SubscriptionStatusActive, ExpiresAt: now.Add(-time.Hour)}}},
		{ID: 3},
	}}
	announcement := &Announcement{ID: 5, Targeting: oneCondition(AnnouncementCondition{Type: "subscription", Operator: "in", GroupIDs: []int64{10}})}
	svc := NewAnnouncementService(&announcementRepoStub{item: announcement}, &announcementReadRepoStub{}, repo, nil)

	items, _, err := svc.ListUserReadStatus(context.Background(), 5, pagination.PaginationParams{Page: 1, PageSize: 20}, "")
	require.NoError(t, err)
	require.Equal(t, []bool{true, false, false}, []bool{items[0].Eligible, items[1].Eligible, items[2].Eligible})
}

func TestAnnouncementServiceMarkReadOnlyForChosenUsers(t *testing.T) {
	repo := &announcementUserRepoStub{users: []User{{ID: 1}, {ID: 2}}}
	subs := &announcementSubRepoStub{}
	reads := &announcementReadRepoStub{}
	announcement := &Announcement{ID: 5, Status: AnnouncementStatusActive, Targeting: oneCondition(AnnouncementCondition{Type: "user", Operator: "in", UserIDs: []int64{1}})}
	svc := NewAnnouncementService(&announcementRepoStub{item: announcement}, reads, repo, subs)

	require.NoError(t, svc.MarkRead(context.Background(), 1, 5))
	require.ErrorIs(t, svc.MarkRead(context.Background(), 2, 5), ErrAnnouncementNotFound)
	require.Equal(t, []int64{1}, reads.marked)
	require.Zero(t, subs.reads)

	announcement.Targeting = oneCondition(AnnouncementCondition{Type: "subscription", Operator: "in", GroupIDs: []int64{10}})
	require.NoError(t, svc.MarkRead(context.Background(), 2, 5))
	require.Equal(t, 1, subs.reads)
}
