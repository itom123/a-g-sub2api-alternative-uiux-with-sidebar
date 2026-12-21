package service

import (
	"context"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/google/uuid"
)

// CreateHarnessLedger must run inside employee creation. Reuse the normal
// entitlement, quota and creation checks but never persist a bearer secret.
func (s *APIKeyService) CreateHarnessLedger(ctx context.Context, owner int64, employee string, group int64, limits APIKeyLimitSnapshot, expires *time.Time) (*APIKey, error) {
	if dbent.TxFromContext(ctx) == nil || uuid.Validate(employee) != nil || !limits.Valid() || group <= 0 || owner <= 0 {
		return nil, ErrInsufficientPerms
	}
	req := CreateAPIKeyRequest{
		GroupID: &group, Name: "AG employee allowance", ExactExpiry: expires,
		Quota: *limits.Quota, RateLimit5h: *limits.RateLimit5h, RateLimit1d: *limits.RateLimit1d, RateLimit7d: *limits.RateLimit7d,
	}
	return s.createWith(ctx, owner, req, false, func(ctx context.Context, key *APIKey) error {
		key.Status = harnessidentity.LedgerStatus
		key.Key = harnessidentity.LedgerKey(employee)
		return s.apiKeyRepo.Create(ctx, key)
	})
}

// Only the gateway can supply this context after live device key, signature,
// employee and entitlement verification. Never admit a reference as a bearer
// or cache the request-local copy with active status.
func (s *APIKeyService) harnessLedgerForAuth(ctx context.Context, reference string) (*APIKey, error) {
	id, ok := harnessidentity.From(ctx)
	if !ok || id.Generation == "" || id.BillingKeyID <= 0 || reference != harnessidentity.LedgerKey(id.EmployeeID) {
		return nil, ErrAPIKeyNotFound
	}
	key, err := s.lookupAPIKeyForAuth(ctx, reference)
	if err != nil {
		return nil, err
	}
	if key == nil || key.ID != id.BillingKeyID || key.Status != harnessidentity.LedgerStatus {
		return nil, ErrAPIKeyNotFound
	}
	bound := *key
	bound.Status, bound.Key = StatusActive, reference
	s.compileAPIKeyIPRules(&bound)
	return &bound, nil
}

type ledgerEditKey struct{}

func (s *APIKeyService) UpdateHarnessLimits(ctx context.Context, id, owner int64, employee string, limits APIKeyLimitSnapshot) (*APIKey, error) {
	if dbent.TxFromContext(ctx) == nil || !limits.Valid() || employee == "" {
		return nil, ErrInsufficientPerms
	}
	ctx = context.WithValue(ctx, ledgerEditKey{}, harnessidentity.LedgerKey(employee))
	return s.Update(ctx, id, owner, UpdateAPIKeyRequest{
		Quota: limits.Quota, RateLimit5h: limits.RateLimit5h, RateLimit1d: limits.RateLimit1d, RateLimit7d: limits.RateLimit7d,
	})
}

func isEmployeeLedger(key *APIKey) bool {
	return key != nil && (key.Status == harnessidentity.LedgerStatus || strings.HasPrefix(key.Key, harnessidentity.LedgerPrefix))
}
