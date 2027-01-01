package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
)

// ----- A line of people: one order fits all clues

type lineClue struct {
	kind    string
	a, b, c int
	n       int
}

func (c lineClue) holds(at []int, people int) bool {
	gap := at[c.a] - at[c.b]
	gap = max(gap, -gap)
	switch c.kind {
	case "before":
		return at[c.a] < at[c.b]
	case "gap":
		return gap == c.n+1
	case "apart":
		return gap != 1
	case "between":
		return (at[c.a]-at[c.b])*(at[c.a]-at[c.c]) < 0
	case "either": // place n from the front or place n from the back
		return at[c.a] == c.n-1 || at[c.a] == people-c.n
	default: // "behind": directly behind a stands b or c
		return at[c.b] == at[c.a]+1 || at[c.c] == at[c.a]+1
	}
}

// lineCount counts the orders that fit all clues, and stops at two.
func lineCount(clues []lineClue, people int) int {
	// Place first the people whose clues can be tested soonest. That keeps the search short.
	turn, when := make([]int, 0, people), slices.Repeat([]int{people}, people)
	for len(turn) < people {
		best, bestScore := 0, -1
		for p := range people {
			if when[p] < people {
				continue
			}
			score := 0
			for _, c := range clues {
				if c.a != p && c.b != p && c.c != p {
					continue
				}
				score++
				for _, q := range [...]int{c.a, c.b, c.c} {
					if q != p && when[q] < people {
						score += 10
					}
				}
			}
			if score > bestScore {
				best, bestScore = p, score
			}
		}
		when[best] = len(turn)
		turn = append(turn, best)
	}
	due := make([][]lineClue, people)
	for _, c := range clues {
		last := max(when[c.a], when[c.b], when[c.c])
		due[last] = append(due[last], c)
	}
	at := make([]int, people)
	taken := make([]bool, people)
	found := 0
	var place func(i int)
	place = func(i int) {
		if i == people {
			found++
			return
		}
		for spot := 0; spot < people && found < 2; spot++ {
			if taken[spot] {
				continue
			}
			at[turn[i]], taken[spot] = spot, true
			if !slices.ContainsFunc(due[i], func(c lineClue) bool { return !c.holds(at, people) }) {
				place(i + 1)
			}
			taken[spot] = false
		}
	}
	place(0)
	return found
}

func randomLineClue(r *rand.Rand, people int) lineClue {
	p := r.Perm(people)
	kind := []string{"before", "before", "gap", "apart", "between", "between", "either", "behind"}[r.IntN(8)]
	c := lineClue{kind: kind, a: p[0], b: p[1], c: p[2]}
	switch kind {
	case "gap":
		c.n, c.c = 1+r.IntN(3), c.a
	case "either":
		c.n, c.b, c.c = 1+r.IntN(people/2), c.a, c.a
	case "before", "apart":
		c.c = c.a
	}
	return c
}

// makeLine returns the people in their order and a set of clues in which every clue is needed.
func makeLine(r *rand.Rand, people int) (order []int, clues []lineClue) {
	order = r.Perm(people)
	at := make([]int, people)
	for spot, p := range order {
		at[p] = spot
	}
	for lineCount(clues, people) != 1 {
		if c := randomLineClue(r, people); c.holds(at, people) && !slices.Contains(clues, c) {
			clues = append(clues, c)
		}
	}
	for i := 0; i < len(clues); {
		if fewer := slices.Delete(slices.Clone(clues), i, i+1); lineCount(fewer, people) == 1 {
			clues = fewer
		} else {
			i++
		}
	}
	return order, clues
}

var linePeople = [...]int{5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15}

var (
	namesEn = [...]string{"Ada", "Ben", "Cara", "Dan", "Eva", "Finn", "Gia", "Hugo", "Ivy", "Jack", "Kim", "Leo", "Mia", "Noah", "Olga"}
	namesZh = [...]string{"小林", "阿哲", "老周", "小雨", "阿宁", "老陈", "小芳", "阿杰", "老吴", "小雪", "阿凯", "老郑", "小美", "阿勇", "老孙"}
)

func lineDraft(r *rand.Rand, level int, names []string, head string, text map[string]string, foot, comma string) draft {
	order, clues := makeLine(r, pick(linePeople[:], level))
	present := slices.Clone(names[:len(order)])
	var b strings.Builder
	fmt.Fprintf(&b, head, len(order), strings.Join(present, comma))
	for _, c := range clues {
		line := strings.NewReplacer("{a}", names[c.a], "{b}", names[c.b], "{c}", names[c.c], "{n}", fmt.Sprint(c.n)).Replace(text[c.kind])
		_, _ = b.WriteString("- " + strings.Replace(line, "1 people stand", "1 person stands", 1) + "\n")
	}
	_, _ = b.WriteString(foot)
	answer := make([]string, len(order))
	for i, p := range order {
		answer[i] = names[p]
	}
	return draft{Body: b.String(), Answer: strings.Join(answer, comma)}
}

func makeOrder(r *rand.Rand, level int) draft {
	return lineDraft(r, level, namesEn[:], "%d people stand in one line: %s. The first person stands at the front.\n", map[string]string{
		"before":  "{a} stands somewhere before {b}.",
		"gap":     "Exactly {n} people stand between {a} and {b}.",
		"apart":   "{a} and {b} do not stand next to each other.",
		"between": "{a} stands somewhere between {b} and {c}.",
		"either":  "{a} is number {n} from the front or number {n} from the back.",
		"behind":  "The person directly behind {a} is {b} or {c}.",
	}, "Only one order fits all clues. Write the names from the front to the back, with commas between them.", ", ")
}

func makeChinese(r *rand.Rand, level int) draft {
	return lineDraft(r, level, namesZh[:], "%d个人排成一队：%s。队首是第1位。\n", map[string]string{
		"before":  "{a}排在{b}的前面，但不一定紧挨着。",
		"gap":     "{a}和{b}之间正好有{n}个人。",
		"apart":   "{a}和{b}没有紧挨着。",
		"between": "{a}排在{b}和{c}之间的某个位置，{b}和{c}谁在前面不知道。",
		"either":  "{a}要么是正数第{n}位，要么是倒数第{n}位。",
		"behind":  "紧跟在{a}后面的人，不是{b}就是{c}。",
	}, "只有一种排法符合全部线索。请从队首到队尾写出所有人的名字，用顿号分隔。", "、")
}

// ----- An island of truth-tellers and liars

type claim struct {
	kind    string
	a, b, n int
}

func (c claim) isTrue(honest []bool, count int) bool {
	switch c.kind {
	case "same":
		return honest[c.a] == honest[c.b]
	case "different":
		return honest[c.a] != honest[c.b]
	case "if":
		return !honest[c.a] || honest[c.b]
	case "exactly":
		return count == c.n
	case "least":
		return count >= c.n
	default: // "liar"
		return !honest[c.a]
	}
}

func (c claim) text() string {
	return strings.NewReplacer("{a}", namesEn[c.a], "{b}", namesEn[c.b], "{n}", fmt.Sprint(c.n)).Replace(map[string]string{
		"same":      "{a} and {b} are of the same kind.",
		"different": "{a} and {b} are of different kinds.",
		"if":        "If {a} is a truth-teller, then {b} is a truth-teller too.",
		"exactly":   "Exactly {n} of us are truth-tellers.",
		"least":     "At least {n} of us are truth-tellers.",
		"liar":      "{a} is a liar.",
	}[c.kind])
}

func makeLiars(r *rand.Rand, level int) draft {
	people := pick([]int{4, 5, 6, 7, 9, 10, 12, 14, 15, 15, 15}, level)
	claims := make([]claim, people)
	for {
		for i := range claims {
			p := r.Perm(people)
			p = slices.DeleteFunc(p, func(x int) bool { return x == i })
			kind := []string{"same", "different", "if", "if", "exactly", "least", "liar"}[r.IntN(7)]
			claims[i] = claim{kind: kind, a: p[0], b: p[1], n: people/3 + r.IntN(people/3+1)}
		}
		if truth := liarsSolve(claims); len(truth) == 1 && strings.Count(truth[0], ",") >= people/3 {
			var b strings.Builder
			fmt.Fprintf(&b, "%d people live on an island. Each one is a truth-teller, whose statements are always true, or a liar, whose statements are always false. A statement \"If X, then Y\" is false only when X is true and Y is false. \"Us\" means all %d people.\n", people, people)
			for i, c := range claims {
				fmt.Fprintf(&b, "- %s says: \"%s\"\n", namesEn[i], c.text())
			}
			_, _ = b.WriteString("Only one solution is possible. Write the names of all truth-tellers, with commas between them.")
			return draft{Body: b.String(), Answer: truth[0]}
		}
	}
}

// liarsSolve returns the truth-tellers of every solution.
func liarsSolve(claims []claim) (found []string) {
	honest := make([]bool, len(claims))
	for set := range 1 << len(claims) {
		count := 0
		for i := range honest {
			honest[i] = set>>i&1 == 1
			if honest[i] {
				count++
			}
		}
		fits := true
		for i, c := range claims {
			if c.isTrue(honest, count) != honest[i] {
				fits = false
				break
			}
		}
		if fits {
			var names []string
			for i, h := range honest {
				if h {
					names = append(names, namesEn[i])
				}
			}
			found = append(found, strings.Join(names, ", "))
		}
	}
	return found
}
