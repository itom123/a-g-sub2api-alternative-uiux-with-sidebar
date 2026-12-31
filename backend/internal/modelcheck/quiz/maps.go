package quiz

import (
	"fmt"
	"math/rand/v2"
	"strconv"
	"strings"
)

// drawMap writes a square picture made of signs.
func drawMap(cells []bool, side int) string {
	var b strings.Builder
	for i, on := range cells {
		if on {
			_ = b.WriteByte('#')
		} else {
			_ = b.WriteByte('.')
		}
		if i%side == side-1 {
			_ = b.WriteByte('\n')
		}
	}
	return b.String()
}

// ----- Lamps that change by their neighbours

func makeLamps(r *rand.Rand, level int) draft {
	side, rounds := pick([]int{4, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10}, level), pick([]int{1, 2, 2, 3, 3, 4, 4, 4, 5, 6, 7}, level)
	for {
		cells := make([]bool, side*side)
		for i := range cells {
			cells[i] = r.IntN(100) < 40
		}
		text := drawMap(cells, side)
		for range rounds {
			next := make([]bool, len(cells))
			for i := range cells {
				near := 0
				for _, n := range neighbours(i, side) {
					if cells[n] {
						near++
					}
				}
				next[i] = near == 3 || (cells[i] && near == 2)
			}
			cells = next
		}
		on := 0
		for _, c := range cells {
			if c {
				on++
			}
		}
		if on < side {
			continue
		}
		return draft{
			Body:   fmt.Sprintf("This is a square of lamps. # is on, . is off.\n\n%s\nAll lamps change at the same moment, once in each round. A lamp that is on stays on if exactly 2 or 3 of its neighbours are on; otherwise it goes off. A lamp that is off goes on if exactly 3 of its neighbours are on. Neighbours are the up to 8 lamps around a lamp, with the corners. There are no lamps outside the square.\nHow many lamps are on after %d rounds? Write one integer.", text, rounds),
			Answer: strconv.Itoa(on),
		}
	}
}

// neighbours returns the up to eight squares around a square.
func neighbours(at, side int) (list []int) {
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			y, x := at/side+dy, at%side+dx
			if (dy != 0 || dx != 0) && y >= 0 && x >= 0 && y < side && x < side {
				list = append(list, y*side+x)
			}
		}
	}
	return list
}
