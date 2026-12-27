package engagement

import (
	"sort"
	"strings"
	"time"
)

// 用户画像: who a customer is, in the terms a follow-up needs: how they pay, what they are worth,
// where they stand, when they work and with what. Every label is either a recorded fact or carries
// its evidence; without enough of it the label says so instead of guessing.

const (
	PayerSubscriber = "subscriber" // a subscription covers them now
	PayerTopup      = "topup"      // no subscription now; they have paid before
	PayerTrial      = "trial"      // never paid: on the opening credit or on gifts

	SegmentGrowing   = "growing"    // paying, use rising
	SegmentSettled   = "settled"    // paying, steady or new
	SegmentRecall    = "recall"     // paying, cooling
	SegmentWinBack   = "win_back"   // paying, quiet or lapsed
	SegmentConvert   = "convert"    // never paid, in use (cooling still counts: they still come)
	SegmentTrialOver = "trial_over" // never paid, quiet or lapsed
	SegmentStart     = "start"      // never used AG

	RhythmWorkdays = "workdays"
	RhythmWeekends = "weekends"
	RhythmAny      = "any"
	RhythmUnknown  = "unknown"

	rhythmLeastDays = 21
	rhythmGap       = 0.1
	rhythmCertainty = 0.9
)

// Share is a named part of a customer's recent use.
type Share struct {
	Name  string  `json:"name"`
	Share float64 `json:"share"`
}

// Profile is one customer's.
type Profile struct {
	Payer string `json:"payer"`
	// SubscriptionUntil is when the subscription in force ends.
	SubscriptionUntil *time.Time `json:"subscription_until"`
	Segment           string     `json:"segment"`
	// ValueClass is the ABC class by expected 30-day spend: A the customers who make up the first
	// 80%, B the next 15%, C the rest. ValueShare is the customer's own share.
	ValueClass string  `json:"value_class"`
	ValueShare float64 `json:"value_share"`
	Paid30     float64 `json:"paid_30d"`
	Rhythm     string  `json:"rhythm"`
	// Client is the tool most of their recent spend came through, Model the model it went to.
	Client *Share `json:"client"`
	Model  *Share `json:"model"`
}

func payerOf(c *customerData, now time.Time, topups []topupDay) (string, *time.Time) {
	var until *time.Time
	paid := len(topups) > 0
	for _, s := range c.subs {
		if !s.Starts.After(now) {
			paid = true
			if s.Expires.After(now) && (until == nil || s.Expires.After(*until)) {
				end := s.Expires
				until = &end
			}
		}
	}
	switch {
	case until != nil:
		return PayerSubscriber, until
	case paid:
		return PayerTopup, nil
	default:
		return PayerTrial, nil
	}
}

func segmentOf(payer, condition string) string {
	inUse := condition == ConditionRising || condition == ConditionSteady || condition == ConditionNew
	switch {
	case condition == ConditionNotStarted:
		return SegmentStart
	case payer == PayerTrial && (inUse || condition == ConditionCooling):
		return SegmentConvert
	case payer == PayerTrial:
		return SegmentTrialOver
	case condition == ConditionRising:
		return SegmentGrowing
	case inUse:
		return SegmentSettled
	case condition == ConditionCooling:
		return SegmentRecall
	default:
		return SegmentWinBack
	}
}

// rhythm says whether the customer works on weekdays, at weekends, or on any day: a tenth more
// active days on one side has to be 90% certain under both sides' Beta posteriors.
func (t *timeline) rhythm(today int64) string {
	if !t.started {
		return RhythmUnknown
	}
	var active, days [2]float64
	for day := max(t.first, today-trainingDays); day < today; day++ {
		side := 0
		if weekday := (day + 3) % 7; weekday >= 5 { // day 0 was a Thursday; 0 is Monday
			side = 1
		}
		days[side]++
		active[side] += boolFloat(t.c.isActive(day))
	}
	if days[0]+days[1] < rhythmLeastDays || active[0]+active[1] < 5 {
		return RhythmUnknown
	}
	r := newRand(seedFor(t.c.ID, today, 'r'), 0x8ebc6af09c88c6e3)
	beta := func(side int) float64 {
		a, b := gammaDraw(r, 1+active[side]), gammaDraw(r, 1+days[side]-active[side])
		return a / (a + b)
	}
	work, rest := 0, 0
	for i := 0; i < changeDraws; i++ {
		switch gap := beta(0) - beta(1); {
		case gap > rhythmGap:
			work++
		case gap < -rhythmGap:
			rest++
		}
	}
	switch {
	case float64(work) >= rhythmCertainty*changeDraws:
		return RhythmWorkdays
	case float64(rest) >= rhythmCertainty*changeDraws:
		return RhythmWeekends
	default:
		return RhythmAny
	}
}

// classifyValue gives every customer their ABC class and share of the expected spend.
func classifyValue(views []CustomerView) {
	order := make([]int, len(views))
	total := 0.0
	for i := range views {
		order[i] = i
		total += views[i].Forecast.Spend30.Mean
	}
	sort.SliceStable(order, func(a, b int) bool {
		return views[order[a]].Forecast.Spend30.Mean > views[order[b]].Forecast.Spend30.Mean
	})
	run := 0.0
	for _, i := range order {
		p := &views[i].Profile
		p.ValueClass = "C"
		if total <= 0 {
			continue
		}
		p.ValueShare = views[i].Forecast.Spend30.Mean / total
		// A customer belongs to the class their first yuan falls in, so the largest is always an A.
		switch {
		case run < 0.80:
			p.ValueClass = "A"
		case run < 0.95:
			p.ValueClass = "B"
		}
		run += p.ValueShare
	}
}

// clientName is the tool behind a User-Agent's product name.
func clientName(product string) string {
	name := strings.TrimSpace(product)
	lower := strings.ToLower(name)
	switch {
	case name == "":
		return ""
	case strings.Contains(lower, "claude-cli"), strings.Contains(lower, "claude-code"):
		return "Claude Code"
	case strings.Contains(lower, "codex"):
		return "Codex"
	case strings.Contains(lower, "openclaw"):
		return "OpenClaw"
	case lower == "openai", strings.HasPrefix(lower, "asyncopenai"):
		return "OpenAI SDK"
	case lower == "anthropic", strings.HasPrefix(lower, "asyncanthropic"):
		return "Anthropic SDK"
	default:
		return name
	}
}
