package engagement

import (
	"hash/fnv"
	"sort"
	"time"
)

// customerData is everything the model reads about one customer.
type customerData struct {
	Customer
	days   map[int64]DayUse // merged ledger
	points map[int64]float64
	moves  []BalanceMove
	subs   []Subscription
	recent *RecentUse
	// active are the days with any request, oldest first.
	active []int64
	today  int64
}

func newCustomerData(c Customer, ledger []DayUse, moves []BalanceMove, subs []Subscription, recent *RecentUse, today int64) *customerData {
	d := &customerData{Customer: c, days: mergeDays(ledger, today), moves: moves, subs: subs, recent: recent, today: today}
	d.points = make(map[int64]float64, len(d.days))
	for day, u := range d.days {
		if p := PointsOf(u); p > 0 {
			d.points[day] = p
		}
		if clean(u.Requests) > 0 {
			d.active = append(d.active, day)
		}
	}
	sort.Slice(d.active, func(i, j int) bool { return d.active[i] < d.active[j] })
	return d
}

// modelled says whether the customer has anything to model: use, a balance move or a balance.
func (c *customerData) modelled() bool {
	return len(c.active) > 0 || len(c.moves) > 0 || c.Balance > 0
}

func (c *customerData) isActive(day int64) bool {
	u, ok := c.days[day]
	return ok && clean(u.Requests) > 0
}

func (c *customerData) opened() int64 { return DayNumber(c.CreatedAt) }

// covered says whether a subscription covered the day (0 no, 1 yes: an index into pools.under). One
// that ends during the day no longer counts, nor does one that has not begun.
func (c *customerData) covered(day int64) int {
	for _, s := range c.subs {
		if DayNumber(s.Starts) <= c.today && DayNumber(s.Since) <= day && day < DayNumber(s.Expires) {
			return 1
		}
	}
	return 0
}

// shareAhead is the part of the coming spend the balance will pay, for a forecast made on `day` from
// the spend before `until`: what it paid on the customer's own days under the same cover, recent ones
// counting more, pulled towards everyone's under that cover by one typical day of spend. A
// subscription leaves the balance alone, so what its days say ends with it.
func (c *customerData) shareAhead(day, until int64, pools pools) float64 {
	cover := c.covered(day)
	bal, total := 0.0, 0.0
	if c.recent != nil {
		for d, v := range c.recent.TotalUSD {
			if d < until && c.covered(d) == cover {
				w := recencyWeight(until-1-d, spendHalfLifeDays)
				total += w * v
				bal += w * c.recent.BalanceUSD[d]
			}
		}
	}
	return clamp((bal+pools.pseudo*pools.under[cover])/(total+pools.pseudo), 0, 1)
}

// share is the part of all the spend before `day` the balance paid, pulled the same way: it splits the
// ledger's days older than usage_logs.
func (c *customerData) share(day int64, population, pseudo float64) float64 {
	bal, total := 0.0, 0.0
	if c.recent != nil {
		for d, v := range c.recent.TotalUSD {
			if d < day {
				total += v
				bal += c.recent.BalanceUSD[d]
			}
		}
	}
	return clamp((bal+pseudo*population)/(total+pseudo), 0, 1)
}

// balanceSpend is what the balance paid on a day: usage_logs while they hold the day, else the
// ledger's spend at the customer's share.
func (c *customerData) balanceSpend(day int64, share float64) float64 {
	if c.recent != nil && c.today-day < trainingDays {
		return c.recent.BalanceUSD[day]
	}
	return clean(c.days[day].USD) * share
}

// topupDay is a day the customer paid for balance; At is the time of its last payment.
type topupDay struct {
	day    int64
	amount float64
	at     time.Time
}

// topups are the customer's top-up days, oldest first: paid orders only, without what was refunded.
func (c *customerData) topups() []topupDay {
	byDay := map[int64]*topupDay{}
	for _, m := range c.moves {
		paid := m.Amount - m.Refunded
		if m.Source != SourcePayment || paid <= 0 {
			continue
		}
		day := DayNumber(m.At)
		t := byDay[day]
		if t == nil {
			t = &topupDay{day: day}
			byDay[day] = t
		}
		t.amount += paid
		if m.At.After(t.at) {
			t.at = m.At
		}
	}
	out := make([]topupDay, 0, len(byDay))
	for _, t := range byDay {
		out = append(out, *t)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].day < out[j].day })
	return out
}

// paidBefore says whether the customer had paid by the start of `day`: a top-up or a subscription.
func (c *customerData) paidBefore(day int64, topups []topupDay) bool {
	if len(topups) > 0 && topups[0].day < day {
		return true
	}
	for _, s := range c.subs {
		if DayNumber(s.Since) < day {
			return true
		}
	}
	return false
}

// seedFor is the customer's own seed for a day and a purpose.
func seedFor(userID, day int64, purpose byte) uint64 {
	h := fnv.New64a()
	var b [17]byte
	for i := 0; i < 8; i++ {
		b[i] = byte(userID >> (8 * i))
		b[8+i] = byte(day >> (8 * i))
	}
	b[16] = purpose
	_, _ = h.Write(b[:])
	return h.Sum64()
}

// timeline is one customer day by day: what was known when each day began and what the day brought.
// Everything the regressions learn from, the backtest forecasts from and today's forecast starts
// from is read off it, so all three see the same thing.
type timeline struct {
	c       *customerData
	topups  []topupDay
	share   float64
	first   int64 // first day of use (or the account's opening, if none)
	started bool
	// from is the day the wallet is followed from; at[d-from] is the state when day d began, for
	// every day up to today inclusive.
	from     int64
	activity []activityState
	wallets  []wallet
}

// timelineOf follows a customer up to today. live is the first day customers could pay online.
func timelineOf(c *customerData, live int64, share float64) *timeline {
	t := &timeline{c: c, topups: c.topups(), share: share, first: c.opened(), from: c.opened()}
	if len(c.active) > 0 {
		t.first, t.started = c.active[0], true
		t.from = min(t.from, t.first)
	}
	n := int(c.today-t.from) + 1
	if n < 1 {
		n, t.from = 1, c.today
	}
	t.activity, t.wallets = make([]activityState, n), make([]wallet, n)
	paid := map[int64]bool{}
	for _, p := range t.topups {
		paid[p.day] = true
	}
	moved := map[int64]float64{}
	for _, m := range c.moves {
		moved[DayNumber(m.At)] += m.Amount
	}
	// The balance when each day began, rebuilt backwards from the one now with every recorded move
	// and what the balance paid for use.
	closing := c.Balance
	opening := make([]float64, n)
	for i := n - 1; i >= 0; i-- {
		day := t.from + int64(i)
		opening[i] = closing - moved[day] + c.balanceSpend(day, share)
		closing = opening[i]
	}
	var a activityState
	var w wallet
	for i := 0; i < n; i++ {
		day := t.from + int64(i)
		a.paid = c.paidBefore(day, t.topups)
		w.balance = opening[i]
		t.activity[i], t.wallets[i] = a, w
		if t.started && day > t.first {
			a.step(c.isActive(day))
		}
		w.spend(c.balanceSpend(day, share))
		if day >= live && c.isActive(day) {
			w.exposure++
		}
		if paid[day] {
			w.topups++
		}
	}
	return t
}

func (t *timeline) index(day int64) (int, bool) {
	i := int(day - t.from)
	return i, i >= 0 && i < len(t.wallets)
}

func (t *timeline) toppedUp(day int64) bool {
	i := sort.Search(len(t.topups), func(i int) bool { return t.topups[i].day >= day })
	return i < len(t.topups) && t.topups[i].day == day
}

// startRows are the closed days in the training window before `until` on which the customer had not yet
// used AG, up to and including the one they first did.
func (t *timeline) startRows(until int64) []logitRow {
	opened := t.c.opened()
	last := until - 1
	if t.started {
		last = min(last, t.first)
	}
	var rows []logitRow
	for day := max(opened, until-trainingDays); day <= last; day++ {
		rows = append(rows, logitRow{user: t.c.ID, day: day, x: startFeatures(float64(day - opened)), event: t.started && day == t.first})
	}
	return rows
}

// activityRows are the closed days after the first use in the training window before `until`.
func (t *timeline) activityRows(until int64) []logitRow {
	if !t.started {
		return nil
	}
	var rows []logitRow
	for day := max(t.first+1, until-trainingDays); day < until; day++ {
		i, ok := t.index(day)
		if !ok {
			continue
		}
		rows = append(rows, logitRow{user: t.c.ID, day: day, x: t.activity[i].features(), event: t.c.isActive(day)})
	}
	return rows
}

// topupRows are the closed days of use on which the customer could have paid, before `until`.
func (t *timeline) topupRows(live, until int64) []logitRow {
	var rows []logitRow
	for day := max(t.from, live, until-trainingDays); day < until; day++ {
		i, ok := t.index(day)
		if !ok || !t.c.isActive(day) {
			continue
		}
		rows = append(rows, logitRow{user: t.c.ID, day: day, x: t.wallets[i].features(), event: t.toppedUp(day)})
	}
	return rows
}

// spendDays are the active days before `until`, within the training window.
func (t *timeline) spendDays(until int64) (days []int64, usd []float64) {
	for _, day := range t.c.active {
		if day < until && until-day <= trainingDays {
			days = append(days, day)
			usd = append(usd, clean(t.c.days[day].USD))
		}
	}
	return days, usd
}

// topupAmounts are the top-up days' amounts before `until`.
func (t *timeline) topupAmounts(until int64) []float64 {
	var out []float64
	for _, p := range t.topups {
		if p.day < until {
			out = append(out, p.amount)
		}
	}
	return out
}

func (t *timeline) spentIn(from, to int64) float64 {
	sum := 0.0
	for day := from; day < to; day++ {
		sum += clean(t.c.days[day].USD)
	}
	return sum
}

func (t *timeline) paidIn(from, to int64) float64 {
	sum := 0.0
	for _, p := range t.topups {
		if p.day >= from && p.day < to {
			sum += p.amount
		}
	}
	return sum
}

// input is the state a forecast made when `day` began starts from; only what was known by then
// goes in.
func (t *timeline) input(day int64, pools pools) forecastInput {
	i, _ := t.index(day)
	i = max(0, min(i, len(t.wallets)-1))
	in := forecastInput{activity: t.activity[i], wallet: t.wallets[i], balanceShare: t.c.shareAhead(day, day, pools), seed: seedFor(t.c.ID, day, 'f')}
	if !t.started || t.first >= day {
		in.waiting, in.age = true, float64(max(0, day-t.c.opened()))
	}
	days, usd := t.spendDays(day)
	for k, d := range days {
		in.spend.add(usd[k], recencyWeight(day-1-d, spendHalfLifeDays))
	}
	in.spend.addPool(pools.spend, spendPriorDays)
	for _, v := range t.topupAmounts(day) {
		in.topup.add(v, 1)
	}
	in.topup.addPool(pools.topup, topupPriorCount)
	return in
}

// inputNow is the state now: today's use is already known, and so is the balance to the cent.
func (t *timeline) inputNow(pools pools) forecastInput {
	today := t.c.today
	in := t.input(today, pools)
	if t.c.isActive(today) && today > t.first {
		in.activity.step(true)
	}
	in.activity.paid = t.c.paidBefore(today+1, t.topups)
	in.waiting = !t.started
	in.balanceShare = t.c.shareAhead(today, today+1, pools)
	in.wallet.balance = t.c.Balance
	if t.c.isActive(today) {
		in.wallet.exposure++
	}
	if t.toppedUp(today) {
		in.wallet.topups++
	}
	return in
}
