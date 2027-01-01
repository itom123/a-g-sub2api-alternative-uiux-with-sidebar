// Package fingerprint decides what three-reply rounds of dubias say about a model. The rules are fixed here and in the
// tests, before anyone looks at a result. A verdict is a statistical match, never a proof, and it says nothing about
// the reasoning effort.
package fingerprint

import (
	"regexp"
	"slices"
	"strings"
)

// Names of ours that are not the name of a library entry. An alias of a provider moves to a new version without notice;
// then the check reports a similar version, and the administrator names the new entry for that model.
var entries = map[string][]string{
	// DeepSeek's price page (31 December 2026) names the version behind each of its names.
	"deepseek-flash":    {"deepseek-v4.1-flash-1214"},
	"deepseek-v4-flash": {"deepseek-v4.1-flash-1214"},
	"deepseek-v4-pro":   {"deepseek-v4-pro-0813"},
	// Two names, one base model: the library lists only gpt-6-astra (dubias, "The two names share one library entry").
	"gpt-6.1-sol": {"gpt-6-astra"},
}

var (
	datedName = regexp.MustCompile(`-20\d{6}$`)
	dashed    = regexp.MustCompile(`(\d)-(\d)`)
	version   = regexp.MustCompile(`^v?\d+(\.\d+)*$`)
)

// Entries returns the library entries that count as this model. The administrator's own choice comes first.
func Entries(model, chosen string) []string {
	if chosen = strings.TrimSpace(chosen); chosen != "" {
		return []string{chosen}
	}
	name := strings.ToLower(strings.TrimSpace(model))
	if i := strings.LastIndex(name, "/"); i >= 0 {
		name = name[i+1:]
	}
	if known, ok := entries[name]; ok {
		return slices.Clone(known)
	}
	name = datedName.ReplaceAllString(name, "")
	if strings.HasPrefix(name, "claude-") {
		name = dashed.ReplaceAllString(name, "$1.$2")
	}
	return []string{name}
}

// Line is the product line of an entry: its name without versions and dates. gpt-6.2-astra and gpt-6.3-astra are one
// line; gpt-5.6-luna is another one, because it is another product and not an older version.
func Line(entry string) string {
	words := strings.Split(strings.ToLower(entry), "-")
	kept := words[:0:0]
	for _, w := range words {
		if !version.MatchString(w) {
			kept = append(kept, w)
		}
	}
	return strings.Join(kept, "-")
}
