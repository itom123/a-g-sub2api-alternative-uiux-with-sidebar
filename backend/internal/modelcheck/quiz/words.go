package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
)

// A list of words and a list of small orders for it.
type wordStep struct {
	text string
	do   func([]string) []string
}

func eachAt(start int, change func(string) string) func([]string) []string {
	return func(list []string) []string {
		for i := start; i < len(list); i += 2 {
			list[i] = change(list[i])
		}
		return list
	}
}

func reversed(w string) string {
	b := []byte(w)
	slices.Reverse(b)
	return string(b)
}

func sorted(key func(string) string) func([]string) []string {
	return func(list []string) []string {
		slices.SortStableFunc(list, func(a, b string) int { return strings.Compare(key(a), key(b)) })
		return list
	}
}

func randomWordStep(r *rand.Rand, words int) wordStep {
	odd := r.IntN(2)
	place := [...]string{"odd", "even"}[odd]
	n := 2 + r.IntN(3)
	letter := string("aeiorstln"[r.IntN(9)])
	return []wordStep{
		{"Reverse the letters of every word at an " + place + " position.", eachAt(odd, reversed)},
		{"In every word at an " + place + " position, exchange the first and the last letter.", eachAt(odd, func(w string) string {
			return w[len(w)-1:] + w[1:len(w)-1] + w[:1]
		})},
		{"In every word at an " + place + " position, move the first letter to the end.", eachAt(odd, func(w string) string { return w[1:] + w[:1] })},
		{fmt.Sprintf("Move the first %d words to the end of the list. Keep their order.", n), func(l []string) []string { return append(slices.Clone(l[n:]), l[:n]...) }},
		{"Sort the list by the last letter of each word, from a to z. Words with the same last letter keep their order.", sorted(func(w string) string { return w[len(w)-1:] })},
		{"Sort the list by the second letter of each word, from a to z. Words with the same second letter keep their order.", sorted(func(w string) string { return w[1:2] })},
		{"Reverse the order of the list.", func(l []string) []string { slices.Reverse(l); return l }},
		{fmt.Sprintf("Remove the word at position %d.", n+1), func(l []string) []string { return slices.Delete(l, n, n+1) }},
		{fmt.Sprintf("Move every word that contains the letter %s to the end of the list. The moved words keep their order, and so do the others.", letter), func(l []string) []string {
			with := func(w string) bool { return strings.Contains(w, letter) }
			return append(slices.DeleteFunc(slices.Clone(l), with), slices.DeleteFunc(slices.Clone(l), func(w string) bool { return !with(w) })...)
		}},
		{"Exchange the word at position 2 and the last word.", func(l []string) []string { l[1], l[len(l)-1] = l[len(l)-1], l[1]; return l }},
	}[r.IntN(10)]
}

func makeWords(r *rand.Rand, level int) draft {
	count, steps := pick([]int{6, 7, 8, 10, 12, 14, 16, 18, 20, 22, 24}, level), pick([]int{3, 4, 6, 8, 10, 13, 16, 20, 25, 32, 40}, level)
	list := make([]string, count)
	for i, w := range r.Perm(len(wordsCommonTable))[:count] {
		list[i] = wordsCommonTable[w]
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Start with this list of words: %s.\nDo these steps in order. Positions count from 1 in the list as it is at that step.\n", strings.Join(list, ", "))
	last := ""
	for i := 0; i < steps; {
		step := randomWordStep(r, count)
		if step.text[:12] == last || (strings.HasPrefix(step.text, "Remove") && len(list) < 7) {
			continue // the same kind twice, or a list that gets too short
		}
		last = step.text[:12]
		list = step.do(list)
		i++
		fmt.Fprintf(&b, "%d. %s\n", i, step.text)
	}
	_, _ = b.WriteString("Write the words of the final list in order, with commas between them.")
	return draft{Body: b.String(), Answer: strings.Join(list, ", ")}
}

// Common, short, lower-case and all different.
var wordsCommonTable = [...]string{
	"able", "acid", "acre", "acts", "after", "again", "agent", "agree", "ahead", "alarm",
	"album", "alert", "allow", "alone", "along", "alter", "among", "angle", "angry", "apart",
	"apple", "apply", "arena", "argue", "arise", "army", "around", "aside", "asset", "audio",
	"avoid", "award", "aware", "awful", "baby", "back", "badge", "basic", "basis", "beach",
	"began", "begin", "being", "below", "bench", "birth", "black", "blame", "blank", "block",
	"blood", "board", "boast", "brain", "brand", "bread", "break", "brick", "bride", "brief",
	"bring", "broad", "broke", "brown", "brush", "build", "bunch", "buyer", "cabin", "cable",
	"camel", "candy", "carry", "catch", "cause", "chain", "chair", "charm", "chart", "chase",
	"cheap", "check", "chest", "chief", "child", "chose", "claim", "class", "clean", "clear",
	"clerk", "climb", "clock", "close", "cloth", "cloud", "coach", "coast", "count", "court",
	"cover", "craft", "crash", "cream", "crime", "cross", "crowd", "crown", "daily", "dance",
	"dated", "deal", "death", "delay", "depth", "design", "detail", "diary", "dirty", "doubt",
	"dozen", "draft", "drama", "dream", "dress", "drink", "drive", "earth", "eight", "empty",
	"enemy", "enjoy", "enter", "equal", "error", "event", "every", "exact", "exist", "extra",
	"faith", "false", "fancy", "farm", "fault", "favor", "feast", "field", "fifth", "fight",
	"final", "first", "flame", "flash", "fleet", "floor", "flour", "focus", "force", "forest",
	"forget", "frame", "fresh", "front", "fruit", "funny", "giant", "given", "glass", "globe",
	"glory", "glove", "grace", "grade", "grain", "grand", "grant", "grass", "great", "green",
	"group", "guard", "guest", "habit", "happy", "harsh", "heart", "heavy", "hello", "hence",
	"hobby", "honor", "horse", "hotel", "house", "human", "hurry", "ideal", "image", "imply",
	"index", "inner", "input", "issue", "joint", "judge", "known", "label", "labor", "large",
	"later", "laugh", "layer", "learn", "least", "leave", "legal", "lemon", "level", "light",
	"limit", "local", "logic", "loose", "lunch", "magic", "major", "maker", "march", "marry",
	"maybe", "metal", "might", "minor", "model", "money", "month", "moral", "motor", "mount",
	"mouth", "movie", "music", "newly", "night", "noise", "north", "novel", "nurse", "object",
	"ocean", "offer", "often", "order", "other", "outer", "owner", "paint", "panel", "paper",
	"party", "peace", "people", "phone", "photo", "piano", "piece", "place", "plain", "plane",
	"plant", "plate", "point", "pound", "power", "press", "price", "pride", "prime", "print",
	"prior", "prize", "proof", "proud", "queen", "quick", "quiet", "radio", "raise", "range",
	"rapid", "ratio", "reach", "ready", "realm", "reply", "right", "river", "rough", "round",
	"route", "royal", "rule", "scale", "scene", "scope", "score", "sense", "serve", "seven",
	"shade", "shake", "shall", "shape", "share", "sharp", "sheep", "shelf", "shell", "shift",
	"shine", "shirt", "shock", "shoot", "short", "sight", "since", "skill", "sleep", "slice",
	"slide", "small", "smart", "smile", "smoke", "solid", "solve", "sorry", "sound", "south",
	"space", "spare", "speak", "speed", "spend", "sport", "staff", "stage", "stair", "stand",
	"start", "state", "steam", "steel", "stick", "still", "stone", "store", "storm", "story",
	"study", "stuff", "style", "sugar", "suite", "table", "taken", "taste", "teach", "teeth",
	"thank", "their", "theme", "thing", "think", "third", "those", "three", "tiger", "tight",
	"times", "tired", "today", "topic", "total", "touch", "tough", "tower", "trace", "track",
	"trade", "train", "treat", "trend", "trial", "trust", "truth", "twice", "uncle", "under",
	"union", "unite", "until", "upper", "urban", "usage", "usual", "value", "video", "visit",
	"vital", "voice", "waste", "watch", "water", "wheel", "where", "which", "while", "white",
	"whole", "whose", "woman", "world", "worry", "worth", "would", "write", "wrong", "young",
	"youth", "zebra",
}
