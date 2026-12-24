package service

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestAnnouncementTargeting_Matches_EmptyMatchesAll(t *testing.T) {
	var targeting AnnouncementTargeting
	require.True(t, targeting.Matches(AnnouncementAudience{}))
	require.True(t, targeting.Matches(AnnouncementAudience{Balance: 123.45, ActiveSubscriptionGroupIDs: map[int64]struct{}{1: {}}}))
}

func TestAnnouncementTargeting_NormalizeAndValidate_RejectsEmptyGroup(t *testing.T) {
	targeting := AnnouncementTargeting{
		AnyOf: []AnnouncementConditionGroup{
			{AllOf: nil},
		},
	}
	_, err := targeting.NormalizeAndValidate()
	require.Error(t, err)
	require.ErrorIs(t, err, ErrAnnouncementInvalidTarget)
}

func TestAnnouncementTargeting_NormalizeAndValidate_RejectsInvalidCondition(t *testing.T) {
	targeting := AnnouncementTargeting{
		AnyOf: []AnnouncementConditionGroup{
			{
				AllOf: []AnnouncementCondition{
					{Type: "balance", Operator: "between", Value: 10},
				},
			},
		},
	}
	_, err := targeting.NormalizeAndValidate()
	require.Error(t, err)
	require.ErrorIs(t, err, ErrAnnouncementInvalidTarget)
}

func TestAnnouncementTargeting_Matches_AndOrSemantics(t *testing.T) {
	targeting := AnnouncementTargeting{
		AnyOf: []AnnouncementConditionGroup{
			{
				AllOf: []AnnouncementCondition{
					{Type: AnnouncementConditionTypeBalance, Operator: AnnouncementOperatorGTE, Value: 100},
					{Type: AnnouncementConditionTypeSubscription, Operator: AnnouncementOperatorIn, GroupIDs: []int64{10}},
				},
			},
			{
				AllOf: []AnnouncementCondition{
					{Type: AnnouncementConditionTypeBalance, Operator: AnnouncementOperatorLT, Value: 5},
				},
			},
		},
	}

	// 命中第 2 组（balance < 5）
	require.True(t, targeting.Matches(AnnouncementAudience{Balance: 4.99}))
	require.False(t, targeting.Matches(AnnouncementAudience{Balance: 5}))

	// 命中第 1 组（balance >= 100 AND 订阅 in [10]）
	require.False(t, targeting.Matches(AnnouncementAudience{Balance: 100, ActiveSubscriptionGroupIDs: map[int64]struct{}{}}))
	require.False(t, targeting.Matches(AnnouncementAudience{Balance: 99.9, ActiveSubscriptionGroupIDs: map[int64]struct{}{10: {}}}))
	require.True(t, targeting.Matches(AnnouncementAudience{Balance: 100, ActiveSubscriptionGroupIDs: map[int64]struct{}{10: {}}}))
}

func oneCondition(cond AnnouncementCondition) AnnouncementTargeting {
	return AnnouncementTargeting{AnyOf: []AnnouncementConditionGroup{{AllOf: []AnnouncementCondition{cond}}}}
}

func TestAnnouncementTargeting_Matches_EachCondition(t *testing.T) {
	now := time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)
	usedAt := now.Add(-10*24*time.Hour - time.Hour)
	user := AnnouncementAudience{
		UserID:                     7,
		Email:                      "Someone@Example.COM",
		Role:                       RoleUser,
		Balance:                    3,
		TotalRecharged:             50,
		CreatedAt:                  now.Add(-30 * 24 * time.Hour),
		LastUsedAt:                 &usedAt,
		ActiveSubscriptionGroupIDs: map[int64]struct{}{10: {}},
		Now:                        now,
	}
	unused := user
	unused.LastUsedAt = nil

	tests := []struct {
		name string
		cond AnnouncementCondition
		user AnnouncementAudience
		want bool
	}{
		{"chosen user", AnnouncementCondition{Type: "user", Operator: "in", UserIDs: []int64{3, 7}}, user, true},
		{"other user", AnnouncementCondition{Type: "user", Operator: "in", UserIDs: []int64{3}}, user, false},
		{"everyone but the user", AnnouncementCondition{Type: "user", Operator: "not_in", UserIDs: []int64{7}}, user, false},
		{"everyone but another", AnnouncementCondition{Type: "user", Operator: "not_in", UserIDs: []int64{3}}, user, true},
		{"without the package", AnnouncementCondition{Type: "subscription", Operator: "not_in", GroupIDs: []int64{10}}, user, false},
		{"without another package", AnnouncementCondition{Type: "subscription", Operator: "not_in", GroupIDs: []int64{11}}, user, true},
		{"domain ignores case", AnnouncementCondition{Type: "email_domain", Operator: "in", Values: []string{"example.com"}}, user, true},
		{"a domain that only ends alike", AnnouncementCondition{Type: "email_domain", Operator: "in", Values: []string{"ample.com"}}, user, false},
		{"role", AnnouncementCondition{Type: "role", Operator: "in", Values: []string{"admin"}}, user, false},
		{"recharged", AnnouncementCondition{Type: "recharged", Operator: "gte", Value: 50}, user, true},
		{"registered long ago", AnnouncementCondition{Type: "registered_days", Operator: "gte", Value: 30}, user, true},
		{"registered lately", AnnouncementCondition{Type: "registered_days", Operator: "lte", Value: 29}, user, false},
		{"unused for ten days", AnnouncementCondition{Type: "unused_days", Operator: "gte", Value: 10}, user, true},
		{"unused for eleven days", AnnouncementCondition{Type: "unused_days", Operator: "gte", Value: 11}, user, false},
		{"used lately", AnnouncementCondition{Type: "unused_days", Operator: "lte", Value: 10}, user, true},
		{"never used counts as unused", AnnouncementCondition{Type: "unused_days", Operator: "gte", Value: 365}, unused, true},
		{"never used is not used lately", AnnouncementCondition{Type: "unused_days", Operator: "lte", Value: 365}, unused, false},
		{"unknown condition shows nothing", AnnouncementCondition{Type: "later", Operator: "in"}, user, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, oneCondition(tt.cond).Matches(tt.user))
		})
	}
}

func TestAnnouncementTargeting_NormalizeAndValidate_NewConditions(t *testing.T) {
	normalized, err := oneCondition(AnnouncementCondition{Type: "email_domain", Operator: "in", Values: []string{" @Example.com ", "example.com", ""}}).NormalizeAndValidate()
	require.NoError(t, err)
	require.Equal(t, []string{"example.com"}, normalized.AnyOf[0].AllOf[0].Values)

	normalized, err = oneCondition(AnnouncementCondition{Type: "user", Operator: "not_in", UserIDs: []int64{7, 7, 9}}).NormalizeAndValidate()
	require.NoError(t, err)
	require.Equal(t, []int64{7, 9}, normalized.AnyOf[0].AllOf[0].UserIDs)

	tooMany := make([]int64, 1001)
	for i := range tooMany {
		tooMany[i] = int64(i + 1)
	}
	for name, cond := range map[string]AnnouncementCondition{
		"no users":           {Type: "user", Operator: "in"},
		"invalid user":       {Type: "user", Operator: "in", UserIDs: []int64{0}},
		"too many users":     {Type: "user", Operator: "in", UserIDs: tooMany},
		"compared users":     {Type: "user", Operator: "gte", UserIDs: []int64{1}},
		"no domain":          {Type: "email_domain", Operator: "in", Values: []string{" "}},
		"address, no domain": {Type: "email_domain", Operator: "in", Values: []string{"a@example.com"}},
		"unknown role":       {Type: "role", Operator: "in", Values: []string{"owner"}},
		"part of a day":      {Type: "unused_days", Operator: "gte", Value: 1.5},
		"negative days":      {Type: "registered_days", Operator: "lte", Value: -1},
		"equal days":         {Type: "registered_days", Operator: "eq", Value: 1},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := oneCondition(cond).NormalizeAndValidate()
			require.ErrorIs(t, err, ErrAnnouncementInvalidTarget)
		})
	}
}
