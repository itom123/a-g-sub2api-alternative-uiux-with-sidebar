package engagement

import "math"

// Top-ups: does the customer pay for more balance on a day? People pay when they come to use AG: every
// one of the top-up days recorded by December 2026 was a day of use, and none of the many idle days
// was. So the question is asked of days of use only, and the chance of a top-up within a week is the
// chance they come (activity.go) and then pay. A daily regression (logit.go) on
//
//   - frequency: their own top-up days per day of use, pulled towards a rare payer's;
//   - burn: what the balance paid per day lately (half-life seven days);
//   - balance: what is left when the day begins.
//
// Only money a customer paid is a top-up: the code of a completed order. An administrator's credit
// (a gift, a trial, a correction, compensation) adds to the balance and so lowers the need for a
// top-up, but it is not one. Days before the first customer could pay online are not counted
// either: nobody could have topped up on them.
//
// Three inputs are what the events carry, at about ten events each.

const (
	burnHalfLifeDays = 7.0
	// burnFloor keeps the log of no spend finite (balance units a day).
	burnFloor = 0.05
	// minBurn is the least daily balance spend a runway is worth stating for.
	minBurn       = 0.01
	maxRunwayDays = 365.0
	// A customer starts from half a top-up in six days of use.
	frequencyPriorEvents = 0.5
	frequencyPriorDays   = 6.0
)

// TopupFeatures name the top-up model's inputs, in order.
var TopupFeatures = []string{"frequency", "burn", "balance"}

var burnDecay = math.Pow(0.5, 1/burnHalfLifeDays)

// wallet is what is known about a customer's balance when a day begins.
type wallet struct {
	topups   float64 // days with a top-up so far
	exposure float64 // days of use on which they could have paid
	balance  float64
	burnNum  float64
	burnDen  float64
}

// spend closes a day on which the balance paid v.
func (w *wallet) spend(v float64) {
	w.burnNum = w.burnNum*burnDecay + v
	w.burnDen = w.burnDen*burnDecay + 1
}

// burn is the recent daily balance spend.
func (w wallet) burn() float64 {
	if w.burnDen == 0 {
		return 0
	}
	return w.burnNum / w.burnDen
}

func (w wallet) frequency() float64 {
	return (w.topups + frequencyPriorEvents) / (w.exposure + frequencyPriorDays)
}

// runwayDays is how long the balance lasts at the recent spend, capped at a year.
func (w wallet) runwayDays() float64 {
	return math.Min(maxRunwayDays, math.Max(0, w.balance)/math.Max(w.burn(), minBurn))
}

func (w wallet) features() []float64 {
	x := make([]float64, 3)
	w.put(x)
	return x
}

func (w wallet) put(x []float64) {
	x[0] = math.Log(w.frequency())
	x[1] = math.Log(w.burn() + burnFloor)
	x[2] = math.Log1p(math.Max(0, w.balance))
}

// raw are the inputs in their own units: days of use between top-ups, balance units a day, balance units.
func (w wallet) raw() []float64 { return []float64{1 / w.frequency(), w.burn(), w.balance} }
