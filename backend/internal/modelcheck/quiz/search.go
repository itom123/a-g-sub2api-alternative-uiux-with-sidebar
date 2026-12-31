package quiz

import (
	"fmt"
	"math/rand/v2"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// The questions of this file need a search. Careful work step by step is not enough, and a first good answer is often
// not the best one. The generators keep only cases in which the usual short cut gives a wrong answer.

func between(r *rand.Rand, low, high int) int { return low + r.IntN(high-low+1) }

func pick(table []int, level int) int { return table[min(max(level, 1), len(table))-1] }

// ----- The best load: which things to take

type packItem struct{ weight, value int }

func makePack(r *rand.Rand, level int) draft {
	n := pick([]int{7, 8, 9, 10, 12, 15, 18, 22, 26, 32, 40}, level)
	for {
		items := make([]packItem, n)
		total := 0
		for i := range items {
			w := between(r, 7, 40)
			items[i] = packItem{w, w*between(r, 8, 13)/4 + r.IntN(9)}
			total += w
		}
		room := total * between(r, 42, 55) / 100
		best := packBest(items, room)
		var b strings.Builder
		fmt.Fprintf(&b, "A van can carry at most %d kg. You can take each crate once or leave it. Crates cannot be split.\n", room)
		for i, x := range items {
			fmt.Fprintf(&b, "- Crate %d: %d kg, value %d\n", i+1, x.weight, x.value)
		}
		_, _ = b.WriteString("What is the highest total value that the van can carry? Write one integer.")
		if best > packGreedy(items, room) {
			return draft{Body: b.String(), Answer: strconv.Itoa(best)}
		}
	}
}

func packBest(items []packItem, room int) int {
	best := make([]int, room+1)
	for _, x := range items {
		for w := room; w >= x.weight; w-- {
			best[w] = max(best[w], best[w-x.weight]+x.value)
		}
	}
	return best[room]
}

// packGreedy takes the best value for each kilogram first, then tries to change one crate for another.
func packGreedy(items []packItem, room int) int {
	order := slices.Clone(items)
	slices.SortFunc(order, func(a, b packItem) int { return b.value*a.weight - a.value*b.weight })
	in := make([]bool, len(order))
	weight, value := 0, 0
	for i, x := range order {
		if weight+x.weight <= room {
			in[i], weight, value = true, weight+x.weight, value+x.value
		}
	}
	best := value
	for i, out := range order {
		for j, x := range order {
			if in[i] && !in[j] && weight-out.weight+x.weight <= room {
				best = max(best, value-out.value+x.value)
			}
		}
	}
	return best
}

// ----- The shortest round trip

func makeTour(r *rand.Rand, level int) draft {
	n := pick([]int{4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 16}, level)
	for {
		d := make([][]int, n)
		for i := range d {
			d[i] = make([]int, n)
		}
		for i := range d {
			for j := range i {
				d[i][j] = between(r, 11, 60)
				d[j][i] = d[i][j]
			}
		}
		best := tourBest(d)
		if n > 5 && tourNear(d) <= best {
			continue
		}
		var b strings.Builder
		fmt.Fprintf(&b, "A courier starts at stop A, visits every other stop exactly once and returns to stop A. The table gives the minutes between two stops, the same in both directions.\n\n    ")
		for i := range d {
			fmt.Fprintf(&b, "%4c", 'A'+i)
		}
		for i, row := range d {
			fmt.Fprintf(&b, "\n%4c", 'A'+i)
			for j, x := range row {
				if i == j {
					_, _ = b.WriteString("   -")
				} else {
					fmt.Fprintf(&b, "%4d", x)
				}
			}
		}
		_, _ = b.WriteString("\n\nHow many minutes does the shortest round trip take? Write one integer.")
		return draft{Body: b.String(), Answer: strconv.Itoa(best)}
	}
}

func tourBest(d [][]int) int {
	const never = 1 << 30
	n := len(d)
	cost := make([][]int, 1<<n)
	for s := range cost {
		cost[s] = slices.Repeat([]int{never}, n)
	}
	cost[1][0] = 0
	best := never
	for s := 1; s < 1<<n; s += 2 {
		for at := range n {
			c := cost[s][at]
			if c == never {
				continue
			}
			if s == 1<<n-1 {
				best = min(best, c+d[at][0])
			}
			for next := range n {
				if s>>next&1 == 0 {
					t := s | 1<<next
					cost[t][next] = min(cost[t][next], c+d[at][next])
				}
			}
		}
	}
	return best
}

// tourNear goes to the nearest stop each time and then turns parts round while that helps.
func tourNear(d [][]int) int {
	n := len(d)
	way := []int{0}
	for len(way) < n {
		next := -1
		for t := range n {
			if !slices.Contains(way, t) && (next < 0 || d[way[len(way)-1]][t] < d[way[len(way)-1]][next]) {
				next = t
			}
		}
		way = append(way, next)
	}
	length := func() (sum int) {
		for i, t := range way {
			sum += d[t][way[(i+1)%n]]
		}
		return sum
	}
	best := length()
	for better := true; better; {
		better = false
		for i := 1; i < n; i++ {
			for j := i + 1; j < n; j++ {
				slices.Reverse(way[i : j+1])
				if l := length(); l < best {
					best, better = l, true
				} else {
					slices.Reverse(way[i : j+1])
				}
			}
		}
	}
	return best
}

// ----- A stone on ice

func makeSlide(r *rand.Rand, level int) draft {
	side := pick([]int{5, 6, 7, 8, 9, 10, 12, 14, 16, 20, 24}, level)
	low := pick([]int{3, 4, 5, 6, 7, 8, 10, 12, 14, 17, 20}, level)
	for {
		ice := make([]bool, side*side) // true is a rock
		for range side * side / 6 {
			ice[r.IntN(side*side)] = true
		}
		start := r.IntN(side * side)
		if ice[start] {
			continue
		}
		moves := slideMoves(ice, side, start)
		goal := -1
		for _, cell := range r.Perm(side * side) {
			if moves[cell] >= low && moves[cell] <= low+3 {
				goal = cell
				break
			}
		}
		if goal < 0 {
			continue
		}
		var b strings.Builder
		_, _ = b.WriteString("A stone lies on a square of ice. In one move you push it up, down, left or right. It then slides in that direction until the next square is a rock or the edge of the ice, and it stops there. It cannot stop earlier.\nS is the start, G is the goal, # is a rock, . is free ice. The stone reaches the goal only when it stops on G. It can slide over G and over S.\n\n")
		for cell, rock := range ice {
			switch {
			case cell == start:
				_ = b.WriteByte('S')
			case cell == goal:
				_ = b.WriteByte('G')
			case rock:
				_ = b.WriteByte('#')
			default:
				_ = b.WriteByte('.')
			}
			if cell%side == side-1 {
				_ = b.WriteByte('\n')
			}
		}
		_, _ = b.WriteString("\nWhat is the smallest number of moves that brings the stone to a stop on G? Write one integer.")
		return draft{Body: b.String(), Answer: strconv.Itoa(moves[goal])}
	}
}

// slideMoves returns the fewest moves to stop on each square, -1 if it is impossible.
func slideMoves(ice []bool, side, start int) []int {
	moves := slices.Repeat([]int{-1}, len(ice))
	moves[start] = 0
	for queue := []int{start}; len(queue) > 0; queue = queue[1:] {
		for _, step := range [][2]int{{-1, 0}, {1, 0}, {0, -1}, {0, 1}} {
			row, col := queue[0]/side, queue[0]%side
			for {
				y, x := row+step[0], col+step[1]
				if y < 0 || x < 0 || y >= side || x >= side || ice[y*side+x] {
					break
				}
				row, col = y, x
			}
			if cell := row*side + col; moves[cell] < 0 {
				moves[cell] = moves[queue[0]] + 1
				queue = append(queue, cell)
			}
		}
	}
	return moves
}

// ----- Choose words under exact rules. More than one answer can be right, so code tests the rules.

func makeChoose(r *rand.Rand, level int) draft {
	take := pick([]int{3, 4, 5, 6, 7, 8, 9, 10, 11, 12}, level)
	for {
		list := make([]string, 0, take*4)
		for _, i := range r.Perm(len(wordsCommonTable))[:take*4] {
			list = append(list, wordsCommonTable[i])
		}
		// A hidden answer makes the rules possible. The rules come from it.
		hidden := slices.Clone(list[:take])
		slices.SortFunc(hidden, func(a, b string) int { return strings.Compare(a[1:], b[1:]) })
		vowels := 0
		for _, w := range hidden {
			vowels += countVowels(w)
		}
		letter := "aeiorstln"[r.IntN(9)]
		with := 0
		for _, w := range hidden {
			if strings.IndexByte(w, letter) >= 0 {
				with++
			}
		}
		rule := chooseRule{Take: take, Vowels: vowels, Letter: string(letter), With: with, List: list}
		if with < 2 || with == take || !rule.ok(hidden) {
			continue
		}
		r.Shuffle(len(list), func(i, j int) { list[i], list[j] = list[j], list[i] })
		return draft{Body: rule.body(), Answer: strings.Join(hidden, ", ")}
	}
}

type chooseRule struct {
	Take, Vowels, With int
	Letter             string
	List               []string
}

func countVowels(w string) (n int) {
	for _, c := range w {
		if strings.ContainsRune("aeiou", c) {
			n++
		}
	}
	return n
}

func (c chooseRule) ok(words []string) bool {
	vowels, with, first, last := 0, 0, map[byte]bool{}, map[byte]bool{}
	for i, w := range words {
		if !slices.Contains(c.List, w) || first[w[0]] || last[w[len(w)-1]] || (i > 0 && words[i-1][1:] >= w[1:]) {
			return false
		}
		first[w[0]], last[w[len(w)-1]] = true, true
		vowels += countVowels(w)
		if strings.Contains(w, c.Letter) {
			with++
		}
	}
	return len(words) == c.Take && vowels == c.Vowels && with == c.With
}

func (c chooseRule) body() string {
	return fmt.Sprintf("Choose exactly %d different words from this list: %s.\nAll of these rules apply to your choice:\n1. No two chosen words begin with the same letter.\n2. No two chosen words end with the same letter.\n3. The chosen words have exactly %d vowels in total. A vowel is a, e, i, o or u, and each one counts.\n4. Exactly %d of the chosen words contain the letter %s.\n5. Write the words in the alphabetical order of their second letters. If two second letters are equal, compare the third letters, and so on.\nMore than one answer can be right. Write the words on one line, with commas between them.", c.Take, strings.Join(c.List, ", "), c.Vowels, c.With, c.Letter)
}

var chooseText = regexp.MustCompile(`(?s)^Choose exactly (\d+) different words from this list: ([a-z, ]+)\..*have exactly (\d+) vowels.*Exactly (\d+) of the chosen words contain the letter ([a-z])\.`)

// checkChoose tests the rules themselves, because more than one choice can be right.
func checkChoose(prompt, given string) bool {
	m := chooseText.FindStringSubmatch(prompt)
	if m == nil {
		return false
	}
	var rule chooseRule
	rule.Take, _ = strconv.Atoi(m[1])
	rule.List = strings.Split(m[2], ", ")
	rule.Vowels, _ = strconv.Atoi(m[3])
	rule.With, _ = strconv.Atoi(m[4])
	rule.Letter = m[5]
	words := parts(strings.ToLower(given))
	return rule.ok(words)
}
