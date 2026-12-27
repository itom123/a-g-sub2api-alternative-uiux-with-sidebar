package engagement

import "math"

// Activity: will the customer use AG on a day? A daily regression (logit.go) on three things known
// when the day begins:
//
//   - rate: how often they used AG lately, each day counting half of the one three days after it,
//     pulled towards the population while there is little to go on;
//   - idle: days since they last used it, as a square root: the data so far say the same for any
//     curve, and this one keeps lowering the chance as a silence grows to months;
//   - paid: whether they ever paid (a top-up or a subscription) or are still on the opening credit.
//
// Simulated forward, a used day raises the next day's chance and a quiet one lowers it, so the same
// model gives the chance of a use within a week or a month. It replaces the beta-geometric model
// (BG/BB), which gives each customer one rate for life and so noticed a change late: backtested on
// AG's own customers in December 2026 this one has the lower log loss at 7 days, with a 90% interval
// that excludes no difference (docs/fork/ENGAGEMENT-PROPENSITY.md).

const (
	activityHalfLifeDays = 3.0
	// The population's weight in the rate: about one day of evidence, 60% of it active.
	activityPriorActive = 0.6
	activityPriorQuiet  = 0.4
	// trainingDays is how far back the regressions learn: what customers did longer ago says less
	// about now, and usage_logs (which say what the balance paid) reach no further.
	trainingDays = 90
)

// ActivityFeatures name the activity model's inputs, in order.
var ActivityFeatures = []string{"rate", "idle", "paid"}

// StartFeatures name the start model's input. Someone who has never used AG has no habit to read, so
// their first day of use has a regression of its own, on the days since the account opened: most who
// ever start do so at once, and an account that has waited for weeks is unlikely to.
var StartFeatures = []string{"age"}

func startFeatures(age float64) []float64 { return []float64{math.Log1p(age)} }

var activityDecay = math.Pow(0.5, 1/activityHalfLifeDays)

// activityState is what is known about a customer's use when a day begins.
type activityState struct {
	active, quiet float64 // recency-weighted active and quiet days since their first
	idle          float64 // whole days since the last active one (0: it was yesterday)
	paid          bool
}

// step closes a day.
func (s *activityState) step(active bool) {
	s.active *= activityDecay
	s.quiet *= activityDecay
	if active {
		s.active++
		s.idle = 0
		return
	}
	s.quiet++
	s.idle++
}

func (s activityState) features() []float64 {
	x := make([]float64, 3)
	s.put(x)
	return x
}

func (s activityState) put(x []float64) {
	x[0] = math.Log((activityPriorActive + s.active) / (activityPriorQuiet + s.quiet))
	x[1] = math.Sqrt(s.idle)
	x[2] = boolFloat(s.paid)
}
