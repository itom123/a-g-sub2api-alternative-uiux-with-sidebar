package service

// officialPriceRate is the multiplier for providers that billsAtOfficialPrice names.
const officialPriceRate = 1.0

// billsAtOfficialPrice reports whether requests answered by this provider cost
// the customer the provider's own price. Kimi and DeepSeek run on pay-as-you-go
// API keys, not on subscriptions, so no group, personal, peak or image
// multiplier applies to them. DeepSeek's own peak hours still do: they are part
// of its price.
func billsAtOfficialPrice(platform string) bool {
	return platform == PlatformDeepseek || platform == PlatformKimi
}

// OfficialPriceRate is the multiplier a price page must use for this provider's
// models instead of the group's or the person's. It is nil when those apply.
func OfficialPriceRate(platform string) *float64 {
	if !billsAtOfficialPrice(platform) {
		return nil
	}
	rate := officialPriceRate
	return &rate
}

func accountBillsAtOfficialPrice(account *Account) bool {
	return account != nil && billsAtOfficialPrice(account.Platform)
}
