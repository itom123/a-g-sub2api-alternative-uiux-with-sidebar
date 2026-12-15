package service

import (
	"context"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/tidwall/gjson"
)

type desktopRate struct {
	Kind   string `json:"kind"`
	Unit   string `json:"unit"`
	Amount string `json:"amount"`
	Size   string `json:"size,omitempty"`
}

type desktopPricing struct {
	Status   string        `json:"status"`
	Currency string        `json:"currency"`
	Rates    []desktopRate `json:"rates"`
}

func desktopPrice(status string) desktopPricing {
	return desktopPricing{Status: status, Currency: "USD", Rates: []desktopRate{}}
}

func desktopAmountValid(v float64) bool {
	return v >= 0 && !math.IsInf(v, 0) && !math.IsNaN(v) && !math.Signbit(v)
}

func (p *desktopPricing) add(kind, unit, size string, value float64) bool {
	if !desktopAmountValid(value) {
		return false
	}
	amount := strconv.FormatFloat(roundContextPrice(value), 'f', -1, 64)
	if len(amount) > 48 || amount == "0" && value != 0 {
		return false
	}
	p.Rates = append(p.Rates, desktopRate{Kind: kind, Unit: unit, Amount: amount, Size: size})
	return true
}

type desktopPricer struct {
	gateway    *GatewayService
	openAI     *OpenAIGatewayService
	key        *APIKey
	scope      *DesktopCatalogScope
	visibility *ProviderPricingVisibility
	now        time.Time
	factors    map[*userGroupRateResolver]desktopFactors
	fastLoaded bool
	fastPolicy *OpenAIFastPolicySettings
}

type desktopFactors struct {
	text, image float64
	ok          bool
}

func (p *desktopPricer) multipliers(ctx context.Context, r *userGroupRateResolver) desktopFactors {
	if f, loaded := p.factors[r]; loaded {
		return f
	}
	if p.factors == nil {
		p.factors = make(map[*userGroupRateResolver]desktopFactors)
	}
	group := p.key.Group
	base, ok := r.resolveObserved(ctx, p.key.UserID, group.ID, group.RateMultiplier)
	text, image := computePeakAwareMultipliers(p.key, base, p.now)
	f := desktopFactors{text, image, ok && desktopAmountValid(base)}
	p.factors[r] = f
	return f
}

// Resolve the scheduling input once, before projecting either capabilities
// or prices. A mapping can select an entirely different account pool.
func (p *desktopPricer) route(ctx context.Context, source *desktopModelSource, target desktopTarget) (ChannelMappingResult, []*Account, bool, error) {
	ctx = WithResolvedTargetPlatform(ctx, target.platform)
	group := p.key.Group
	channels, resolver := p.gateway.channelService, p.gateway.resolver
	openAI := domain.UsesOpenAIGateway(target.platform)
	if openAI && p.openAI != nil {
		channels, resolver = p.openAI.channelService, p.openAI.resolver
	}
	if channels == nil && resolver != nil {
		channels = resolver.channelService
	}
	mapping := ChannelMappingResult{MappedModel: target.model}
	var lookup *channelLookup
	if channels != nil {
		var err error
		lookup, err = channels.lookupGroupChannel(ctx, group.ID)
		if err != nil {
			return mapping, nil, false, err
		}
		if lookup != nil {
			mapping = resolveMapping(lookup, group.ID, target.model)
			precheck := billingModelForRestriction(mapping.BillingModelSource, target.model, mapping.MappedModel)
			if precheck != "" && checkRestricted(lookup, group.ID, precheck) {
				return mapping, nil, false, nil
			}
		}
	}
	target.model = mapping.MappedModel
	candidates := source.candidates(target)
	eligible := make([]*Account, 0, len(candidates))
	for _, a := range candidates {
		upstream := a.GetMappedModel(target.model)
		if openAI {
			_, upstream = resolveOpenAIForwardMappedModels(a, target.model, false)
		}
		if lookup != nil && mapping.BillingModelSource == BillingModelSourceUpstream && checkRestricted(lookup, group.ID, upstream) {
			continue
		}
		if target.image != (isOpenAIImageGenerationModel(upstream) || isGeminiCompatibleImageModel(upstream)) {
			continue
		}
		if target.image && target.platform == PlatformOpenAI && !a.SupportsOpenAIImageCapability(OpenAIImagesCapabilityNative) {
			continue
		}
		eligible = append(eligible, a)
	}
	// Pinned discovery can be authoritative without local schedulable rows.
	allowed := len(eligible) != 0 || !mapping.Mapped && len(candidates) == 0
	return mapping, eligible, allowed, nil
}

func (p *desktopPricer) price(ctx context.Context, id string, target desktopTarget, mapping ChannelMappingResult, accounts []*Account) (desktopPricing, bool) {
	ctx = WithResolvedTargetPlatform(ctx, target.platform)
	group := p.key.Group
	billing, resolver, rates := p.gateway.billingService, p.gateway.resolver, p.gateway.userGroupRateResolver
	openAI := domain.UsesOpenAIGateway(target.platform)
	if openAI && p.openAI != nil {
		billing, resolver, rates = p.openAI.billingService, p.openAI.resolver, p.openAI.userGroupRateResolver
	}
	// Public provider visibility is not an employee disclosure grant.
	hidden := p.scope != nil && p.scope.EmployeeID != "" || p.visibility == nil ||
		p.visibility.Hidden(target.platform) || p.visibility.Hidden(group.Platform)
	unavailable := desktopPrice("unavailable")
	if hidden {
		return desktopPrice("hidden"), true
	}
	if billing == nil || resolver == nil || openAI && p.openAI == nil || len(accounts) == 0 {
		return unavailable, true
	}
	if mapping.BillingModelSource == BillingModelSourceResponse {
		return desktopPrice("variable"), true
	}
	var model, serviceTier string
	var longContext, uncertainTier bool
	for i, account := range accounts {
		request := mapping.MappedModel
		upstream := account.GetMappedModel(request)
		var candidate string
		if openAI {
			var concrete string
			concrete, upstream = resolveOpenAIForwardMappedModels(account, request, false)
			candidate = p.openAIBillingID(ctx, account, mapping, id, concrete, upstream)
			if !target.image && account.IsOpenAI() {
				tier, known := p.chatBillingTier(ctx, account, upstream)
				if !known || i != 0 && serviceTier != tier {
					uncertainTier = true
				}
				serviceTier = tier
			}
			if gate := openAILongContextBillingGate(account); gate != nil && *gate {
				longContext = true
			}
		} else {
			result := &ForwardResult{Model: request, UpstreamModel: upstream}
			candidate = p.gateway.recordUsageBillingModel(ctx, p.key, account, result, mapping.ToUsageFields(id, upstream))
		}
		if candidate == "" {
			return unavailable, true
		}
		if model != "" && candidate != model {
			return desktopPrice("variable"), true
		}
		model = candidate
	}
	if model == "" {
		return desktopPricing{}, false
	}
	f := p.multipliers(ctx, rates)
	if !f.ok {
		return unavailable, true
	}
	resolved := resolver.Resolve(ctx, PricingInput{Model: model, GroupID: &group.ID, Group: group})
	if resolved == nil {
		return unavailable, true
	}
	if card := resolved.channelPricing; card != nil {
		if len(card.ReasoningEffortMultipliers) != 0 {
			return desktopPrice("variable"), true
		}
		if resolved.Source == PricingSourceChannel && card.TimePricing != nil && !p.limitTimePricing(card.TimePricing) {
			return unavailable, true
		}
	}
	input := CostInput{
		Ctx: ctx, Group: group, GroupID: &group.ID, Model: model, PricingAt: p.now,
		Resolver: resolver, Resolved: resolved, RequestCount: 1, RateMultiplier: f.text, ServiceTier: serviceTier,
	}
	if target.image {
		input.RateMultiplier = f.image
		return p.imagePrice(billing, input), true
	}
	if !desktopAmountValid(f.text) || !desktopAmountValid(group.PeakMultiplierAt(p.now)) {
		return unavailable, true
	}
	if resolved.Mode == BillingModePerRequest {
		if len(resolved.RequestTiers) != 0 {
			return desktopPrice("variable"), true
		}
		if resolved.channelPricing == nil || resolved.channelPricing.PerRequestPrice == nil {
			return unavailable, true
		}
		cost, err := billing.CalculateCostUnified(input)
		result := desktopPrice("effective")
		if err != nil || cost == nil || !result.add("request", "request", "", cost.ActualCost) {
			return unavailable, true
		}
		return result, true
	}
	if resolved.Mode != BillingModeToken || uncertainTier {
		return desktopPrice("variable"), true
	}
	if longContext {
		input.LongContextBillingEnabled = &longContext
	}
	return desktopTokenPrice(billing, input), true
}

// Use the actual no-tier chat policy, including user-scoped rules. A
// provider-authoritative downgrade is unknown before a response arrives.
func (p *desktopPricer) chatBillingTier(ctx context.Context, account *Account, upstream string) (string, bool) {
	group := p.key.Group
	if (group.ForceOpenAIFast || group.ForceOpenAIUltrafast) && !IsGroupContextValid(group) {
		return "", false
	}
	ctx = context.WithValue(ctx, ctxkey.Group, group)
	ctx = context.WithValue(ctx, ctxkey.UserID, p.key.UserID)
	if p.openAI.settingService != nil {
		if !p.fastLoaded {
			p.fastLoaded = true
			p.fastPolicy = openAIFastPolicySettingsFromContext(ctx)
			if p.fastPolicy == nil {
				settings, err := p.openAI.settingService.GetOpenAIFastPolicySettings(ctx)
				if err == nil {
					p.fastPolicy = settings
				}
			}
		}
		if p.fastPolicy == nil {
			return "", false
		}
		ctx = withOpenAIFastPolicyContext(ctx, p.fastPolicy)
	}
	body, err := p.openAI.applyOpenAIFastPolicyToBody(ctx, account, upstream, []byte("{}"))
	if err != nil {
		return "", false
	}
	tier := gjson.GetBytes(body, "service_tier").String()
	if tier == "" {
		return "", true
	}
	if account.IsShadow() {
		return "", false
	}
	if groupBillsOpenAIFastAtStandard(p.key, account, tier) {
		return "", true
	}
	resolution := ResolveOpenAIServiceTierBilling(account, tier, "default")
	if resolution.Downgraded {
		return "", false
	}
	return resolution.Billing, true
}

// The public alias, mapped request and forwarded ID have different billing
// precedence. Keep the composite explicit-card exception and hosted filters.
func (p *desktopPricer) openAIBillingID(ctx context.Context, a *Account, mapping ChannelMappingResult, id, concrete, upstream string) string {
	composite := p.key.Group.Platform == PlatformComposite
	if composite && upstream != "" && strings.EqualFold(concrete, mapping.MappedModel) &&
		!strings.EqualFold(concrete, upstream) && !p.openAI.billingService.HasIdentifiedPositiveTokenPricing(concrete) {
		concrete = upstream
	}
	model := concrete
	if mapping.BillingModelSource == BillingModelSourceRequested {
		model = id
	} else if mapping.BillingModelSource == BillingModelSourceChannelMapped && mapping.Mapped && mapping.MappedModel != id {
		model = mapping.MappedModel
	}
	if composite && model != concrete && !compositeAliasHasExplicitChannelPrice(p.openAI.resolveOpenAIChannelPricing(ctx, model, p.key), model) {
		model = concrete
	}
	candidates := usageBillingModelCandidates(model, concrete, mapping.MappedModel, id, upstream)
	return firstUsageBillingModel(p.openAI.filterCNProviderBillingModelCandidates(ctx, a, p.key, candidates))
}

// Peak windows are minute-aligned. Channel periods can also turn over at
// second precision. Intersect their next boundary with the broker lifetime.
func (p *desktopPricer) limitTimePricing(config *ChannelTimePricing) bool {
	if len(config.Periods) == 0 {
		return true
	}
	location, err := loadChannelTimePricingLocation(config.Timezone)
	if err != nil {
		return false
	}
	periods, err := parseChannelTimePeriods(config.Periods)
	if err != nil {
		return false
	}
	local := p.now.In(location)
	second := local.Hour()*3600 + local.Minute()*60 + local.Second()
	for _, period := range periods {
		for _, boundary := range []int{period.start, period.end} {
			if boundary > second {
				end := p.now.Truncate(time.Second).Add(time.Duration(boundary-second) * time.Second)
				p.scope.LimitExpiry(&end)
			}
		}
	}
	return true
}

func desktopTokenPrice(billing *BillingService, input CostInput) desktopPricing {
	missing := desktopPrice("unavailable")
	resolved := input.Resolved
	fields := explicitContextPricingFields(resolved, 1)
	identified := billing.HasIdentifiedPositiveTokenPricing(input.Model)
	if !identified && (!fields.input || !fields.output) {
		return missing
	}
	plan := *resolved
	if input.LongContextBillingEnabled != nil && *input.LongContextBillingEnabled {
		plan.longContextPricingEnabled = true
	}
	if len(billing.contextPricingBreakpoints(input.Resolver, &plan, input.Model).bounds) > 0 ||
		resolved.BasePricing != nil && len(resolved.BasePricing.ReasoningEffortMultipliers) != 0 {
		return desktopPrice("variable")
	}
	// Probe the same error-bearing calculation as settlement. A confirmed
	// zero multiplier still requires an identified, complete underlying pair.
	zero := input.RateMultiplier == 0
	if zero {
		input.RateMultiplier = 1
	}
	tier, err := probeContextTier(contextSegment{}, resolved, func(tokens UsageTokens) (*CostBreakdown, error) {
		input.Tokens = tokens
		cost, err := billing.CalculateCostUnified(input)
		if err != nil || cost == nil || !desktopAmountValid(cost.ActualCost) {
			return nil, errDesktopCatalog
		}
		return cost, nil
	})
	if err != nil || tier.Input == nil || tier.Output == nil {
		return missing
	}
	result := desktopPrice("effective")
	for _, component := range []struct {
		kind     string
		price    *float64
		explicit bool
	}{
		{"input", tier.Input, fields.input}, {"output", tier.Output, fields.output},
		{"cache_read", tier.CacheRead, fields.cacheRead}, {"cache_write", tier.CacheWrite, fields.cacheWrite},
	} {
		if component.price == nil || !identified && !component.explicit {
			continue
		}
		value := *component.price * 1_000_000
		if zero {
			value = 0
		}
		if !result.add(component.kind, "million_tokens", "", value) {
			return missing
		}
	}
	return result
}

func (p *desktopPricer) imagePrice(billing *BillingService, input CostInput) desktopPricing {
	resolved := input.Resolved
	missing := desktopPrice("unavailable")
	if !desktopAmountValid(input.RateMultiplier) || p.key.Group.ImageRateIndependent && !desktopAmountValid(p.key.Group.ImageRateMultiplier) {
		return missing
	}
	if !imageCountBillingApplies(p.key, true) && resolved.channelPricing != nil && resolved.Mode == BillingModeToken {
		return desktopPrice("variable")
	}
	card := resolved.channelPricing
	countCard := card != nil && (resolved.Mode == BillingModePerRequest || resolved.Mode == BillingModeImage)
	result := desktopPrice("effective")
	for _, size := range []string{"1K", "2K", "4K"} {
		var cost *CostBreakdown
		// Same precedence as calculateOpenAIImageCost, stopping before
		// unverified defaults or the error-to-fallback conversion.
		if !(countCard && resolved.Source == PricingSourceGroup) && apiKeyHasConfiguredImagePrice(p.key, size) {
			cost = billing.CalculateImageCost(input.Model, size, 1, imagePriceConfigFromAPIKey(p.key), input.RateMultiplier)
		} else if countCard {
			if input.Resolver.GetRequestTierPrice(resolved, size) == 0 && card.PerRequestPrice == nil {
				continue
			}
			input.SizeTier = size
			var err error
			cost, err = billing.CalculateCostUnified(input)
			if err != nil {
				return missing
			}
		} else {
			// The final billing fallback includes a generic example for models
			// without a tariff. Only name-identified image pricing is publishable.
			if _, known := getDefaultGrokImagineImagePrice(input.Model, size); !known {
				if billing.pricingService == nil {
					continue
				}
				exact := billing.pricingService.GetIdentifiedModelPricing(input.Model)
				if exact == nil || exact.OutputCostPerImage <= 0 {
					continue
				}
			}
			cost = billing.CalculateImageCost(input.Model, size, 1, nil, input.RateMultiplier)
		}
		if cost == nil || !result.add("image", "image", size, cost.ActualCost) {
			return missing
		}
	}
	if len(result.Rates) == 0 {
		return missing
	}
	return result
}
