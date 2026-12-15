package service

import (
	"context"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

var ErrAPIKeyLimitsChanged = infraerrors.Conflict("API_KEY_LIMITS_CHANGED", "Reload and review the current spending limits")

// APIKeyLimitSnapshot includes disabled windows explicitly. Live usage is
// deliberately absent: billing must not turn a reviewed edit into a conflict.
type APIKeyLimitSnapshot struct {
	Quota       *float64 `json:"quota"`
	RateLimit5h *float64 `json:"rate_limit_5h"`
	RateLimit1d *float64 `json:"rate_limit_1d"`
	RateLimit7d *float64 `json:"rate_limit_7d"`
}

func (s *APIKeyLimitSnapshot) Valid() bool {
	if s == nil {
		return false
	}
	for _, v := range []*float64{s.Quota, s.RateLimit5h, s.RateLimit1d, s.RateLimit7d} {
		if v == nil || validateAPIKeyLimit(*v) != nil {
			return false
		}
	}
	return true
}

// UpdateOwnerKey guards the account editor only. Harness owns its employee
// and key locks, audit and version transaction independently.
func (s *APIKeyService) UpdateOwnerKey(ctx context.Context, id, owner int64, req UpdateAPIKeyRequest, expected *APIKeyLimitSnapshot, unlimited bool) (*APIKey, error) {
	if expected == nil && req.Quota == nil && req.RateLimit5h == nil && req.RateLimit1d == nil && req.RateLimit7d == nil {
		return s.Update(ctx, id, owner, req)
	}
	if expected != nil {
		proposed := APIKeyLimitSnapshot{req.Quota, req.RateLimit5h, req.RateLimit1d, req.RateLimit7d}
		if !expected.Valid() || !proposed.Valid() ||
			unlimited != (*req.Quota == 0 && *req.RateLimit5h == 0 && *req.RateLimit1d == 0 && *req.RateLimit7d == 0) {
			return nil, infraerrors.BadRequest("API_KEY_LIMIT_INVALID", "Review all spending limits and confirm unlimited access")
		}
	}
	repo, ok := s.apiKeyRepo.(interface {
		WithOwnerLimitLock(context.Context, int64, int64, *APIKeyLimitSnapshot, func(context.Context) error) error
	})
	if !ok {
		return nil, ErrAPIKeyLimitsChanged
	}
	var updated *APIKey
	err := repo.WithOwnerLimitLock(ctx, id, owner, expected, func(txCtx context.Context) error {
		var err error
		updated, err = s.Update(txCtx, id, owner, req)
		return err
	})
	if err != nil {
		return nil, err
	}
	return updated, nil
}
