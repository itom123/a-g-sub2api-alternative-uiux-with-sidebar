package modelcheck

import "time"

// What customers may see. This is the whole list of fields: a customer's answer is built from these types only, and a
// test compares their names with a fixed list. Nothing here names an account, a group, a host, a route, a token count
// or a technical error.

// Page is GET /model-check. An administrator gets the same answer, and with it AdminOnly.
type Page struct {
	// AdminOnly says that customers cannot open the page now. It is only ever sent to administrators.
	AdminOnly bool   `json:"admin_only,omitempty"`
	Weeks     []Week `json:"weeks"`          // newest first, without drawings
	Week      *Week  `json:"week,omitempty"` // the newest week with its drawings
}

// Week is one weekly run that has ended. GET /model-check/weeks/:id gives it with drawings.
type Week struct {
	ID          int64       `json:"id"`
	Date        string      `json:"date"` // 2027-01-05, the day of the run in UTC
	TestVersion int         `json:"test_version"`
	LibraryDate string      `json:"library_date"`
	Models      []WeekModel `json:"models"`
}

// WeekModel is the result of one model in one week.
type WeekModel struct {
	Name       string       `json:"name"`
	Result     string       `json:"result"`               // match, similar, unconfirmed, not_in_library, incomplete
	Entry      string       `json:"entry,omitempty"`      // the library's name of this model
	Confidence *float64     `json:"confidence,omitempty"` // for Entry; missing when there is no reading
	Closest    string       `json:"closest,omitempty"`    // the name that the numbers resemble most
	ClosestBy  *float64     `json:"closest_by,omitempty"` // confidence for Closest
	Rounds     int          `json:"rounds"`
	Numbers    int          `json:"numbers"`
	Effort     string       `json:"effort"` // requested for the questions
	Right      int          `json:"right"`
	Answered   int          `json:"answered"`
	Marks      []Mark       `json:"marks"` // one for each question, in the order of the set
	TestedAt   *time.Time   `json:"tested_at,omitempty"`
	Drawing    *WeekDrawing `json:"drawing,omitempty"`
}

// Mark is one question in the overview.
type Mark struct {
	ID    string `json:"id"`    // order, liars, chain, pack, trace, calls, tour, slide, lamps, words, choose, chinese
	Skill string `json:"skill"` // logic, arithmetic, code, space, instructions, chinese
	State string `json:"state"` // right, wrong, none
}

// WeekDrawing has 355 counts in each list: how often each number came.
type WeekDrawing struct {
	Now      []int  `json:"now"`                // the replies of this week
	Expected []int  `json:"expected,omitempty"` // the library, for Entry
	Other    string `json:"other,omitempty"`    // the nearest other library entry
	OtherNow []int  `json:"other_counts,omitempty"`
}

// Detail is GET /model-check/weeks/:id/models/:model: what stands behind one result.
type Detail struct {
	Questions []QuestionView `json:"questions"`
	Replies   []NumbersView  `json:"replies"`
}

type QuestionView struct {
	ID       string  `json:"id"`
	Skill    string  `json:"skill"`
	State    string  `json:"state"`            // right, wrong, none
	Reason   string  `json:"reason,omitempty"` // for none: refused, too_slow, too_long, no_answer, not_asked
	Prompt   string  `json:"prompt"`
	Want     string  `json:"want"`
	Given    string  `json:"given,omitempty"`
	Reply    string  `json:"reply,omitempty"` // cleaned text of the whole reply
	Seconds  float64 `json:"seconds,omitempty"`
	Output   int     `json:"output_tokens,omitempty"`   // of this one answer
	Thinking *int    `json:"thinking_tokens,omitempty"` // missing when the provider does not report it
}

type NumbersView struct {
	Round   int   `json:"round"`
	Asked   int   `json:"asked"`
	Numbers []int `json:"numbers"`
	Counts  bool  `json:"counts"` // false when the reply was too short or broken off
}

// What only administrators see, under /admin/model-check.

// AdminView is GET /admin/model-check.
type AdminView struct {
	Config      Config      `json:"config"`
	NextAt      *time.Time  `json:"next_at"` // missing while the weekly run is off
	Keys        []KeyView   `json:"keys"`    // the administrators' own keys to choose from; never the secret
	KeyProblem  string      `json:"key_problem,omitempty"`
	KnownModels []string    `json:"known_models"` // names that the chosen key may ask for
	Entries     []string    `json:"entries"`      // names in the library
	Library     LibraryView `json:"library"`
	Current     *AdminRun   `json:"current"` // queued or running
	Runs        []AdminRun  `json:"runs"`    // ended, newest first
	Visible     bool        `json:"visible"` // the page's switch in the settings
	Efforts     []string    `json:"efforts"`
}

type KeyView struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type LibraryView struct {
	Date      string     `json:"date"`
	Commit    string     `json:"commit"`
	Models    int        `json:"models"`
	CheckedAt *time.Time `json:"checked_at"`
	Problem   string     `json:"problem,omitempty"` // why newer data was not adopted
}

type AdminRun struct {
	ID          int64         `json:"id"`
	Kind        Kind          `json:"kind"`
	Account     int64         `json:"account,omitempty"` // the account that this run tests
	State       State         `json:"state"`
	Hidden      bool          `json:"hidden"`
	Note        string        `json:"note,omitempty"`
	DueAt       time.Time     `json:"due_at"`
	StartedAt   *time.Time    `json:"started_at"`
	FinishedAt  *time.Time    `json:"finished_at"`
	TestVersion int           `json:"test_version"`
	Input       int           `json:"input_tokens"`
	Output      int           `json:"output_tokens"`
	Results     []AdminResult `json:"results"`
}

type AdminResult struct {
	Model      string  `json:"model"`
	Done       bool    `json:"done"`
	Result     string  `json:"result"`
	Confidence float64 `json:"confidence"`
	Closest    string  `json:"closest,omitempty"`
	ClosestBy  float64 `json:"closest_by"`
	Right      int     `json:"right"`
	Answered   int     `json:"answered"`
	Asked      int     `json:"asked"`
	Effort     string  `json:"effort"`
	Input      int     `json:"input_tokens"`
	Output     int     `json:"output_tokens"`
	Stop       Stop    `json:"stop,omitempty"`
}

// AdminDetail is GET /admin/model-check/runs/:id: every request of a run with its technical side.
type AdminDetail struct {
	Run     AdminRun     `json:"run"`
	Replies []AdminReply `json:"replies"`
}

type AdminReply struct {
	Model      string    `json:"model"`
	Part       Part      `json:"part"`
	Round      int       `json:"round"`
	Slot       int       `json:"slot"`
	Status     string    `json:"status"`
	AnsweredBy string    `json:"answered_by,omitempty"`
	Detail     string    `json:"detail,omitempty"`
	RequestID  string    `json:"request_id,omitempty"`
	Effort     string    `json:"effort"`
	Seconds    float64   `json:"seconds"`
	Input      int       `json:"input_tokens"`
	Output     int       `json:"output_tokens"`
	Thinking   *int      `json:"thinking_tokens"`
	Attempts   int       `json:"attempts"`
	At         time.Time `json:"at"`
}

// AccountsView is GET /admin/model-check/accounts.
type AccountsView struct {
	Since    time.Time        `json:"since"` // the requests are counted from here
	Accounts []AccountView    `json:"accounts"`
	Shapes   map[string][]int `json:"shapes"` // the library's 355 counts of every name that the newest tests speak of
	Busy     bool             `json:"busy"`   // a test runs or is about to: the page reads again soon
	Plan     AccountPlan      `json:"plan"`
}

type AccountView struct {
	ID       int64          `json:"id"`
	Name     string         `json:"name"`
	Platform string         `json:"platform"`
	Plan     string         `json:"plan,omitempty"`
	Serving  bool           `json:"serving"`           // customers may be sent to it
	Strange  bool           `json:"strange"`           // it lately looked like another model, so it has the time for that
	Hours    int            `json:"hours"`             // from one test to the next; 0 when it is never tested by itself
	NextAt   *time.Time     `json:"next_at,omitempty"` // missing when it has a stage, or is never tested by itself
	Stage    string         `json:"stage,omitempty"`   // testing; queued: its turn comes; waiting: it has no room
	Asked    bool           `json:"asked"`             // an administrator put it in the queue
	Warning  *Warning       `json:"warning,omitempty"`
	Models   []AccountModel `json:"models"`
	Tests    []AccountTest  `json:"tests"` // newest first; only the newest has its numbers; AccountTestView gives those of the others
}

const (
	WarnOther  = "other"  // it looks like another model
	WarnSilent = "silent" // its last test brought no sure word about these models
	WarnLate   = "late"   // it could not be tested for a day
	WarnOff    = "off"    // the gateway switched it off, and its last test failed
)

// Warning is an account that needs a look. GET /admin/model-check/accounts/warnings lists them.
type Warning struct {
	Account int64         `json:"account"`
	Name    string        `json:"name"`
	Kind    string        `json:"kind"`
	Serving bool          `json:"serving"`
	Models  []WarnedModel `json:"models"`
}

type WarnedModel struct {
	Model   string `json:"model"`
	Closest string `json:"closest,omitempty"` // what it looks like, for other
}

type AccountModel struct {
	Name     string `json:"name"`
	Requests int    `json:"requests"` // from customers
}

type AccountTest struct {
	ID      int64           `json:"id"`
	At      time.Time       `json:"at"`
	Results []AccountResult `json:"results"`
}

// AccountTestView is GET /admin/model-check/accounts/tests/:id: an earlier test with its numbers.
type AccountTestView struct {
	Test   AccountTest      `json:"test"`
	Shapes map[string][]int `json:"shapes"`
}

type AccountResult struct {
	Model      string  `json:"model"`
	Look       Look    `json:"look"`
	Entry      string  `json:"entry"`
	Confidence float64 `json:"confidence"` // for Entry
	Closest    string  `json:"closest,omitempty"`
	ClosestBy  float64 `json:"closest_by"`
	Rounds     int     `json:"rounds"`
	Numbers    int     `json:"numbers"`
	Now        []int   `json:"now,omitempty"` // how often each number from 1 to 355 came
	Stop       Stop    `json:"stop,omitempty"`
}
