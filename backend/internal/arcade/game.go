// Package arcade verifies a player's recorded directions on the published maze.
package arcade

import (
	_ "embed"
	"encoding/json"
	"errors"
)

//go:embed course.json
var courseJSON []byte

var course struct {
	TickMS   int      `json:"tickMs"`
	MaxTicks int      `json:"maxTicks"`
	Maze     []string `json:"maze"`
}

func init() {
	if err := json.Unmarshal(courseJSON, &course); err != nil {
		panic(err)
	}
}

type actor struct{ pos, dir int }
type game struct {
	board     []byte
	width     int
	start     int
	tick      int
	points    int
	lives     int
	power     int
	remaining int
	player    actor
	ghosts    [3]actor
	nests     [3]int
	rest      [3]int
}

func newGame() *game {
	g := &game{width: len(course.Maze[0]), lives: 3}
	for _, row := range course.Maze {
		g.board = append(g.board, row...)
	}
	for p, tile := range g.board {
		switch tile {
		case 'P':
			g.start = p
		case 'a', 'b', 'c':
			g.nests[tile-'a'] = p
		case '.', 'o':
			g.remaining++
		}
	}
	g.resetActors()
	return g
}

func (g *game) resetActors() {
	g.player = actor{g.start, -1}
	for i, pos := range g.nests {
		g.ghosts[i] = actor{pos, 0}
	}
	g.power = 0
	g.rest = [3]int{}
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}
func (g *game) distance(a, b int) int {
	return abs(a%g.width-b%g.width) + abs(a/g.width-b/g.width)
}
func (g *game) moveGhost(i int) {
	ghost := &g.ghosts[i]
	options := [4]int{-g.width, -1, g.width, 1}
	bestDir, bestCost := 0, 1<<20
	for j := range options {
		d := options[(j+i)%4]
		if g.board[ghost.pos+d] == '#' {
			continue
		}
		cost := g.distance(ghost.pos+d, g.player.pos)
		if g.power > 0 {
			cost = -cost
		}
		if d == -ghost.dir {
			cost += 1000
		}
		if cost < bestCost {
			bestDir, bestCost = d, cost
		}
	}
	ghost.dir = bestDir
	ghost.pos += bestDir
}

func (g *game) step(input byte) {
	g.tick++
	d := map[byte]int{'U': -g.width, 'L': -1, 'D': g.width, 'R': 1}[input]
	if g.board[g.player.pos+d] != '#' {
		g.player.dir = d
	}
	old := g.player.pos
	if g.board[old+g.player.dir] != '#' {
		g.player.pos += g.player.dir
	}
	if g.power > 0 {
		g.power--
	}
	tile := g.board[g.player.pos]
	if tile == '.' || tile == 'o' {
		g.board[g.player.pos] = ' '
		g.remaining--
		g.points += 10
		if tile == 'o' {
			g.points += 40
			g.power = 40
		}
	}
	if g.remaining == 0 {
		g.points += 500
		return
	}
	for i := range g.ghosts {
		if g.rest[i] > 0 {
			g.rest[i]--
			continue
		}
		before := g.ghosts[i].pos
		if (g.tick+i)%2 == 0 {
			g.moveGhost(i)
		}
		after := g.ghosts[i].pos
		crossedPaths := before == g.player.pos && after == old
		if after != g.player.pos && !crossedPaths {
			continue
		}
		if g.power > 0 {
			g.points += 200
			g.ghosts[i] = actor{g.nests[i], 0}
			g.rest[i] = 12
		} else {
			g.lives--
			g.resetActors()
			return
		}
	}
}

func replay(moves string) (int, error) {
	if len(moves) == 0 || len(moves) > course.MaxTicks {
		return 0, errors.New("invalid replay length")
	}
	g := newGame()
	for i := range len(moves) {
		switch moves[i] {
		case 'U', 'L', 'D', 'R':
		default:
			return 0, errors.New("invalid direction")
		}
		if g.lives == 0 || g.remaining == 0 {
			return 0, errors.New("game already ended")
		}
		g.step(moves[i])
	}
	return g.points, nil
}
