package modelcheck

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
	"github.com/Wei-Shaw/sub2api/third_party/dubias/lmfpd"
)

const (
	modelsAtOnce   = 2                // models under test side by side
	requestsAtOnce = 2                // requests of one model side by side
	questionTime   = 5 * time.Minute  // for a whole answer
	numbersTime    = 3 * time.Minute  // for a reply with numbers
	numbersGrace   = 10 * time.Second // after the last number that was asked for
	questionLimit  = 32_000           // output tokens, with thinking
	numbersLimit   = 16_000
	failuresToStop = 3 // requests in a row without a complete answer
	attempts       = 2 // for a request that brought nothing and cost nothing
	roomWait       = 5 * time.Minute
	roomPatience   = 12 * time.Hour // after that a model without room stays untested this week
	accountWait    = time.Minute    // the same two for the run of one account: the next account is waiting
	accountTime    = 2 * time.Hour  // longer than the release window
)

// The questions are asked in this order, so that the long ones about space do not follow each other.
const stride = 5

// runner works on one run.
type runner struct {
	run     *Run
	store   Store
	lib     *library.Library
	purse   *purse
	client  *http.Client
	baseURL string
	key     string
	room    func(ctx context.Context, model string) (bool, error)
	now     func() time.Time
	sleep   func(ctx context.Context, d time.Duration)
	log     *slog.Logger
	lanes   lanes

	// refused is set when the provider turned the account of this run away. The gateway counts such answers and takes an
	// account from the customers after some of them, so the run ends with the first one.
	refused atomic.Bool

	mu    sync.Mutex
	notes []string
}

// lanes says how much a run asks side by side and how long it waits for room.
type lanes struct {
	models, requests int
	wait, patience   time.Duration
}

var (
	weekLanes = lanes{modelsAtOnce, requestsAtOnce, roomWait, roomPatience}
	// One request at a time: the account's customers keep their places, and a small account is not full of our own request.
	accountLanes = lanes{1, 1, accountWait, accountTime}
)

var errNoRoom = errors.New("modelcheck: no room")

// all tests every model that is not done. It returns early only when ctx ends.
func (r *runner) all(ctx context.Context) error {
	var mu sync.Mutex
	var waiting []*Result
	for i := range r.run.Results {
		if !r.run.Results[i].Done {
			waiting = append(waiting, &r.run.Results[i])
		}
	}
	start := r.run.CreatedAt
	if r.run.StartedAt != nil {
		start = *r.run.StartedAt
	}
	// next hands out the first model whose accounts have room.
	next := func() (res *Result, more bool) {
		mu.Lock()
		defer mu.Unlock()
		for i, res := range waiting {
			if r.free(ctx, res.Model) {
				waiting = slices.Delete(waiting, i, i+1)
				return res, true
			}
		}
		return nil, len(waiting) > 0
	}
	// rest ends the models that were not asked, or not to the end. What their replies say still counts.
	rest := func(stop Stop) error {
		mu.Lock()
		left := waiting
		waiting = nil
		mu.Unlock()
		for _, res := range left {
			if err := r.model(ctx, res, stop); err != nil {
				return err
			}
		}
		return nil
	}
	line := func() error {
		start := start
		for ctx.Err() == nil {
			if r.refused.Load() {
				return rest(StopFailures)
			}
			res, more := next()
			if !more {
				return nil
			}
			if res == nil {
				now := r.now()
				if !inRelease(now) && now.Sub(start) > r.lanes.patience {
					return rest(StopNoRoom)
				}
				r.sleep(ctx, r.lanes.wait)
				if inRelease(now) { // a release is no lack of room
					start = start.Add(r.now().Sub(now))
				}
				continue
			}
			err := r.model(ctx, res, "")
			if errors.Is(err, errNoRoom) {
				mu.Lock()
				waiting = append(waiting, res)
				mu.Unlock()
				continue
			}
			if err != nil {
				return err
			}
		}
		return nil
	}
	fail := make(chan error, r.lanes.models)
	var group sync.WaitGroup
	for range r.lanes.models {
		group.Go(func() {
			if err := guard(r.log, line); err != nil {
				fail <- err
			}
		})
	}
	group.Wait()
	select {
	case err := <-fail:
		return err
	default:
		return ctx.Err()
	}
}

// free says whether a request for this model may start now: outside the release window and with room for customers.
func (r *runner) free(ctx context.Context, model string) bool {
	if inRelease(r.now()) {
		return false
	}
	room, err := r.room(ctx, model)
	if err != nil && ctx.Err() == nil {
		r.log.Warn("model_check_room_failed", "model", model, "error", err)
	}
	return err == nil && room
}

func (r *runner) note(format string, a ...any) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.notes = append(r.notes, fmt.Sprintf(format, a...))
}

// close ends the test of a model.
func (r *runner) close(ctx context.Context, res *Result, stop Stop) error {
	at := r.now()
	res.Done, res.Stop, res.FinishedAt = true, stop, &at
	return r.store.SaveResult(ctx, *res)
}

// test is the work on one model. Its fields are changed only under mu.
type test struct {
	*runner
	res    *Result
	choice Choice

	mu      sync.Mutex
	replies []Reply
	failed  int // requests in a row without a complete answer
	stop    Stop
	noRoom  bool
	err     error
}

// model runs the numbers and the questions of one model. What an earlier start has paid for is read, not asked again.
// With a reason to stop it asks nothing and only judges what is there.
func (r *runner) model(ctx context.Context, res *Result, stop Stop) error {
	replies, err := r.store.Replies(ctx, r.run.ID, res.Model)
	if err != nil {
		return err
	}
	t := &test{runner: r, res: res, choice: r.run.Models[res.Place], replies: replies, stop: stop}
	if err := t.numbers(ctx); err != nil {
		return err
	}
	if err := t.questions(ctx); err != nil {
		return err
	}
	return r.close(ctx, res, t.stop)
}

// job is one request that is still missing.
type job struct {
	part  Part
	round int
	slot  int
	lmfpd.Challenge
}

// numbers asks for rounds of three replies until the result is clear, at most three rounds.
func (t *test) numbers(ctx context.Context) error {
	entries := fingerprint.Entries(t.choice.Model, t.choice.Entry)
	var rounds []scored
	if t.lib.Has(entries[0]) {
		for round := 1; ; round++ {
			for try := 1; try <= attempts && !t.over(); try++ {
				jobs, err := t.missing(round)
				if err != nil {
					return err
				}
				if err := t.do(ctx, jobs); err != nil {
					return err
				}
			}
			mine := t.of(PartNumbers, round)
			if len(mine) == 0 {
				break
			}
			s, err := score(t.lib, mine, round)
			if err != nil {
				return err
			}
			if s.Warning != "" {
				t.note("%s, round %d: %s", t.res.Model, round, s.Warning)
			}
			rounds = append(rounds, s)
			plain := make([]fingerprint.Round, len(rounds))
			for i := range rounds {
				plain[i] = rounds[i].Round
			}
			if t.over() || fingerprint.Enough(t.choice.Model, entries, plain) {
				break
			}
		}
	}
	judge(t.res, t.choice, t.lib, rounds, t.replies)
	return t.save(ctx)
}

// missing lists the slots of a round without a reply that counts. A slot gets a new prompt when it is asked again.
func (t *test) missing(round int) (jobs []job, err error) {
	have := map[int]Reply{}
	for _, r := range t.of(PartNumbers, round) {
		have[r.Slot] = r
	}
	fresh, err := lmfpd.GenerateChallenges(slots)
	if err != nil {
		return nil, err
	}
	for slot := range slots {
		if r, ok := have[slot]; ok && (readNumbers(r).Enough || r.Attempts >= attempts) {
			continue
		}
		jobs = append(jobs, job{part: PartNumbers, round: round, slot: slot, Challenge: fresh[slot]})
	}
	return jobs, nil
}

// questions asks each question once, and once more where no answer came and none was paid for.
func (t *test) questions(ctx context.Context) error {
	n := len(t.run.Questions)
	for try := 1; try <= attempts && !t.over(); try++ {
		have := map[int]Reply{}
		for _, r := range t.of(PartQuestion, 0) {
			have[r.Slot] = r
		}
		var jobs []job
		for i := range n {
			slot := i * stride % n
			if r, ok := have[slot]; !ok && try == 1 || ok && unpaid(r.Status) && r.Attempts < attempts && try > 1 {
				jobs = append(jobs, job{part: PartQuestion, slot: slot})
			}
		}
		if err := t.do(ctx, jobs); err != nil {
			return err
		}
	}
	return t.save(ctx)
}

// unpaid are the ends that bring no answer and cost nothing.
func unpaid(s ask.Status) bool {
	return s == ask.Connection || s == ask.Busy || s == ask.Rejected || s == ask.Failed
}

func (t *test) over() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.stop != ""
}

func (t *test) of(part Part, round int) (list []Reply) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, r := range t.replies {
		if r.Part == part && r.Round == round {
			list = append(list, r)
		}
	}
	return list
}

// do sends the jobs, a few at a time. It ends early when the model must stop, when the accounts have no room, or with ctx.
func (t *test) do(ctx context.Context, jobs []job) error {
	line := make(chan job)
	var group sync.WaitGroup
	for range t.lanes.requests {
		group.Go(func() {
			for j := range line {
				if err := guard(t.log, func() error { t.one(ctx, j); return nil }); err != nil {
					t.mu.Lock()
					t.err = err
					t.mu.Unlock()
				}
			}
		})
	}
	for _, j := range jobs {
		t.mu.Lock()
		halt := t.stop != "" || t.noRoom || t.err != nil
		t.mu.Unlock()
		if halt || ctx.Err() != nil {
			break
		}
		line <- j
	}
	close(line)
	group.Wait()
	switch {
	case ctx.Err() != nil:
		return ctx.Err()
	case t.err != nil:
		return t.err
	case t.noRoom:
		return errNoRoom
	}
	return nil
}

func (t *test) one(ctx context.Context, j job) {
	halt := func(set func()) {
		t.mu.Lock()
		defer t.mu.Unlock()
		set()
	}
	if t.over() || ctx.Err() != nil {
		return
	}
	if !t.free(ctx, t.res.Model) {
		halt(func() { t.noRoom = true })
		return
	}
	req := ask.Request{BaseURL: t.baseURL, Key: t.key, Model: t.res.Model, API: apiFor(t.res.Model)}
	reply := Reply{RunID: t.run.ID, Model: t.res.Model, Part: j.part, Round: j.round, Slot: j.slot}
	want := questionLimit
	if j.part == PartNumbers {
		want = numbersLimit
		req.Effort, req.Prompt, req.Timeout, req.Grace = numbersOnly, j.Prompt, numbersTime, numbersGrace
		// Some models do not stop by themselves.
		req.Stop = func(text string) bool { return len(lmfpd.ParseNumbers(text)) > j.ExpectedCount }
		challenge, err := json.Marshal(j.Challenge)
		if err != nil {
			halt(func() { t.err = err })
			return
		}
		reply.Challenge = challenge
	} else {
		req.Effort, req.Prompt, req.Timeout = t.res.Effort, t.run.Questions[j.slot].Prompt, questionTime
	}
	reply.Effort = req.Effort
	limit, stop := t.purse.take(ctx, t.res.Model, want)
	if stop != "" {
		halt(func() {
			if t.stop == "" && stop != StopCancelled {
				t.stop = stop
			}
		})
		return
	}
	req.MaxTokens = limit
	got := ask.Do(ctx, t.client, req)
	reply.Status, reply.Text, reply.AnsweredBy, reply.Detail = got.Status, got.Text, got.Model, got.Detail
	reply.RequestID, reply.Usage, reply.Took, reply.At = got.RequestID, got.Usage, got.Took, t.now()
	t.purse.put(t.res.Model, limit, cost(reply))
	if got.Status == ask.Cancelled {
		return
	}
	if j.part == PartQuestion && got.Status == ask.OK {
		mark := quiz.Check(t.run.Questions[j.slot], got.Text)
		reply.Mark = &mark
	}
	// The answer is paid for: it is written down even when the server is about to stop.
	saveCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	err := t.store.SaveReply(saveCtx, reply)
	if t.run.Account() != 0 && unpaid(got.Status) {
		// A customer would get another account now. This one gets a moment, outside the lock.
		defer t.sleep(ctx, t.lanes.wait)
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	t.keep(reply)
	if err != nil {
		t.err = err
	}
	if got.Status == ask.OK {
		t.failed = 0
	} else if t.failed++; t.failed >= failuresToStop && t.stop == "" {
		t.stop = StopFailures
	}
	if t.run.Account() != 0 && got.Status == ask.Rejected {
		// The provider does not give this account the model. To ask again would only add to the gateway's count.
		t.stop = StopFailures
		if got.Code == http.StatusUnauthorized || got.Code == http.StatusPaymentRequired || got.Code == http.StatusForbidden {
			t.refused.Store(true)
		}
	}
	if j.part == PartQuestion {
		t.count()
		if err := t.store.SaveResult(saveCtx, *t.res); err != nil && t.err == nil {
			t.err = err
		}
	}
}

// keep puts a reply in the list as the table does: a new one for the same place replaces the text and adds the tokens.
func (t *test) keep(r Reply) {
	r.Attempts = 1
	for i, old := range t.replies {
		if old.Part == r.Part && old.Round == r.Round && old.Slot == r.Slot {
			r.Attempts = old.Attempts + 1
			r.Usage.Input += old.Usage.Input
			r.Usage.Output += old.Usage.Output
			if old.Usage.Thinking != nil {
				sum := *old.Usage.Thinking
				if r.Usage.Thinking != nil {
					sum += *r.Usage.Thinking
				}
				r.Usage.Thinking = &sum
			}
			t.replies[i] = r
			return
		}
	}
	t.replies = append(t.replies, r)
}

// count puts marks and tokens of all replies into the result.
func (t *test) count() {
	marks := []rune(strings.Repeat(string(MarkNone), len(t.run.Questions)))
	t.res.Input, t.res.Output, t.res.Thinking = 0, 0, nil
	for _, r := range t.replies {
		t.res.Input += r.Usage.Input
		t.res.Output += r.Usage.Output
		if r.Usage.Thinking != nil {
			sum := *r.Usage.Thinking
			if t.res.Thinking != nil {
				sum += *t.res.Thinking
			}
			t.res.Thinking = &sum
		}
		if r.Part == PartQuestion && r.Mark != nil && r.Slot < len(marks) {
			marks[r.Slot] = MarkWrong
			if r.Mark.Correct {
				marks[r.Slot] = MarkRight
			}
		}
	}
	t.res.Marks = string(marks)
}

func (t *test) save(ctx context.Context) error {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.count()
	return t.store.SaveResult(ctx, *t.res)
}
