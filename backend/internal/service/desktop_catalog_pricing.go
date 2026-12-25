package service

import (
	"context"
	"math"
	"slices"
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
	channels   map[*ChannelService]*channelCache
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

// Ordinary gateway reads can continue during channel backoff. A catalogue
// cannot turn that fallback into a verified price or model admission.
func (p *desktopPricer) observeChannels(ctx context.Context, service *ChannelService) error {
	if service == nil || p.channels[service] != nil {
		return nil
	}
	cache, err := service.loadCache(ctx)
	if err != nil {
		return err
	}
	if cache.loadFailed {
		return errDesktopCatalog
	}
	if p.channels == nil {
		p.channels = make(map[*ChannelService]*channelCache)
	}
	p.channels[service] = cache
	if p.scope != nil {
		end := cache.loadedAt.Add(channelCacheTTL)
		p.scope.LimitExpiry(&end)
	}
	return nil
}

// Chat Completions (including raw passthrough) sets BillingModel explicitly.
// Images returns the channel request as Model and only maps UpstreamModel.
func desktopForwardModels(a *Account, request string, image bool) (string, string) {
	if image || !domain.UsesOpenAIGateway(a.Platform) {
		upstream := a.GetMappedModel(request)
		return forwardResultBillingModel(request, upstream), upstream
	}
	model := resolveOpenAIForwardModel(a, request, "")
	return model, normalizeOpenAIModelForUpstream(a, model)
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
	if resolver != nil && resolver.channelService != channels {
		if err := p.observeChannels(ctx, resolver.channelService); err != nil {
			return mapping, nil, false, err
		}
	}
	var lookup *channelLookup
	if channels != nil {
		if err := p.observeChannels(ctx, channels); err != nil {
			return mapping, nil, false, err
		}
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
	// Images selects accounts with the pre-channel routing model, then
	// forwards the mapped request. Chat selects with the mapped name.
	if !target.image {
		target.model = mapping.MappedModel
	}
	candidates := source.candidates(target)
	eligible := make([]*Account, 0, len(candidates))
	for _, a := range candidates {
		_, upstream := desktopForwardModels(a, mapping.MappedModel, target.image)
		if lookup != nil && mapping.BillingModelSource == BillingModelSourceUpstream && checkRestricted(lookup, group.ID, upstream) {
			continue
		}
		if target.image != (isOpenAIImageGenerationModel(upstream) || isGeminiCompatibleImageModel(upstream)) {
			continue
		}
		if target.image && target.platform == PlatformOpenAI {
			req := OpenAIImagesRequest{RequiredCapability: OpenAIImagesCapabilityNative}
			if !a.SupportsOpenAIImageCapability(req.RequiredCapabilityForModel(mapping.MappedModel)) ||
				validateCompatibleImagesModel(mapping.MappedModel) != nil ||
				isGeminiCompatibleImageModel(upstream) && a.Type != AccountTypeAPIKey {
				continue
			}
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
	var model string
	var serviceTiers []string
	var longContext, uncertainTier bool
	for _, account := range accounts {
		request := mapping.MappedModel
		concrete, upstream := desktopForwardModels(account, request, target.image)
		var candidate string
		if openAI {
			if target.image && target.platform != PlatformOpenAI && (mapping.Mapped || request != id || upstream != request) {
				return desktopPrice("variable"), true
			}
			candidate = p.openAIBillingID(ctx, account, mapping, id, concrete, upstream)
			if !target.image {
				requested, known := p.chatOutboundTier(ctx, account, upstream)
				if !known {
					uncertainTier = true
				} else {
					// Include no observation (also unknown or conflicting)
					// and every normalized OpenAI response processing tier.
					for _, observed := range [...]string{"", "default", "scale", "flex", OpenAIFastTierPriority} {
						tier := p.customerTier(account, requested, observed)
						if !slices.Contains(serviceTiers, tier) {
							serviceTiers = append(serviceTiers, tier)
						}
					}
				}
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
	f := desktopFactors{text: officialPriceRate, image: officialPriceRate, ok: true}
	if !billsAtOfficialPrice(target.platform) {
		f = p.multipliers(ctx, rates)
	}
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
		Resolver: resolver, Resolved: resolved, RequestCount: 1, RateMultiplier: f.text,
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
	if len(serviceTiers) > 0 {
		input.ServiceTier, serviceTiers = serviceTiers[0], serviceTiers[1:]
	}
	return desktopTokenPrice(billing, input, serviceTiers...), true
}

// Use the actual no-tier chat policy, including user-scoped rules.
func (p *desktopPricer) chatOutboundTier(ctx context.Context, account *Account, upstream string) (string, bool) {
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
	if account.IsShadow() {
		return "", false
	}
	return gjson.GetBytes(body, "service_tier").String(), true
}

// RecordUsage resolves the response first. Free Fast then substitutes the
// standard customer charge only for the remaining priority requests.
func (p *desktopPricer) customerTier(account *Account, requested, observed string) string {
	tier := ResolveOpenAIServiceTierBilling(account, requested, observed).Billing
	if groupBillsOpenAIFastAtStandard(p.key, account, tier) {
		return ""
	}
	return tier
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

func desktopTokenPrice(billing *BillingService, input CostInput, alternateTiers ...string) desktopPricing {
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
	var variable bool
	tier, err := probeContextTier(contextSegment{}, resolved, func(tokens UsageTokens) (*CostBreakdown, error) {
		input.Tokens = tokens
		cost, err := billing.CalculateCostUnified(input)
		if err != nil || cost == nil || !desktopAmountValid(cost.ActualCost) {
			return nil, errDesktopCatalog
		}
		// Compare the actual customer charge before rounding unit rates.
		for _, serviceTier := range alternateTiers {
			alternate := input
			alternate.ServiceTier = serviceTier
			other, err := billing.CalculateCostUnified(alternate)
			if err != nil || other == nil || !desktopAmountValid(other.ActualCost) || other.ActualCost != cost.ActualCost {
				variable = true
				return nil, errDesktopCatalog
			}
		}
		if zero {
			base := input
			base.RateMultiplier = 1
			cost, err = billing.CalculateCostUnified(base)
			if err != nil || cost == nil || !desktopAmountValid(cost.ActualCost) {
				return nil, errDesktopCatalog
			}
		}
		return cost, nil
	})
	if variable {
		return desktopPrice("variable")
	}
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
		if (!countCard || resolved.Source != PricingSourceGroup) && apiKeyHasConfiguredImagePrice(p.key, size) {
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
