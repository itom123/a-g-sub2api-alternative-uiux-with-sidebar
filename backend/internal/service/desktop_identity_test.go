package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

type desktopUserRepo struct {
	UserRepository
	user *User
}

func (r desktopUserRepo) GetByID(context.Context, int64) (*User, error) {
	return r.user, nil
}

type desktopGroupRepo struct {
	GroupRepository
	group *Group
}

func (r desktopGroupRepo) GetByIDLite(context.Context, int64) (*Group, error) {
	return r.group, nil
}

type desktopSubscriptionRepo struct {
	UserSubscriptionRepository
	active bool
}

func (r *desktopSubscriptionRepo) GetActiveByUserIDAndGroupID(_ context.Context, uid, gid int64) (*UserSubscription, error) {
	if !r.active || uid != 45 || gid != 7 {
		return nil, ErrSubscriptionNotFound
	}
	return &UserSubscription{UserID: uid, GroupID: gid}, nil
}

func TestDesktopIdentityRechecksCurrentKeyBindingPolicy(t *testing.T) {
	user := &User{ID: 45, Username: "Example", Status: StatusActive}
	group := &Group{ID: 7, Name: "General", Platform: PlatformOpenAI, Status: StatusActive}
	plan := &desktopSubscriptionRepo{}
	svc := &APIKeyService{
		userRepo: desktopUserRepo{user: user}, groupRepo: desktopGroupRepo{group: group}, userSubRepo: plan,
	}
	check := func(want error) {
		t.Helper()
		version, label, got, err := svc.DesktopIdentity(t.Context(), 45, 7)
		require.ErrorIs(t, err, want)
		if want != nil {
			require.Nil(t, got)
			require.Empty(t, label)
			return
		}
		require.Equal(t, resolvedTokenVersion(user), version)
		require.Equal(t, user.Username, label)
		require.Equal(t, group, got)
	}
	check(nil)
	user.RestrictPublicGroups = true
	check(ErrGroupNotAllowed)
	user.AllowedGroups = []int64{7}
	check(nil)
	user.RestrictPublicGroups = false
	group.IsExclusive = true
	check(nil)
	user.AllowedGroups = nil
	check(ErrGroupNotAllowed)
	group.SubscriptionType = SubscriptionTypeSubscription
	user.AllowedGroups = []int64{7}
	check(ErrGroupNotAllowed) // Manual assignment is not a subscription.
	plan.active = true
	check(nil)
	plan.active = false
	check(ErrGroupNotAllowed)
	plan.active = true
	group.Name = OpenClawBillingGroupName
	check(ErrGroupNotAllowed)
	group.Name, group.Status = "General", "disabled"
	check(ErrGroupNotAllowed)
	group.Status, user.Status = StatusActive, "disabled"
	check(ErrUserNotFound)
}
