package claude

import (
	"regexp"
	"strings"
	"unicode"
)

var (
	effortLowMediumHigh         = []string{"low", "medium", "high"}
	effortLowMediumHighMax      = []string{"low", "medium", "high", "max"}
	effortLowMediumHighXHighMax = []string{"low", "medium", "high", "xhigh", "max"}
)

var effortFamilies = []struct {
	family string
	levels []string
}{
	{family: "claude-mythos-preview", levels: effortLowMediumHighMax},
	{family: "claude-mythos-5", levels: effortLowMediumHighXHighMax},
	{family: "claude-fable-5", levels: effortLowMediumHighXHighMax},
	{family: "claude-sonnet-4-6", levels: effortLowMediumHighMax},
	{family: "claude-sonnet-5-6", levels: effortLowMediumHighXHighMax},
	{family: "claude-sonnet-5-5", levels: effortLowMediumHighXHighMax},
	{family: "claude-sonnet-5", levels: effortLowMediumHighXHighMax},
	{family: "claude-opus-4-8", levels: effortLowMediumHighXHighMax},
	{family: "claude-opus-4-7", levels: effortLowMediumHighXHighMax},
	{family: "claude-opus-4-6", levels: effortLowMediumHighMax},
	{family: "claude-opus-4-5", levels: effortLowMediumHigh},
	{family: "claude-opus-5-6", levels: effortLowMediumHighXHighMax},
	{family: "claude-opus-5-5", levels: effortLowMediumHighXHighMax},
	{family: "claude-opus-5", levels: effortLowMediumHighXHighMax},
	{family: "claude-haiku-5-5", levels: effortLowMediumHighXHighMax},
}

// EffortLevelsForModel returns the output_config.effort values accepted by a
// Claude model, ordered from the lightest to the deepest reasoning level.
func EffortLevelsForModel(model string) []string {
	id := normalizeEffortModelID(model)
	for _, entry := range effortFamilies {
		if id == entry.family || strings.HasPrefix(id, entry.family+"-") {
			return append([]string(nil), entry.levels...)
		}
	}
	return nil
}

// Claude56ModelID returns the exact 5.6 catalog ID, or an empty string for other models.
func Claude56ModelID(model string) string {
	id := normalizeEffortModelID(model)
	switch id {
	case "claude-opus-5-6", "claude-sonnet-5-6":
		return id
	}
	return ""
}

// PreservesThinkingSignatures identifies models whose signed thinking history
// must survive request filtering and protocol conversion.
func PreservesThinkingSignatures(model string) bool {
	switch normalizeEffortModelID(model) {
	case "claude-opus-5-6", "claude-sonnet-5-6", "claude-opus-5-5", "claude-sonnet-5-5",
		"claude-haiku-5-5", "claude-fable-5-2", "claude-mythos-5-2":
		return true
	}
	return false
}

// IsOpus55 identifies the fixed Opus 5.5 ID after provider/local suffix normalization.
func IsOpus55(model string) bool {
	return normalizeEffortModelID(model) == "claude-opus-5-5"
}

// IsSonnet55 identifies the fixed Sonnet 5.5 ID after provider/local suffix normalization.
func IsSonnet55(model string) bool {
	return normalizeEffortModelID(model) == "claude-sonnet-5-5"
}

// sonnet5Re captures what follows "claude-sonnet-5" and could make it another
// model: more digits, or a version number.
var sonnet5Re = regexp.MustCompile(`claude-sonnet-5(\d*)(?:[-.](\d+))?`)

// IsSonnet5 identifies Sonnet 5 itself in any spelling, with any provider prefix
// or suffix (us.anthropic.claude-sonnet-5-v1, claude-sonnet-5-thinking). A short
// number after the 5 is a minor version (5.5, 5-6) and names another model.
// Eight digits are a release date.
func IsSonnet5(model string) bool {
	m := sonnet5Re.FindStringSubmatch(strings.ToLower(model))
	return m != nil && m[1] == "" && (m[2] == "" || m[2] == "0" || len(m[2]) == 8)
}

// claude5xRe finds a Claude 5.x name, its whole minor number and a preview mark.
var claude5xRe = regexp.MustCompile(`claude-(opus|sonnet|haiku|fable|mythos)-5[-.](\d+)(-preview)?`)

// PriceModelID returns the ID whose price a spelling of a later Claude 5.x model
// takes, with any provider prefix or suffix (us.anthropic.claude-opus-5-5-v1,
// claude-sonnet-5.6-latest), or an empty string for other models. A preview is
// not matched here: the price list decides for it. It is for price lookup only: the request rules (thinking, effort,
// sampling, beta headers) keep to the exact IDs of IsOpus55 and the functions
// beside it.
func PriceModelID(model string) string {
	m := claude5xRe.FindStringSubmatch(strings.ToLower(model))
	if m == nil || m[3] != "" {
		return ""
	}
	switch id := "claude-" + m[1] + "-5-" + m[2]; id {
	case "claude-opus-5-5", "claude-opus-5-6", "claude-sonnet-5-5", "claude-sonnet-5-6",
		"claude-haiku-5-5", "claude-fable-5-2", "claude-mythos-5-2":
		return id
	}
	return ""
}

// IsHaiku55 identifies the fixed Haiku 5.5 ID after provider/local suffix normalization.
func IsHaiku55(model string) bool {
	return normalizeEffortModelID(model) == "claude-haiku-5-5"
}

// IsFable52 identifies Fable 5.2 after provider/local suffix normalization.
func IsFable52(model string) bool {
	return normalizeEffortModelID(model) == "claude-fable-5-2"
}

// IsMythos52 identifies Mythos 5.2 after provider/local suffix normalization.
func IsMythos52(model string) bool {
	return normalizeEffortModelID(model) == "claude-mythos-5-2"
}

func normalizeEffortModelID(model string) string {
	id := strings.ToLower(strings.TrimSpace(model))
	id = strings.TrimPrefix(id, "models/")
	if slash := strings.IndexByte(id, '/'); slash >= 0 {
		id = strings.TrimPrefix(strings.TrimSpace(id[slash+1:]), "models/")
	}
	for _, prefix := range []string{"us.", "eu.", "apac.", "jp.", "au.", "us-gov.", "global."} {
		id = strings.TrimPrefix(id, prefix)
	}
	id = strings.TrimPrefix(id, "anthropic.")
	id = strings.TrimSuffix(id, "-thinking")
	// OpenRouter uses dotted minor versions for some models. Normalize them
	// before effort, thinking, and billing family lookups.
	if id == "claude-opus-5.6" {
		id = "claude-opus-5-6"
	}
	if id == "claude-opus-5.5" {
		id = "claude-opus-5-5"
	}
	if id == "claude-sonnet-5.6" {
		id = "claude-sonnet-5-6"
	}
	if id == "claude-sonnet-5.5" {
		id = "claude-sonnet-5-5"
	}
	if id == "claude-haiku-5.5" {
		id = "claude-haiku-5-5"
	}
	if mapped, ok := ModelIDReverseOverrides[id]; ok {
		id = mapped
	}
	if len(id) >= 9 {
		suffix := id[len(id)-9:]
		if suffix[0] == '-' || suffix[0] == '@' {
			digits := true
			for _, r := range suffix[1:] {
				if !unicode.IsDigit(r) {
					digits = false
					break
				}
			}
			if digits {
				id = id[:len(id)-9]
			}
		}
	}
	return id
}
