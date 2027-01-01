package fingerprint

import (
	"slices"
	"testing"
)

func round(top string, p float64) Round { return Round{Top: top, Confidence: &p, Valid: 3} }

func TestEntries(t *testing.T) {
	for _, c := range []struct {
		model, chosen string
		want          []string
	}{
		{"claude-opus-5-6", "", []string{"claude-opus-5.6"}},
		{"claude-haiku-4-5-20251001", "", []string{"claude-haiku-4.5"}},
		{"anthropic/claude-sonnet-5", "", []string{"claude-sonnet-5"}},
		{"gpt-6.3-astra", "", []string{"gpt-6.3-astra"}},
		{"gpt-6.1-sol", "", []string{"gpt-6-astra"}},
		{"deepseek-flash", "", []string{"deepseek-v4.1-flash-1214"}},
		{"deepseek-flash", "deepseek-v5-flash", []string{"deepseek-v5-flash"}},
		{"deepseek-v4-pro", "", []string{"deepseek-v4-pro-0813"}},
	} {
		if got := Entries(c.model, c.chosen); !slices.Equal(got, c.want) {
			t.Errorf("Entries(%q, %q) = %v, want %v", c.model, c.chosen, got, c.want)
		}
	}
}

func TestLine(t *testing.T) {
	for entry, want := range map[string]string{
		"gpt-6.3-astra": "gpt-astra", "gpt-5.6-luna": "gpt-luna", "gpt-5.5": "gpt", "claude-opus-5.6": "claude-opus",
		"deepseek-v4.1-flash-1214": "deepseek-flash", "deepseek-v4-pro-0813": "deepseek-pro", "qwen3.8-max-0902": "qwen3.8-max",
	} {
		if got := Line(entry); got != want {
			t.Errorf("Line(%q) = %q, want %q", entry, got, want)
		}
	}
}

func TestDecide(t *testing.T) {
	const model = "gpt-6.3-astra"
	hit, near, other := round("gpt-6.3-astra", .99), round("gpt-6.2-astra", .9), round("gpt-5.6-luna", 1)
	weak, edge := round("gpt-6.3-astra", .74), round("gpt-6.3-astra", .75)
	none := Round{Valid: 2, Top: "gpt-6.3-astra"}
	replay := round("gpt-6.3-astra", 1)
	replay.Replay = true
	for name, c := range map[string]struct {
		rounds []Round
		enough bool
		want   Outcome
	}{
		"first round matches":               {[]Round{hit}, true, Match},
		"exactly 75% counts":                {[]Round{edge}, true, Match},
		"below 75% never counts":            {[]Round{weak, weak, weak}, true, Unconfirmed},
		"weak, then sure":                   {[]Round{weak, hit}, true, Match},
		"one round of another line":         {[]Round{other}, false, Unconfirmed},
		"a match does not wipe out another": {[]Round{other, hit}, false, Unconfirmed},
		"two of three match":                {[]Round{other, hit, hit}, true, Match},
		"two of three are another line":     {[]Round{other, hit, other}, true, Unconfirmed},
		"another line three times":          {[]Round{other, other, other}, true, Unconfirmed},
		"another version, then sure":        {[]Round{near, hit}, true, Match},
		"another version":                   {[]Round{near, near, near}, true, Similar},
		"another version and weak":          {[]Round{near, weak, weak}, true, Similar},
		"another version and another line":  {[]Round{near, other, weak}, true, Unconfirmed},
		"no round had three replies":        {[]Round{none, none, none}, true, Incomplete},
		"an exact replay is no result":      {[]Round{replay, replay, replay}, true, Incomplete},
		"replay, then sure":                 {[]Round{replay, hit}, true, Match},
		"nothing yet":                       {nil, false, Incomplete},
	} {
		accepted := Entries(model, "")
		if got := Enough(model, accepted, c.rounds); got != c.enough {
			t.Errorf("%s: Enough = %v", name, got)
		}
		if got := Decide(model, accepted, true, c.rounds); got != c.want {
			t.Errorf("%s: Decide = %s, want %s", name, got, c.want)
		}
	}
	if got := Decide(model, nil, false, []Round{hit}); got != NotInLibrary {
		t.Errorf("missing entry: %s", got)
	}
}

// gpt-6.1-sol has no entry of its own. Its accepted entry is gpt-6-astra, so other versions of both lines are similar.
func TestSharedEntry(t *testing.T) {
	accepted := Entries("gpt-6.1-sol", "")
	for top, want := range map[string]Reading{"gpt-6-astra": Hit, "gpt-6.2-astra": Near, "gpt-6.2-sol": Near, "gpt-6-luna": Other} {
		if got := Read("gpt-6.1-sol", accepted, round(top, .9)); got != want {
			t.Errorf("%s: %s, want %s", top, got, want)
		}
	}
}

func TestShown(t *testing.T) {
	const model = "gpt-6.3-astra"
	accepted := Entries(model, "")
	rounds := []Round{round("gpt-5.6-luna", .8), round("gpt-6.3-astra", .9), round("gpt-5.6-luna", .97)}
	if got := Shown(model, accepted, Decide(model, accepted, true, rounds), rounds); got != 2 {
		t.Errorf("an unconfirmed week must show the surest other name, got round %d", got)
	}
	if got := Shown(model, accepted, Incomplete, nil); got != -1 {
		t.Errorf("no round: %d", got)
	}
}
