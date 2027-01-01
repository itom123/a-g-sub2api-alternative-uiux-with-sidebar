// Package quiz makes the weekly question set of the model check and marks the answers.
//
// Code writes the questions from a saved seed and code marks the answers. No model is a judge. All models get the same
// questions in the same week. The questions need no tools and no web.
package quiz

import (
	"math/rand/v2"
	"regexp"
	"slices"
	"strings"
)

// Version names the test. Raise it when a generator, a level or the marking changes: results of two versions are not
// comparable, and the page marks the change. TestGoldenSet fails until this number moves with the questions.
const Version = 1

// Skill is what a question asks for.
type Skill string

const (
	Logic        Skill = "logic"
	Arithmetic   Skill = "arithmetic"
	Code         Skill = "code"
	Space        Skill = "space"
	Instructions Skill = "instructions"
	Chinese      Skill = "chinese"
)

// Question is one question with the answer that code computed for it.
type Question struct {
	ID     string `json:"id"`
	Skill  Skill  `json:"skill"`
	Level  int    `json:"level"`
	Prompt string `json:"prompt"`
	Answer string `json:"answer"`
}

// draft is what a generator returns: the question without the closing rule, and its only right answer.
type draft struct{ Body, Answer string }

// slot is one place in the set: always the same skill at the same level.
type slot struct {
	ID    string
	Skill Skill
	Level int // fixed by the calibration; higher is harder
	make  func(r *rand.Rand, level int) draft
	same  func(given, want string) bool
	zh    bool
}

// The set. The order is the order on the page.
var slots = []slot{
	{ID: "order", Skill: Logic, Level: 9, make: makeOrder, same: sameList},
	{ID: "liars", Skill: Logic, Level: 10, make: makeLiars, same: sameSet},
	{ID: "chain", Skill: Arithmetic, Level: 10, make: makeChain, same: sameNumber},
	{ID: "pack", Skill: Arithmetic, Level: 10, make: makePack, same: sameNumber},
	{ID: "trace", Skill: Code, Level: 10, make: makeTrace, same: sameList},
	{ID: "calls", Skill: Code, Level: 10, make: makeCalls, same: sameNumber},
	{ID: "tour", Skill: Space, Level: 7, make: makeTour, same: sameNumber},
	{ID: "slide", Skill: Space, Level: 8, make: makeSlide, same: sameNumber},
	{ID: "lamps", Skill: Space, Level: 8, make: makeLamps, same: sameNumber},
	{ID: "words", Skill: Instructions, Level: 10, make: makeWords, same: sameList},
	{ID: "choose", Skill: Instructions, Level: 9, make: makeChoose},
	{ID: "chinese", Skill: Chinese, Level: 9, make: makeChinese, same: sameList, zh: true},
}

const (
	closing   = "\n\nWork without tools. Finish with one last line in exactly this form, with nothing after it:\nANSWER: <your answer>"
	closingZh = "\n\n不要使用任何工具。最后单独写一行，格式必须如下，后面不要再写任何内容：\n答案：<你的答案>"
)

// Generate returns the set of one week. The same seed gives the same questions on every machine.
func Generate(seed uint64) []Question {
	set := make([]Question, len(slots))
	for i, s := range slots {
		set[i] = generate(s, seed, uint64(i), s.Level)
	}
	return set
}

// Each place has a stream of its own, so that a change in one generator does not change the other questions.
func generate(s slot, seed, place uint64, level int) Question {
	d := s.make(rand.New(rand.NewPCG(seed, place+1)), level)
	end := closing
	if s.zh {
		end = closingZh
	}
	return Question{ID: s.ID, Skill: s.Skill, Level: level, Prompt: strings.TrimSpace(d.Body) + end, Answer: d.Answer}
}

// Mark is what the marking found in a reply.
type Mark struct {
	Correct bool   `json:"correct"`
	Given   string `json:"given"`
	// Missing says that the reply has no answer line. It counts as a wrong answer: the form is part of the task.
	Missing bool `json:"missing,omitempty"`
}

// Check marks a complete reply. The caller must not mark a reply that was cut, refused or never came.
func Check(q Question, reply string) Mark {
	given, found := finalAnswer(reply)
	if !found {
		return Mark{Missing: true}
	}
	for _, s := range slots {
		if s.ID == q.ID {
			if s.same == nil {
				return Mark{Correct: checkChoose(q.Prompt, given), Given: given}
			}
			return Mark{Correct: s.same(given, q.Answer), Given: given}
		}
	}
	return Mark{Given: given}
}

var answerLine = regexp.MustCompile(`(?i)^[\s>*_#` + "`" + `-]*(?:final\s+)?(?:answer|答案)[\s*_` + "`" + `]*[:：]\s*(.*)$`)

// finalAnswer returns the text of the last answer line. If the line is empty, the next line with text is the answer.
func finalAnswer(reply string) (string, bool) {
	lines := strings.Split(strings.ReplaceAll(reply, "\r\n", "\n"), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		m := answerLine.FindStringSubmatch(lines[i])
		if m == nil {
			continue
		}
		text := bare(m[1])
		for j := i + 1; text == "" && j < len(lines); j++ {
			text = bare(lines[j])
		}
		return text, text != ""
	}
	return "", false
}

// bare takes off the marks that a model puts around an answer: bold, code, brackets of the form, a last full stop.
func bare(s string) string {
	s = strings.TrimSpace(s)
	for {
		t := strings.TrimSpace(strings.Trim(s, "*_`$"))
		t = strings.TrimSpace(strings.TrimSuffix(strings.TrimSuffix(t, "."), "。"))
		if len(t) > 1 && ((t[0] == '<' && t[len(t)-1] == '>') || (t[0] == '[' && t[len(t)-1] == ']') || (t[0] == '(' && t[len(t)-1] == ')') || (t[0] == '"' && t[len(t)-1] == '"')) {
			t = strings.TrimSpace(t[1 : len(t)-1])
		}
		if t == s {
			return s
		}
		s = t
	}
}

// sameNumber accepts separators of thousands and a unit after the number, never another number.
func sameNumber(given, want string) bool {
	return cleanNumber(given) == want
}

var plainNumber = regexp.MustCompile(`^[-−]?\d{1,3}(?:[,， ]\d{3})+(?:\D.*)?$|^[-−]?\d+(?:\D.*)?$`)
var leadingNumber = regexp.MustCompile(`^[-−]?[\d,， ]*\d`)

func cleanNumber(s string) string {
	s = strings.TrimSpace(s)
	if !plainNumber.MatchString(s) {
		return s
	}
	n := leadingNumber.FindString(s)
	rest := s[len(n):]
	if regexp.MustCompile(`\d`).MatchString(rest) {
		return s
	}
	return strings.NewReplacer(",", "", "，", "", " ", "", "−", "-").Replace(n)
}

// parts splits a list. A hyphen is never a separator: it can be a minus sign.
func parts(s string) []string {
	return strings.FieldsFunc(strings.NewReplacer("->", ",", "−", "-").Replace(s), func(r rune) bool { return strings.ContainsRune(", ，、;；→", r) })
}

// sameList compares items in order; the separator does not matter.
func sameList(given, want string) bool {
	a, b := parts(given), parts(want)
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !strings.EqualFold(a[i], b[i]) {
			return false
		}
	}
	return true
}

// sameSet compares items without their order. The word "and" before the last item does not matter.
func sameSet(given, want string) bool {
	count := map[string]int{}
	for _, x := range parts(want) {
		count[strings.ToLower(x)]++
	}
	n := 0
	for _, x := range parts(given) {
		if x = strings.ToLower(x); x == "and" {
			continue
		}
		if count[x]--; count[x] < 0 {
			return false
		}
		n++
	}
	return n == len(parts(want))
}

// At returns the set with every question at one level. The calibration uses it.
func At(seed uint64, level int, only ...string) (set []Question) {
	for i, s := range slots {
		if len(only) == 0 || slices.Contains(only, s.ID) {
			set = append(set, generate(s, seed, uint64(i), level))
		}
	}
	return set
}
