package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
)

// ----- Arithmetic in many steps: one slip changes the end

func makeChain(r *rand.Rand, level int) draft {
	rounds := pick([]int{1, 1, 2, 2, 3, 3, 4, 5, 6, 8, 11}, level)
	for {
		start := between(r, 100000, 999999)
		n, low := start, 1<<40
		var b strings.Builder
		fmt.Fprintf(&b, "Start with the number %d. Do these steps in order. Each step uses the result of the step before it.\n", start)
		line := 0
		do := func(next int, text string, args ...any) {
			line++
			n = next
			low = min(low, n)
			fmt.Fprintf(&b, "%d. "+text+"\n", append([]any{line}, args...)...)
		}
		for range rounds {
			x := between(r, 13, 89)
			do(n*x, "Multiply by %d.", x)
			x = between(r, 1001, 9999)
			do(n+x, "Add %d.", x)
			do(backwards(n), "Write the digits in reverse order. Drop zeros at the front.")
			x = between(r, 401, 997)
			do(n%x, "Divide by %d and keep only the remainder.", x)
			do(n*n, "Multiply the number by itself.")
			x = between(r, 3, 9)
			do(n/x, "Divide by %d and drop the fraction.", x)
			x = digitSum(n)
			do(n+x, "Add the sum of the digits of the number to the number.")
		}
		_, _ = b.WriteString("Which number do you have at the end? Write one integer.")
		if low > 50 {
			return draft{Body: b.String(), Answer: strconv.Itoa(n)}
		}
	}
}

func backwards(n int) (m int) {
	for ; n > 0; n /= 10 {
		m = m*10 + n%10
	}
	return m
}

func digitSum(n int) (sum int) {
	for ; n > 0; n /= 10 {
		sum += n % 10
	}
	return sum
}

// ----- Following code: a queue that changes while it is read. No number goes below zero: Go and Python divide those differently.

func makeTrace(r *rand.Rand, level int) draft {
	turns := pick([]int{4, 6, 8, 11, 14, 18, 24, 32, 40, 60, 90}, level)
	start := make([]int, 4)
	for i := range start {
		start[i] = between(r, 3, 29)
	}
	m, a, c, k := between(r, 3, 5), between(r, 2, 4), between(r, 1, 9), between(r, 5, 8)
	mod := []int{89, 97, 101, 103}[r.IntN(4)]
	queue, total := slices.Clone(start), 0
	for i := range turns {
		x := queue[0]
		queue = queue[1:]
		switch {
		case x%m == 0:
			queue = append(queue, x/m+i)
		case x > queue[len(queue)-1]:
			queue = append(queue, x/2+c, x%k)
		default:
			queue[0] += a
			queue = append(queue, (x*a+i)%mod)
		}
		total = (total*3 + x) % 1000
	}
	list := strings.Join(strings.Fields(fmt.Sprint(start)), ", ")
	code := fmt.Sprintf("queue = %s\ntotal = 0\nfor i in range(%d):\n    x = queue.pop(0)\n    if x %% %d == 0:\n        queue.append(x // %d + i)\n    elif x > queue[-1]:\n        queue.append(x // 2 + %d)\n        queue.append(x %% %d)\n    else:\n        queue[0] += %d\n        queue.append((x * %d + i) %% %d)\n    total = (total * 3 + x) %% 1000\nprint(total, len(queue), max(queue))", list, turns, m, m, c, k, a, a, mod)
	return draft{
		Body:   "What does this Python program print?\n\n```python\n" + code + "\n```\n\nWrite the three numbers with commas between them.",
		Answer: fmt.Sprintf("%d, %d, %d", total, len(queue), slices.Max(queue)),
	}
}

// ----- Following code: a function that calls itself twice

func makeCalls(r *rand.Rand, level int) draft {
	low := pick([]int{5, 7, 10, 14, 20, 28, 40, 60, 90, 130, 190}, level)
	for {
		stop, m := between(r, 3, 5), between(r, 3, 5)
		d, e, c := between(r, 3, 6), between(r, 2, 4), between(r, 2, 7)
		n, k := between(r, 20, 90), between(r, 1, 6)
		calls := 0
		var f func(n, k int) int
		f = func(n, k int) int {
			if calls++; n < stop || calls > 4*low {
				return n + k
			}
			if (n+k)%m == 0 {
				return f(n-d, k+1)*c - n
			}
			return f(n/2, k+e) - f(n-d*2, k)
		}
		// n can fall below zero only by one step, and Python and Go agree on n+k there.
		answer := f(n, k)
		if calls < low || calls > low+low/4+1 || answer < 100 && answer > -100 {
			continue
		}
		code := fmt.Sprintf("def f(n, k):\n    if n < %d:\n        return n + k\n    if (n + k) %% %d == 0:\n        return f(n - %d, k + 1) * %d - n\n    return f(n // 2, k + %d) - f(n - %d, k)\n\nprint(f(%d, %d))", stop, m, d, c, e, d*2, n, k)
		return draft{Body: "What does this Python program print?\n\n```python\n" + code + "\n```\n\nWrite one integer.", Answer: strconv.Itoa(answer)}
	}
}
