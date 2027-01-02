// Package modelcheck tests our main models once a week through our own gateway: a statistical fingerprint, and a small
// question set. It is a customer of the gateway and changes nothing in it. For administrators it also takes the fingerprint
// of every single account, because one account can answer with another model while the others are fine.
package modelcheck

import (
	"encoding/json"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
)

// Kind says why a run exists. Only a weekly run is ever shown to customers.
type Kind string

const (
	Weekly Kind = "weekly"
	Single Kind = "single" // one model that an administrator chose, or one account (Run.Account)
)

// State is where a run stands. At most one run is queued or running at a time; the database enforces it.
type State string

const (
	Queued   State = "queued"
	Running  State = "running"
	Finished State = "finished"
	Stopped  State = "stopped" // by an administrator
	Failed   State = "failed"  // it could not go on; what it has is kept
	Skipped  State = "skipped" // its time passed without a chance to run
)

// Ended says that nothing more will be asked in this run.
func (s State) Ended() bool { return s != Queued && s != Running }

// Stop is why the test of a model ended before its last question. Only administrators see it.
type Stop string

const (
	StopFailures  Stop = "failures"   // several requests in a row brought no answer
	StopBudget    Stop = "budget"     // the token budget of the model
	StopRunBudget Stop = "run_budget" // the token budget of the run
	StopNoRoom    Stop = "no_room"    // the accounts were busy or near their limits for too long
	StopCancelled Stop = "cancelled"
)

// Run is one pass over the chosen models.
type Run struct {
	ID          int64
	Kind        Kind
	State       State
	DueAt       time.Time // the planned time; for a single run, when it was asked for
	Seed        int64
	TestVersion int
	Questions   []quiz.Question
	Library     string // commit of the fingerprint library
	LibraryDate string // when dubias built it
	Models      []Choice
	ModelBudget int
	RunBudget   int
	Hidden      bool   // an administrator took this week off the page
	Note        string // for administrators
	CreatedAt   time.Time
	StartedAt   *time.Time
	FinishedAt  *time.Time
	Results     []Result // in the order of Models
}

// Account is the account that this run tests, or 0. Such a run asks for numbers only, and its answers come from this one
// account. A weekly run has none: there the gateway chooses, as for a customer.
func (r *Run) Account() int64 {
	if len(r.Models) == 0 {
		return 0
	}
	return r.Models[0].Account
}

// Marks has one letter for each question, in the order of the set.
const (
	MarkRight = 'r'
	MarkWrong = 'w'
	MarkNone  = 'u' // no complete answer: refused, too slow, cut, or never asked. It is never a wrong answer.
)

// Result is what a run found out about one model.
type Result struct {
	RunID      int64
	Model      string
	Place      int
	Done       bool
	Entry      string // the library entry that we expect
	Outcome    fingerprint.Outcome
	Confidence float64 // for the entry that we expect
	Closest    string  // the first name in the library's answer
	ClosestBy  float64 // its confidence
	Rounds     int
	Numbers    int
	Drawing    Drawing
	Effort     string // requested for the questions
	Marks      string
	Input      int
	Output     int
	Thinking   *int
	Stop       Stop
	FinishedAt *time.Time
}

// Right counts the right answers.
func (r Result) Right() int { return countMark(r.Marks, MarkRight) }

// Answered counts the complete answers.
func (r Result) Answered() int { return r.Right() + countMark(r.Marks, MarkWrong) }

func countMark(marks string, want rune) (n int) {
	for _, m := range marks {
		if m == want {
			n++
		}
	}
	return n
}

// Drawing holds how often each number from 1 to 355 came. The library's counts are stored with the week, so that a later
// library does not change an old picture.
type Drawing struct {
	Now      []int  `json:"now,omitempty"`
	Expected []int  `json:"expected,omitempty"`
	Other    string `json:"other,omitempty"` // the nearest other entry
	OtherNow []int  `json:"other_counts,omitempty"`
}

// Part says what a request was for.
type Part string

const (
	PartNumbers  Part = "numbers"
	PartQuestion Part = "question"
)

// Reply is one request that was paid for. It is written as soon as it ends, so that a restart never asks it again.
type Reply struct {
	RunID      int64
	Model      string
	Part       Part
	Round      int             // 1 to 3 for numbers, 0 for a question
	Slot       int             // 0 to 2 for numbers, the place in the set for a question
	Challenge  json.RawMessage // the lmfpd.Challenge of a numbers request
	Status     ask.Status
	Text       string
	Mark       *quiz.Mark
	AnsweredBy string // the model name in the reply; only administrators see it
	Detail     string // only administrators see it
	RequestID  string
	Effort     string
	Usage      ask.Usage
	Took       time.Duration
	Attempts   int
	At         time.Time
}
