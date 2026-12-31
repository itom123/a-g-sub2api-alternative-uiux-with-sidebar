package modelcheck

import (
	"context"
	"sync"
)

// lostAnswer is what a request counts for when it ended without a token count. The provider worked for it all the same.
const lostAnswer = 12_000

// purse holds the output tokens of a run. Each request takes its limit out before it starts and gives back what it did not
// use, so that requests side by side cannot spend the same tokens.
type purse struct {
	mu     sync.Mutex
	run    int            // left for the run
	models map[string]int // left for each model
	taken  map[string]int // held by requests on their way
	freed  chan struct{}  // closed and renewed when tokens come back
}

func newPurse(run *Run, spent []Reply) *purse {
	p := &purse{run: run.RunBudget, models: map[string]int{}, taken: map[string]int{}, freed: make(chan struct{})}
	for _, m := range run.Models {
		p.models[m.Model] = run.ModelBudget
	}
	for _, r := range spent {
		p.run -= cost(r)
		p.models[r.Model] -= cost(r)
	}
	return p
}

func cost(r Reply) int {
	if r.Usage.Output == 0 && r.Took > 0 && !unpaid(r.Status) {
		return lostAnswer
	}
	return r.Usage.Output
}

// take returns the output limit for the next request, at most want. When too little is left but other requests hold
// tokens, it waits for them. A Stop says which budget is used up.
func (p *purse) take(ctx context.Context, model string, want int) (int, Stop) {
	for {
		p.mu.Lock()
		left := min(p.run, p.models[model])
		if left >= minAnswer {
			left = min(left, want)
			p.run -= left
			p.models[model] -= left
			p.taken[model] += left
			p.mu.Unlock()
			return left, ""
		}
		held, freed, why := p.taken[model], p.freed, StopBudget
		if p.run < p.models[model] {
			why, held = StopRunBudget, 0
			for _, n := range p.taken {
				held += n
			}
		}
		p.mu.Unlock()
		if held == 0 {
			return 0, why
		}
		select {
		case <-ctx.Done():
			return 0, StopCancelled
		case <-freed:
		}
	}
}

// put ends a request that took tokens and really used some.
func (p *purse) put(model string, took, used int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.run += took - used
	p.models[model] += took - used
	p.taken[model] -= took
	close(p.freed)
	p.freed = make(chan struct{})
}
