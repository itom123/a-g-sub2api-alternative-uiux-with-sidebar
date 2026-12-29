package admin

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	"github.com/stretchr/testify/require"
)

// The scope may depend only on what the cache keys hold: user, key and billing type. Anything else would let one answer
// stand for another.
func TestEarnedMoneyFollowsTheFilters(t *testing.T) {
	balance := int8(0)
	for name, test := range map[string]struct {
		user, key int64
		billing   *int8
		want      usagestats.MoneyScope
	}{
		"overview":       {want: usagestats.MoneyScope{WithoutSubscriptions: true, WithoutAdmins: true}},
		"one user":       {user: 1, want: usagestats.MoneyScope{WithoutSubscriptions: true}},
		"one key":        {key: 1, want: usagestats.MoneyScope{WithoutSubscriptions: true}},
		"one billing":    {billing: &balance, want: usagestats.MoneyScope{WithoutAdmins: true}},
		"user + billing": {user: 1, billing: &balance},
	} {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, test.want, usagestats.MoneyScopeFrom(earnedMoney(context.Background(), test.user, test.key, test.billing)))
		})
	}
	require.Equal(t, usagestats.MoneyScope{}, usagestats.MoneyScopeFrom(context.Background()), "nobody else gets a scope")
}
