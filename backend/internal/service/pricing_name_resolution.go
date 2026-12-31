package service

import (
	"regexp"
	"slices"
	"strings"
)

// A request can write a listed model in more than one way. This file finds the
// price list entry that such a name refers to, so that one model has one price.
// Only a name that no entry answers to is left to the family guesses.

var (
	pricingVendorPrefixPattern = regexp.MustCompile(`^(?:[a-z-]+\.)?anthropic\.`)

	// Endings that select how a model runs, not which model it is. Where the
	// price list has both X and X with one of these endings, the two have the
	// same price. "-fast" is not here: it does change the price.
	pricingEndingPatterns = []*regexp.Regexp{
		regexp.MustCompile(`\[1m\]$`),
		regexp.MustCompile(`-v\d+:\d+$`),
		regexp.MustCompile(`@[a-z0-9]+$`),
		regexp.MustCompile(`-(?:\d{8}|\d{4}-\d{2}-\d{2})$`),
		regexp.MustCompile(`-(?:latest|thinking|tiered|openai-compact)$`),
	}
	// Not for a Claude name: there a preview is another model.
	pricingPreviewPattern      = regexp.MustCompile(`-preview$`)
	pricingEffortPattern       = regexp.MustCompile(`-(?:none|minimal|low|medium|high|xhigh|max)$`)
	pricingEffortFamilyPattern = regexp.MustCompile(`(?:^|[/.])(?:claude|gpt|gemini|grok|codex)-`)

	claudeDottedVersionPattern = regexp.MustCompile(`(\d)\.(\d)`)
	claudeVersionFirstPattern  = regexp.MustCompile(`^claude-(\d(?:-\d)?)-(opus|sonnet|haiku|fable|mythos)($|-.*)`)
	claudeFamilyFirstPattern   = regexp.MustCompile(`^claude-(opus|sonnet|haiku|fable|mythos)-(\d(?:-\d)?)($|-.*)`)
	claudeZeroMinorPattern     = regexp.MustCompile(`^(claude-(?:[a-z]+-\d|\d-[a-z]+))-0($|-)`)
	// The line and the version that a Claude name gives, before any other words.
	claudeLineVersionPattern = regexp.MustCompile(`^claude-(opus|sonnet|haiku|fable|mythos)(-\d(?:-\d)?)?(?:-[a-z].*)?$`)
)

// pricingSpellings returns the other ways to write a model name, those that
// change the name least first.
func pricingSpellings(model string) []string {
	seen := map[string]bool{model: true}
	spellings := []string{model}
	for i := 0; i < len(spellings); i++ {
		for _, next := range respellModel(spellings[i]) {
			if next != "" && !seen[next] {
				seen[next] = true
				spellings = append(spellings, next)
			}
		}
	}
	return spellings[1:]
}

// respellModel changes one thing in a model name, in each way that keeps the model.
func respellModel(name string) []string {
	out := []string{lastSegment(name), pricingVendorPrefixPattern.ReplaceAllString(name, "")}
	for _, ending := range pricingEndingPatterns {
		out = append(out, ending.ReplaceAllString(name, ""))
	}
	if !strings.Contains(name, "claude") {
		out = append(out, pricingPreviewPattern.ReplaceAllString(name, ""))
	}
	// An effort level only for a family that has effort levels, or when what is
	// left still has a version: "mistral-medium" is a model.
	if base := pricingEffortPattern.ReplaceAllString(name, ""); pricingEffortFamilyPattern.MatchString(base) || strings.ContainsAny(base, "0123456789") {
		out = append(out, base)
	}
	if strings.HasPrefix(name, "claude-") {
		out = append(out,
			claudeDottedVersionPattern.ReplaceAllString(name, "$1-$2"),
			claudeVersionFirstPattern.ReplaceAllString(name, "claude-$2-$1$3"),
			claudeFamilyFirstPattern.ReplaceAllString(name, "claude-$2-$1$3"),
			claudeZeroMinorPattern.ReplaceAllString(name, "$1$2"),
		)
	}
	return out
}

// ListedModelName returns the price list entry that a model name refers to, or
// "" when no entry does. Price rules that read the model's name (DeepSeek's
// rates, OpenAI's cache write price) must read this name, not the spelling.
func (s *PricingService) ListedModelName(model string) string {
	if s == nil {
		return ""
	}
	model = strings.ToLower(strings.TrimSpace(model))
	if model == "" {
		return ""
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.listedKeyLocked(model)
}

// listedKeyLocked is ListedModelName for a lower case name. The caller holds s.mu.
func (s *PricingService) listedKeyLocked(model string) string {
	key := s.listedKeyUnresolvedLocked(model)
	if target := s.aliasTargetLocked(key); target != "" {
		return target
	}
	return key
}

// listedKeyUnresolvedLocked finds the entry for a name. The entry can be an alias.
func (s *PricingService) listedKeyUnresolvedLocked(model string) string {
	if key := s.identifiedKeyLocked(s.buildModelLookupCandidates(model)); key != "" {
		return key
	}
	spellings := pricingSpellings(model)
	for _, spelling := range spellings {
		if key := s.identifiedKeyLocked(s.buildModelLookupCandidates(spelling)); key != "" {
			return key
		}
	}

	spellings = append([]string{model}, spellings...)
	// A name with no version means the current model. The price list says which
	// that is, as the alias "<name>-latest".
	for _, spelling := range spellings {
		if slices.Contains([]string{"opus", "sonnet", "haiku", "fable"}, spelling) {
			spelling = "claude-" + spelling
		}
		if key := s.aliasTargetLocked(spelling + "-latest"); key != "" {
			return key
		}
	}
	// A Claude name can have other words after its line and version. "fast" and
	// "preview" are not among them: fast mode has its own price, and a preview is
	// another model.
	for _, spelling := range spellings {
		m := claudeLineVersionPattern.FindStringSubmatch(spelling)
		if m == nil || strings.Contains(model, "-fast") || strings.Contains(model, "-preview") {
			continue
		}
		if m[2] == "" {
			if key := s.aliasTargetLocked("claude-" + m[1] + "-latest"); key != "" {
				return key
			}
			continue
		}
		version := strings.TrimPrefix(m[2], "-")
		for _, name := range []string{"claude-" + m[1] + "-" + version, "claude-" + version + "-" + m[1]} {
			if key := s.identifiedKeyLocked([]string{name}); key != "" {
				return key
			}
		}
	}
	return ""
}

// aliasTargetLocked returns the entry that the price list declares name to be an
// alias of, or "". The official catalog loader resolves `alias_of` and records the
// final entry on the alias. The caller holds s.mu.
func (s *PricingService) aliasTargetLocked(name string) string {
	pricing := s.pricingData[name]
	if pricing == nil || pricing.aliasTarget == "" {
		return ""
	}
	if _, ok := s.pricingData[pricing.aliasTarget]; !ok {
		return ""
	}
	return pricing.aliasTarget
}
