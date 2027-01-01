package fingerprint

import "slices"

// Sure is the confidence from which a name counts. dubias recommends it and has measured it on its own test set.
const Sure = 0.75

// MaxRounds is the limit of rounds for a model in a week. Each round has three replies to new prompts.
const MaxRounds = 3

// Outcome is the result of the week.
type Outcome string

const (
	Match        Outcome = "match"          // 一致
	Similar      Outcome = "similar"        // 相近版本: another version of the same line
	Unconfirmed  Outcome = "unconfirmed"    // 未确认: another line, or never sure
	NotInLibrary Outcome = "not_in_library" // 不在指纹库: nothing to compare with, so nothing is asked
	Incomplete   Outcome = "incomplete"     // 未完成: no round had three valid replies
)

// Reading is what one round says.
type Reading string

const (
	Hit   Reading = "hit"   // an accepted entry, sure
	Near  Reading = "near"  // another version of the line, sure
	Other Reading = "other" // another line, sure
	Weak  Reading = "weak"  // any name, not sure
	None  Reading = "none"  // no confidence: too few valid replies, no model-like order, or an exact replay
)

// Round is one scored round. Confidence is nil when dubias gives none.
type Round struct {
	Top        string   `json:"top"`
	Confidence *float64 `json:"confidence"`
	Valid      int      `json:"valid"`
	// Replay says that a reply repeats another one or a library sample to the last number. The round then does not count.
	Replay bool `json:"replay"`
}

// Read puts one round into words.
func Read(model string, accepted []string, r Round) Reading {
	switch {
	case r.Valid < 3 || r.Replay || r.Confidence == nil || r.Top == "":
		return None
	case *r.Confidence < Sure:
		return Weak
	case slices.Contains(accepted, r.Top):
		return Hit
	case sameLine(model, accepted, r.Top):
		return Near
	}
	return Other
}

func sameLine(model string, accepted []string, top string) bool {
	line := Line(top)
	return line == Line(model) || slices.ContainsFunc(accepted, func(entry string) bool { return Line(entry) == line })
}

type count struct{ hit, near, other, weak int }

func tally(model string, accepted []string, rounds []Round) (c count) {
	for _, r := range rounds {
		switch Read(model, accepted, r) {
		case Hit:
			c.hit++
		case Near:
			c.near++
		case Other:
			c.other++
		case Weak:
			c.weak++
		}
	}
	return c
}

// Enough says whether the check may stop. It stops at the first sure match, unless a round before it was just as sure of
// another line: one good round must not wipe out a bad one.
func Enough(model string, accepted []string, rounds []Round) bool {
	c := tally(model, accepted, rounds)
	return len(rounds) >= MaxRounds || c.hit > c.other
}

// Decide gives the outcome of all rounds of the week.
func Decide(model string, accepted []string, inLibrary bool, rounds []Round) Outcome {
	if !inLibrary {
		return NotInLibrary
	}
	c := tally(model, accepted, rounds)
	switch {
	case c.hit > c.other:
		return Match
	case c.hit+c.near > c.other:
		return Similar
	case c.hit+c.near+c.other+c.weak == 0:
		return Incomplete
	}
	return Unconfirmed
}

// Shown returns the round that stands for the outcome: the surest one that agrees with it. It is -1 without a round.
func Shown(model string, accepted []string, outcome Outcome, rounds []Round) int {
	rank := map[Outcome][]Reading{
		Match: {Hit}, Similar: {Near, Hit}, Unconfirmed: {Other, Weak, Near, Hit}, Incomplete: {None}, NotInLibrary: {None},
	}[outcome]
	for _, want := range rank {
		best := -1
		for i, r := range rounds {
			if Read(model, accepted, r) != want {
				continue
			}
			if best < 0 || value(r) > value(rounds[best]) {
				best = i
			}
		}
		if best >= 0 {
			return best
		}
	}
	return -1
}

func value(r Round) float64 {
	if r.Confidence == nil {
		return 0
	}
	return *r.Confidence
}
