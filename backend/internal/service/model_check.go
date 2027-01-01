package service

// What the weekly model check (internal/modelcheck) needs from the accounts and from Telegram. It is a customer of the
// gateway: these functions only read.

import (
	"context"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/domain"
)

const (
	modelCheckMaxLoad     = 50   // percent of an account's requests at once
	modelCheckMaxWeek     = 90.0 // percent of the week's allowance
	modelCheckMaxFiveHour = 80.0
)

// ModelCheckHasRoom says whether at least one account that may answer the model for this group is half free and not near
// a limit. The test waits otherwise, so that customers come first.
func ModelCheckHasRoom(ctx context.Context, accounts AccountRepository, load *ConcurrencyService, groupID int64, model string) (bool, error) {
	list, err := accounts.ListModelAvailabilityCandidates(ctx, &groupID, domain.ConcretePlatformIDs(), false)
	if err != nil {
		return false, err
	}
	var free []AccountWithConcurrency
	known := false
	for i := range list {
		a := &list[i]
		if a.IsSyntheticUITest() || CompositeAccountClaimStrength(a, model) == CompositeClaimNone {
			continue
		}
		known = true
		if a.IsSchedulableForModelWithContext(ctx, model) && !modelCheckNearLimit(a) {
			free = append(free, AccountWithConcurrency{ID: a.ID, MaxConcurrency: a.EffectiveLoadFactor()})
		}
	}
	if len(free) == 0 {
		// No account has this model: waiting would not help. The gateway then says so by itself.
		return !known, nil
	}
	loads, err := load.GetAccountsLoadBatch(ctx, free)
	if err != nil {
		return false, err
	}
	for _, a := range free {
		if l := loads[a.ID]; l == nil || l.WaitingCount == 0 && l.LoadRate < modelCheckMaxLoad {
			return true, nil
		}
	}
	return false, nil
}

func modelCheckNearLimit(a *Account) bool {
	pace, known := weeklyPaceOf(a, time.Now())
	return known && (pace.used >= modelCheckMaxWeek || pace.fiveHour >= modelCheckMaxFiveHour)
}

// TellAdmins sends a message to every linked administrator who gets alerts. It reports how many were reached.
func (s *TelegramService) TellAdmins(ctx context.Context, render func(lang string) string) int {
	if !s.AdminAlertsActive(ctx) {
		return 0
	}
	rt := s.runtime(ctx)
	site := s.siteName(ctx)
	return s.sendToAdmins(ctx, rt, func(lang string) string { return telegramNoticeText(site, render(lang)) })
}
