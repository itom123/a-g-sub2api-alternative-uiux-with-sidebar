package quiz

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os/exec"
	"strings"
	"testing"
)

// golden ties the version to the questions. If a generator, a level or a wording changes, raise Version and put the new
// value here: weeks with different questions cannot be compared, and the page marks the change.
var golden = map[int]string{1: "0668572780b5324b"}

func TestGoldenSet(t *testing.T) {
	b, err := json.Marshal([][]Question{Generate(1), Generate(2)})
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(b)
	if got := hex.EncodeToString(sum[:8]); got != golden[Version] {
		t.Fatalf("the questions changed (%s): raise Version", got)
	}
}

func TestSameSeedSameQuestions(t *testing.T) {
	a, b, c := Generate(7), Generate(7), Generate(8)
	if len(a) != 12 {
		t.Fatalf("%d questions", len(a))
	}
	for i := range a {
		if a[i] != b[i] {
			t.Errorf("%s: one seed gave two questions", a[i].ID)
		}
		if a[i].Prompt == c[i].Prompt {
			t.Errorf("%s: two seeds gave one question", a[i].ID)
		}
		if !Check(a[i], "Some words.\nANSWER: "+a[i].Answer).Correct {
			t.Errorf("%s: the marking refuses the right answer %q", a[i].ID, a[i].Answer)
		}
		if Check(a[i], "ANSWER: "+c[i].Answer+"1").Correct {
			t.Errorf("%s: the marking takes a wrong answer", a[i].ID)
		}
		if strings.Contains(a[i].Prompt, a[i].Answer) && len(a[i].Answer) > 3 {
			t.Errorf("%s: the answer stands in the question", a[i].ID)
		}
	}
}

func TestAnswersAgreeWithASecondSolver(t *testing.T) {
	python, err := exec.LookPath("python3")
	if err != nil {
		if python, err = exec.LookPath("python"); err != nil {
			t.Skip("no Python on this machine")
		}
	}
	var in bytes.Buffer
	out := json.NewEncoder(&in)
	for seed := range uint64(6) {
		for _, q := range Generate(1000 + seed) {
			if err := out.Encode(q); err != nil {
				t.Fatal(err)
			}
		}
		for _, q := range At(2000+seed, 4) {
			if err := out.Encode(q); err != nil {
				t.Fatal(err)
			}
		}
	}
	cmd := exec.Command(python, "-X", "utf8", "testdata/solve.py")
	cmd.Stdin = &in
	hideWindow(cmd)
	if said, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, said)
	}
}

func TestMarking(t *testing.T) {
	number := Question{ID: "chain", Answer: "12345"}
	list := Question{ID: "trace", Answer: "-4, 12, 7"}
	set := Question{ID: "liars", Answer: "Ada, Ben, Eva"}
	zh := Question{ID: "chinese", Answer: "小林、阿哲、老周"}
	for _, c := range []struct {
		q              Question
		reply          string
		right, missing bool
	}{
		{number, "ANSWER: 12345", true, false},
		{number, "I think.\n**ANSWER:** 12,345.", true, false},
		{number, "Final answer: `12345`", true, false},
		{number, "ANSWER:\n12345", true, false},
		{number, "ANSWER: 1\nNo, wait.\nANSWER: 12345", true, false},
		{number, "ANSWER: 12346", false, false},
		{number, "ANSWER: 12345 or 12346", false, false},
		{number, "ANSWER: -12345", false, false},
		{number, "The number is 12345.", false, true},
		{number, "", false, true},
		{list, "ANSWER: -4 12 7", true, false},
		{list, "ANSWER: [-4, 12, 7]", true, false},
		{list, "ANSWER: 4, 12, 7", false, false},
		{list, "ANSWER: 12, -4, 7", false, false},
		{set, "ANSWER: Eva, Ada and Ben", true, false},
		{set, "ANSWER: Ada, Ben", false, false},
		{set, "ANSWER: Ada, Ben, Eva, Dan", false, false},
		{zh, "答案：小林、阿哲、老周", true, false},
		{zh, "答案：小林，阿哲，老周。", true, false},
		{zh, "答案：阿哲、小林、老周", false, false},
	} {
		if m := Check(c.q, c.reply); m.Correct != c.right || m.Missing != c.missing {
			t.Errorf("%q: %+v", c.reply, m)
		}
	}
}

func TestChooseTakesEveryRightChoice(t *testing.T) {
	rule := chooseRule{Take: 3, Vowels: 4, With: 2, Letter: "r", List: []string{"brand", "crime", "fault", "price", "track", "month"}}
	q := Question{ID: "choose", Prompt: rule.body(), Answer: "x"}
	for answer, want := range map[string]bool{
		"fault, brand, crime":        false, // not in the order of the second letters... u stands before r here
		"brand, crime, month":        false, // o stands before r
		"month, brand, crime":        true,
		"month, track, price":        true, // another right choice
		"month, brand, crime, price": false,
		"month, brand, broad":        false, // not in the list, and the same first letter
		"Month, Brand, Crime":        true,
		"":                           false,
	} {
		if got := Check(q, "ANSWER: "+answer).Correct; got != want {
			t.Errorf("%q: %v", answer, got)
		}
	}
}
