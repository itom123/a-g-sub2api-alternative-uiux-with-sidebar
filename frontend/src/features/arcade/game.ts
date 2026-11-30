import course from '../../../../backend/internal/arcade/course.json'

export { course }
export type Direction = 'U' | 'L' | 'D' | 'R'
export const width = course.maze[0].length
const layout = course.maze.join('')
const start = layout.indexOf('P')
const nests = ['a', 'b', 'c'].map(tile => layout.indexOf(tile))
const distance = (a: number, b: number) =>
  Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width))
const offsets: Record<Direction, number> = { U: -width, L: -1, D: width, R: 1 }
const turns = Object.values(offsets)
type Actor = { pos: number; dir: number; rest: number }
const spawn = (pos: number, dir = 0): Actor => ({ pos, dir, rest: 0 })

export function newGame() {
  return {
    board: [...layout], player: spawn(start, -1), ghosts: nests.map(pos => spawn(pos)),
    points: 0, lives: 3, power: 0, tick: 0,
    remaining: [...layout].filter(tile => tile === '.' || tile === 'o').length,
  }
}
export type Game = ReturnType<typeof newGame>

function moveGhost(game: Game, ghost: Actor, index: number) {
  let best = 0
  let bestCost = Infinity
  for (let j = 0; j < turns.length; j++) {
    const d = turns[(j + index) % turns.length]
    if (game.board[ghost.pos + d] === '#') continue
    const cost = distance(ghost.pos + d, game.player.pos) * (game.power ? -1 : 1)
      + (d === -ghost.dir ? 1000 : 0)
    if (cost < bestCost) { best = d; bestCost = cost }
  }
  ghost.dir = best
  ghost.pos += best
}

// One fixed step per recorded direction. The server replays the same rules.
export function step(game: Game, input: Direction) {
  game.tick++
  const player = game.player
  const old = player.pos
  const turn = offsets[input]
  if (game.board[old + turn] !== '#') player.dir = turn
  if (game.board[old + player.dir] !== '#') player.pos += player.dir
  if (game.power) game.power--
  const tile = game.board[player.pos]
  if (tile === '.' || tile === 'o') {
    game.board[player.pos] = ' '
    game.remaining--
    game.points += tile === 'o' ? 50 : 10
    if (tile === 'o') game.power = 40
  }
  if (!game.remaining) { game.points += 500; return }
  for (const [i, ghost] of game.ghosts.entries()) {
    if (ghost.rest) { ghost.rest--; continue }
    const before = ghost.pos
    if ((game.tick + i) % 2 === 0) moveGhost(game, ghost, i)
    if (ghost.pos !== player.pos && !(before === player.pos && ghost.pos === old)) continue
    if (game.power) {
      game.points += 200
      game.ghosts[i] = { ...spawn(nests[i]), rest: 12 }
    } else {
      game.lives--
      game.player = spawn(start, -1)
      game.ghosts = nests.map(pos => spawn(pos))
      game.power = 0
      return
    }
  }
}

export function finished(game: Game) {
  return !game.lives || !game.remaining || game.tick >= course.maxTicks
}
