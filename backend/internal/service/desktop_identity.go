package service

import (
	"context"
	"errors"
)

// DesktopIdentity checks one group with the same binding policy as key
// creation. Return the account revocation fingerprint, never a web token.
func (s *APIKeyService) DesktopIdentity(ctx context.Context, uid, gid int64) (int64, string, *Group, error) {
	u, err := s.userRepo.GetByID(ctx, uid)
	if err != nil {
		return 0, "", nil, err
	}
	if u == nil || u.ID != uid || !u.IsActive() || u.DeletedAt != nil {
		return 0, "", nil, ErrUserNotFound
	}
	group, err := s.groupRepo.GetByIDLite(ctx, gid)
	if errors.Is(err, ErrGroupNotFound) {
		return 0, "", nil, ErrGroupNotAllowed
	}
	if err != nil {
		return 0, "", nil, err
	}
	if group == nil || group.ID != gid || !group.IsActive() || group.IsManagedOpenClaw() || !s.canUserBindGroup(ctx, u, group) {
		return 0, "", nil, ErrGroupNotAllowed
	}
	return resolvedTokenVersion(u), u.Username, group, nil
}
