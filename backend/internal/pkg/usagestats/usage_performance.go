package usagestats

// Usage performance for the admin Usage page (owner, 7 December 2026: "clearly visually seeing which model and by whom
// is being used and at what speed"). One bounded snapshot answers which model, which user and how fast, for the same
// time range, filters and model basis as the rest of the Usage page.
//
// Speed is the end-to-end output rate the Ops dashboard already reports: output_tokens * 1000 / duration_ms over the
// full request duration (reported output can include reasoning tokens). Only token requests with output and a duration
// count; image requests and unknown request types are left out. Percentiles are taken over individual eligible
// requests, never averaged from smaller groups. Time to first token is a separate measure with its own sample count.

// Bounds of one snapshot. Models are few; users and model × user pairs are ranked by requests and cut.
const (
	PerformanceUserLimit     = 50
	PerformancePairLimit     = 400
	PerformanceActivityLines = 6
	// PerformanceOthers names the activity line that sums every model outside the top lines.
	PerformanceOthers = "__others__"
)

// RateSummary is the output rate (tokens per second) of one group's eligible requests.
type RateSummary struct {
	// P10 is the slow tail: one request in ten was slower. Nil when no request was eligible.
	P10 *float64 `json:"p10"`
	// P50 is the median.
	P50 *float64 `json:"p50"`
	// Samples counts the eligible requests the percentiles were taken over.
	Samples int64 `json:"samples"`
}

// FirstTokenSummary is the time to first token (milliseconds) of one group's requests that reported it.
type FirstTokenSummary struct {
	P50     *float64 `json:"p50_ms"`
	Samples int64    `json:"samples"`
}

// PerformanceGroup is one model, one user, or one model used by one user.
type PerformanceGroup struct {
	Model        string            `json:"model,omitempty"`
	UserID       int64             `json:"user_id,omitempty"`
	UserName     string            `json:"user_name,omitempty"`
	Requests     int64             `json:"requests"`
	Users        int64             `json:"users,omitempty"`
	Tokens       int64             `json:"tokens"`
	OutputTokens int64             `json:"output_tokens"`
	ActualCost   float64           `json:"actual_cost"`
	OutputRate   RateSummary       `json:"output_rate"`
	FirstToken   FirstTokenSummary `json:"first_token"`
}

// ActivityPoint is the number of requests to one model (or the others line) in one time bucket.
type ActivityPoint struct {
	Bucket   string `json:"bucket"`
	Model    string `json:"model"`
	Requests int64  `json:"requests"`
}

// UsagePerformance is the snapshot the admin Usage diagrams draw from.
type UsagePerformance struct {
	ModelSource string             `json:"model_source"`
	Granularity string             `json:"granularity"`
	Models      []PerformanceGroup `json:"models"`
	Users       []PerformanceGroup `json:"users"`
	Pairs       []PerformanceGroup `json:"pairs"`
	Activity    []ActivityPoint    `json:"activity"`
	// UsersTruncated and PairsTruncated say a ranking was cut at its limit.
	UsersTruncated bool `json:"users_truncated"`
	PairsTruncated bool `json:"pairs_truncated"`
}
