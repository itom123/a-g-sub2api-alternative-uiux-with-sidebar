//go:build unit

package service

import (
	"context"
	"strconv"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/xai"
	"github.com/stretchr/testify/require"
)

func TestAffiliateRechargeLimit_SettingsFallbackAndRoundTrip(t *testing.T) {
	// parseSettings publishes process-wide Grok defaults; do not leak these
	// unrelated settings into later scheduling/model-mapping tests.
	original := xai.RuntimeModelMappingOptions()
	t.Cleanup(func() { xai.SetRuntimeModelMappingOptions(original) })

	for _, tc := range []struct {
		raw  string
		want int
	}{{"", 3}, {"3", 3}, {"5", 5}, {"0", 3}, {"-1", 3}, {"100", 3}, {"invalid", 3}, {"3.5", 3}} {
		t.Run(tc.raw, func(t *testing.T) {
			repo := &paymentFulfillmentSettingRepoStub{values: map[string]string{SettingKeyAffiliateRebateRechargeLimit: tc.raw}}
			svc := NewSettingService(repo, &config.Config{})
			require.Equal(t, tc.want, svc.GetAffiliateRebateRechargeLimit(context.Background()))
			require.Equal(t, tc.want, svc.parseSettings(repo.values).AffiliateRebateRechargeLimit)
			err := svc.UpdateSettings(context.Background(), &SystemSettings{AffiliateRebateRechargeLimit: tc.want})
			require.NoError(t, err)
			require.Equal(t, tc.want, svc.GetAffiliateRebateRechargeLimit(context.Background()))
		})
	}
	missing := NewSettingService(&paymentFulfillmentSettingRepoStub{}, &config.Config{})
	require.Equal(t, 3, missing.GetAffiliateRebateRechargeLimit(context.Background()))
}

func TestAffiliateRechargeLimit_PassedToAllAccrualSources(t *testing.T) {
	for _, limit := range []int{3, 5} {
		settings := &paymentFulfillmentSettingRepoStub{values: map[string]string{
			SettingKeyAffiliateEnabled:             "true",
			SettingKeyAffiliateRebateRechargeLimit: strconv.Itoa(limit),
		}}
		inviterID := int64(1)
		repo := &paymentFulfillmentAffiliateRepoStub{
			inviteeSummary: &AffiliateSummary{UserID: 2, InviterID: &inviterID, CreatedAt: time.Now()},
			inviterSummary: &AffiliateSummary{UserID: 1},
		}
		svc := NewAffiliateService(repo, NewSettingService(settings, &config.Config{}), nil, nil)
		orderID := int64(42)
		for _, sourceOrder := range []*int64{nil, &orderID} {
			rebate, err := svc.AccrueInviteRebateForOrder(context.Background(), 2, 10, sourceOrder)
			require.NoError(t, err)
			require.Equal(t, 2.0, rebate)
			require.Equal(t, limit, repo.accrueCalls[len(repo.accrueCalls)-1].rechargeLimit)
		}
	}
}

type affiliateLimitDetailRepoStub struct{ AffiliateRepository }

func (*affiliateLimitDetailRepoStub) EnsureUserAffiliate(context.Context, int64) (*AffiliateSummary, error) {
	return &AffiliateSummary{UserID: 1}, nil
}

func (*affiliateLimitDetailRepoStub) ThawFrozenQuota(context.Context, int64) (float64, error) {
	return 0, nil
}

func (*affiliateLimitDetailRepoStub) ListInvitees(context.Context, int64, int) ([]AffiliateInvitee, error) {
	return []AffiliateInvitee{{UserID: 2, RebatedRechargeCount: 4}}, nil
}

func TestAffiliateRechargeLimit_DetailReportsEffectivePolicy(t *testing.T) {
	settings := &paymentFulfillmentSettingRepoStub{values: map[string]string{
		SettingKeyAffiliateRebateRechargeLimit: "5",
		SettingKeyAffiliateRebateFreezeHours:   "24",
		SettingKeyAffiliateRebateDurationDays:  "30",
		SettingKeyAffiliateRebatePerInviteeCap: "50",
	}}
	svc := NewAffiliateService(&affiliateLimitDetailRepoStub{}, NewSettingService(settings, &config.Config{}), nil, nil)
	detail, err := svc.GetAffiliateDetail(context.Background(), 1)
	require.NoError(t, err)
	require.Equal(t, 5, detail.RebateRechargeLimit)
	require.Equal(t, 20.0, detail.EffectiveRebateRatePercent)
	require.Equal(t, 24, detail.RebateFreezeHours)
	require.Equal(t, 30, detail.RebateDurationDays)
	require.Equal(t, 50.0, detail.RebatePerInviteeCap)
	require.Equal(t, 4, detail.Invitees[0].RebatedRechargeCount)
}
