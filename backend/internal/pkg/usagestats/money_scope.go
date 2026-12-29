package usagestats

import "context"

// MoneyScope says which charges the money of a statistic leaves out. Requests and tokens always count everybody: they
// were carried. Billing, balances and the customers' own pages never look at it.
type MoneyScope struct {
	// WithoutSubscriptions leaves out what a subscription paid for: its price is a fixed fee, charged elsewhere.
	WithoutSubscriptions bool
	// WithoutAdmins leaves out what administrators used themselves: nobody pays for that.
	WithoutAdmins bool
}

type moneyScopeKey struct{}

// WithMoneyScope returns a context whose statistics count money within the scope.
func WithMoneyScope(ctx context.Context, scope MoneyScope) context.Context {
	return context.WithValue(ctx, moneyScopeKey{}, scope)
}

// MoneyScopeFrom returns the scope of the context; without one all money counts.
func MoneyScopeFrom(ctx context.Context) MoneyScope {
	scope, _ := ctx.Value(moneyScopeKey{}).(MoneyScope)
	return scope
}

// EarnedMoney is the scope of the administrator's overview: what customers paid from their balance.
func EarnedMoney() MoneyScope {
	return MoneyScope{WithoutSubscriptions: true, WithoutAdmins: true}
}
