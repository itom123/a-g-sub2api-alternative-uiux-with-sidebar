package modelcheck

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
	"github.com/Wei-Shaw/sub2api/third_party/dubias/lmfpd"
	"github.com/stretchr/testify/require"
)

func TestCleanRedactsIdentityAndKeepsPuzzleAnswers(t *testing.T) {
	host := strings.Join([]string{"api", "sample", "com"}, ".")
	ipv4 := strings.Join([]string{"192", "0", "2", "1"}, ".")
	ipv6 := strings.Join([]string{"2001", "db8", "", "1"}, ":")
	key := "sk-" + strings.Repeat("a", 24) + "123456"
	uuid := strings.Join([]string{"123e4567", "e89b", "12d3", "a456", "426614174000"}, "-")
	tests := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "identity material",
			in:   fmt.Sprintf("See https://%s/v1/run, email person@%s, IPv4 %s, IPv6 %s, key %s, user @reader, id %s.", host, host, ipv4, ipv6, key, uuid),
			want: "See […], email […], IPv4 […], IPv6 […], key […], user […], id […].",
		},
		{
			name: "bare hosts and long token",
			in:   fmt.Sprintf("%s and %s use %s", strings.Join([]string{"gateway", "internal"}, "."), strings.Join([]string{"www", "sample", "org"}, "."), "abcdefghijklmnopqrstuvwx1234567890"),
			want: "[…] and […] use […]",
		},
		{
			name: "ipv6 punctuation",
			in:   fmt.Sprintf("Address [%s].", strings.Join([]string{"2001", "db8", "", "2"}, ":")),
			want: "Address […].",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.want, clean(tt.in))
		})
	}

	for _, text := range []string{
		"Numbers 3,17,4 at 12:30.",
		"Use items.append(x) and ratio 3:4.",
		"The code calls fmt.Sprintf and stores 3.14.",
		"A list contains 1, 2, 3, 4.",
		"Then node.name is queue[::2] and other.no comes last.",
	} {
		t.Run("keeps "+text, func(t *testing.T) {
			require.Equal(t, text, clean(text))
		})
	}
}

func TestWeekProjection(t *testing.T) {
	due := time.Date(2027, 1, 5, 1, 2, 3, 0, time.UTC)
	started := time.Date(2027, 1, 7, 1, 2, 3, 0, time.FixedZone("test", 2*60*60))
	finished := time.Date(2027, 1, 7, 2, 3, 4, 0, time.UTC)
	questions := []quiz.Question{
		{ID: "one", Skill: quiz.Logic},
		{ID: "two", Skill: quiz.Code},
		{ID: "three", Skill: quiz.Chinese},
	}
	now := make([]int, highest)
	expected := make([]int, highest)
	result := Result{
		Model:      "model-a",
		Outcome:    fingerprint.Match,
		Entry:      "model-a-entry",
		Confidence: 0.91,
		Closest:    "model-a-entry",
		Rounds:     1,
		Numbers:    300,
		Drawing:    Drawing{Now: now, Expected: expected, Other: "other-entry", OtherNow: []int{1, 2}},
		Effort:     "high",
		Marks:      "rwu",
		FinishedAt: &finished,
	}
	incomplete := Result{Model: "model-b", Outcome: fingerprint.Incomplete, Entry: "model-b-entry", Closest: "other", Marks: "u"}
	run := &Run{
		ID:          7,
		DueAt:       due,
		StartedAt:   &started,
		TestVersion: 3,
		LibraryDate: "2026-12-31",
		Questions:   questions,
		Results:     []Result{result, incomplete},
	}

	withoutDrawing := week(run, false)
	require.Equal(t, "2027-01-06", withoutDrawing.Date)
	require.Len(t, withoutDrawing.Models, 2)
	require.Nil(t, withoutDrawing.Models[0].Drawing)
	require.Equal(t, []Mark{{ID: "one", Skill: "logic", State: "right"}, {ID: "two", Skill: "code", State: "wrong"}, {ID: "three", Skill: "chinese", State: "none"}}, withoutDrawing.Models[0].Marks)
	require.Equal(t, "model-a-entry", withoutDrawing.Models[0].Entry)
	require.NotNil(t, withoutDrawing.Models[0].Confidence)
	require.Equal(t, 0.91, *withoutDrawing.Models[0].Confidence)
	require.Empty(t, withoutDrawing.Models[0].Closest)
	require.Equal(t, "model-b-entry", withoutDrawing.Models[1].Entry)
	require.Nil(t, withoutDrawing.Models[1].Confidence)
	require.Equal(t, "other", withoutDrawing.Models[1].Closest)

	withDrawing := week(run, true)
	require.NotNil(t, withDrawing.Models[0].Drawing)
	require.Len(t, withDrawing.Models[0].Drawing.Now, highest)
	require.Equal(t, []int{1, 2}, withDrawing.Models[0].Drawing.OtherNow)
}

func TestWeekUsesDueDateWhenRunNeverStarted(t *testing.T) {
	run := &Run{DueAt: time.Date(2027, 1, 5, 23, 30, 0, 0, time.FixedZone("test", 2*60*60))}
	require.Equal(t, "2027-01-05", week(run, false).Date)
}

func TestDetailProjection(t *testing.T) {
	questions := []quiz.Question{
		{ID: "one", Skill: quiz.Logic, Prompt: "P1", Answer: "A1"},
		{ID: "two", Skill: quiz.Code, Prompt: "P2", Answer: "A2"},
		{ID: "three", Skill: quiz.Space, Prompt: "P3", Answer: "A3"},
		{ID: "four", Skill: quiz.Chinese, Prompt: "P4", Answer: "A4"},
		{ID: "five", Skill: quiz.Arithmetic, Prompt: "P5", Answer: "A5"},
	}
	thinking := 4
	long := strings.Repeat("x", 20_001)
	replies := []Reply{
		{Part: PartQuestion, Slot: 0, Status: ask.OK, Text: long, Mark: &quiz.Mark{Correct: true, Given: "A1"}, Took: 1500 * time.Millisecond, Usage: ask.Usage{Output: 7, Thinking: &thinking}},
		{Part: PartQuestion, Slot: 1, Status: ask.Timeout, Text: "partial"},
		{Part: PartQuestion, Slot: 3, Status: ask.Refused, Text: "no"},
		{Part: PartQuestion, Slot: 4, Status: ask.Cut, Text: "cut"},
		{Part: PartNumbers, Round: 2, Status: ask.Timeout, Text: modelCheckNumberText(100), Challenge: modelCheckChallengeJSON(100)},
		{Part: PartNumbers, Round: 3, Status: ask.OK, Text: "1, 2", Challenge: modelCheckChallengeJSON(200)},
		{Part: PartNumbers, Round: 3, Status: ask.OK, Text: modelCheckNumberText(100), Challenge: modelCheckChallengeJSON(100)},
	}
	got := detail(&Run{Questions: questions}, replies)
	require.Len(t, got.Questions, len(questions))
	require.Equal(t, "right", got.Questions[0].State)
	require.Equal(t, "A1", got.Questions[0].Given)
	require.Len(t, got.Questions[0].Reply, 20_000)
	require.Equal(t, 1.5, got.Questions[0].Seconds)
	require.Equal(t, 7, got.Questions[0].Output)
	require.Equal(t, &thinking, got.Questions[0].Thinking)
	require.Equal(t, "none", got.Questions[1].State)
	require.Equal(t, "too_slow", got.Questions[1].Reason)
	require.Equal(t, "not_asked", got.Questions[2].Reason)
	require.Equal(t, "refused", got.Questions[3].Reason)
	require.Equal(t, "too_long", got.Questions[4].Reason)
	require.Len(t, got.Replies, 3)
	require.Equal(t, 100, got.Replies[0].Asked)
	require.Len(t, got.Replies[0].Numbers, 100)
	require.Equal(t, []bool{false, false, true}, []bool{got.Replies[0].Counts, got.Replies[1].Counts, got.Replies[2].Counts}, "the page says what the verdict counted")
}

func TestAdminRunProjection(t *testing.T) {
	run := &Run{
		ID: 9, Kind: Weekly, State: Finished, Hidden: true, Note: "note", DueAt: time.Unix(10, 0), TestVersion: 2,
		Questions: []quiz.Question{{ID: "one"}, {ID: "two"}},
		Results:   []Result{{Model: "a", Done: true, Outcome: fingerprint.Match, Marks: "rw", Input: 3, Output: 4, Effort: "high", Stop: StopBudget}},
	}
	got := adminRun(run)
	require.Equal(t, int64(9), got.ID)
	require.Equal(t, Weekly, got.Kind)
	require.Equal(t, 3, got.Input)
	require.Equal(t, 4, got.Output)
	require.Equal(t, 2, got.Results[0].Asked)
	require.Equal(t, 1, got.Results[0].Right)
	require.Equal(t, 2, got.Results[0].Answered)
	require.Equal(t, StopBudget, got.Results[0].Stop)
}

func TestPublicFields(t *testing.T) {
	confidence := 0.8
	when := time.Unix(10, 0).UTC()
	thinking := 3
	model := WeekModel{
		Name: "m", Result: "match", Entry: "e", Confidence: &confidence, Closest: "c", ClosestBy: &confidence,
		Rounds: 1, Numbers: 2, Effort: "high", Right: 1, Answered: 2,
		Marks: []Mark{{ID: "id", Skill: "logic", State: "right"}}, TestedAt: &when,
		Drawing: &WeekDrawing{Now: []int{1}, Expected: []int{2}, Other: "o", OtherNow: []int{3}},
	}
	weekValue := Week{ID: 1, Date: "2027-01-05", TestVersion: 1, LibraryDate: "date", Models: []WeekModel{model}}
	page := Page{AdminOnly: true, Weeks: []Week{weekValue}, Week: &weekValue}
	detailValue := Detail{
		Questions: []QuestionView{{ID: "id", Skill: "logic", State: "right", Reason: "no_answer", Prompt: "p", Want: "w", Given: "g", Reply: "r", Seconds: 1, Output: 2, Thinking: &thinking}},
		Replies:   []NumbersView{{Round: 1, Asked: 100, Numbers: []int{1}, Counts: true}},
	}

	expected := map[string]map[string]bool{
		"page": {
			"admin_only": true, "weeks": true, "week": true, "id": true, "date": true, "test_version": true, "library_date": true,
			"models": true, "name": true, "result": true, "entry": true, "confidence": true, "closest": true, "closest_by": true,
			"rounds": true, "numbers": true, "effort": true, "right": true, "answered": true, "marks": true, "skill": true,
			"state": true, "tested_at": true, "drawing": true, "now": true, "expected": true, "other": true, "other_counts": true,
		},
		"week": {
			"id": true, "date": true, "test_version": true, "library_date": true, "models": true, "name": true, "result": true,
			"entry": true, "confidence": true, "closest": true, "closest_by": true, "rounds": true, "numbers": true, "effort": true,
			"right": true, "answered": true, "marks": true, "skill": true, "state": true, "tested_at": true, "drawing": true,
			"now": true, "expected": true, "other": true, "other_counts": true,
		},
		"detail": {
			"questions": true, "replies": true, "id": true, "skill": true, "state": true, "reason": true, "prompt": true, "want": true,
			"given": true, "reply": true, "seconds": true, "output_tokens": true, "thinking_tokens": true, "round": true, "asked": true,
			"numbers": true, "counts": true,
		},
	}
	for name, value := range map[string]any{"page": page, "week": weekValue, "detail": detailValue} {
		fields := modelCheckJSONFields(t, value)
		require.Equal(t, expected[name], fields, "%s public fields changed", name)
	}
	for _, forbidden := range []string{"account", "group", "host", "input_tokens", "answered_by", "detail", "request_id", "note", "stop", "budget"} {
		for name, value := range map[string]any{"page": page, "week": weekValue, "detail": detailValue} {
			require.NotContains(t, modelCheckJSONFields(t, value), forbidden, "%s contains forbidden field %q", name, forbidden)
		}
	}
}

func modelCheckChallengeJSON(expected int) json.RawMessage {
	value, err := json.Marshal(lmfpd.Challenge{ExpectedCount: expected})
	if err != nil {
		panic(err)
	}
	return value
}

func modelCheckNumberText(count int) string {
	var b strings.Builder
	for i := 1; i <= count; i++ {
		if i > 1 {
			_, _ = b.WriteString(", ")
		}
		fmt.Fprintf(&b, "%d", i)
	}
	return b.String()
}

func modelCheckJSONFields(t *testing.T, value any) map[string]bool {
	t.Helper()
	data, err := json.Marshal(value)
	require.NoError(t, err)
	var decoded any
	require.NoError(t, json.Unmarshal(data, &decoded))
	fields := map[string]bool{}
	collectModelCheckJSONFields(decoded, fields)
	return fields
}

func collectModelCheckJSONFields(value any, fields map[string]bool) {
	switch value := value.(type) {
	case map[string]any:
		for key, child := range value {
			fields[key] = true
			collectModelCheckJSONFields(child, fields)
		}
	case []any:
		for _, child := range value {
			collectModelCheckJSONFields(child, fields)
		}
	}
}

func TestAModelOutsideTheLibraryHasNoEntry(t *testing.T) {
	run := &Run{Results: []Result{{Model: "house-model", Entry: "house-model", Outcome: fingerprint.NotInLibrary, Closest: "other", ClosestBy: 0.9}}}
	got := week(run, true).Models[0]
	require.Empty(t, got.Entry)
	require.Nil(t, got.Confidence)
	require.Equal(t, "other", got.Closest)
}
