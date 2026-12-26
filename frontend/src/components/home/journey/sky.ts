import { clamp, type View } from './view'
import { code, type Grid, INK, noise, pick } from './grid'

/** How many frames share the work of one new drawing of the lines. */
const SHARES = 8

/** Lines of equal height like on a weather map, very quiet: the page is never plain white or plain black. */
export function createAir() {
  let [field, coming, kept] = [new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)]
  let size = ''
  let next = 0
  let drift = 0
  let version = 0

  function measure(grid: Grid, view: View, from: number, to: number) {
    const scale = 1 / Math.max(120, Math.min(view.width, 1500) * 0.13)
    const { cols } = grid
    for (let row = from; row < to; row++) for (let col = 0; col < cols / 2; col++) {
      const [x, y] = [(view.cx - grid.x(col)) * scale, grid.y(row) * scale]
      // Twins on both sides of the axis.
      coming[row * cols + col] = coming[row * cols + cols - 1 - col] = (noise(x + drift * 0.05 + 9, y + 30 - drift * 0.035) * 0.75 + noise(x * 2.3 + 60, y * 2.3 + drift * 0.06) * 0.25) * 15
    }
  }
  function trace({ cols, rows }: Grid) {
    [field, coming] = [coming, field]
    kept.fill(0)
    for (let row = 0; row < rows - 1; row++) for (let col = 0; col < cols - 1; col++) {
      const at = row * cols + col
      const here = field[at]!
      const [beside, under] = [field[at + 1]!, field[at + cols]!]
      if (beside !== here) kept[at] = under === here ? code('|') : code(beside > here === under > here ? '/' : '\\')
      else if (under !== here) kept[at] = code(here % 5 === 0 ? '=' : '-')
      else if (pick(col, row) > 0.994) kept[at] = code('+')
    }
    version++
  }

  return {
    /** A share of the next drawing. Answers with the number of the drawing that is there now. */
    step(grid: Grid, view: View, time: number) {
      const now = `${grid.cols}:${grid.rows}:${view.width}`
      if (now !== size) {
        size = now
        next = 0
        drift = time;
        [field, coming, kept] = [0, 1, 2].map(() => new Uint8Array(grid.cols * grid.rows)) as [typeof field, typeof coming, typeof kept]
        measure(grid, view, 0, grid.rows)
        trace(grid)
        return version
      }
      if (time === drift && !next) return version
      if (!next) drift = time
      const end = Math.min(grid.rows, next + Math.ceil(grid.rows / SHARES))
      measure(grid, view, next, end)
      next = end
      if (next === grid.rows) { trace(grid); next = 0 }
      return version
    },
    draw(grid: Grid, view: View) {
      // The earth and its ring stay free.
      const inner = view.radius * 1.22
      for (let row = 0; row < grid.rows; row++) for (let col = 0; col < grid.cols; col++) {
        const sign = kept[row * grid.cols + col]!
        if (!sign) continue
        const [x, y] = [grid.x(col) - view.cx, grid.y(row) - view.cy]
        const away = Math.sqrt(x * x + y * y) - inner
        if (away < 0) continue
        const strong = field[row * grid.cols + col]! % 5 === 0
        grid.put(col, row, sign, (strong ? 0.34 : 0.2) * clamp(0.35 + away / (view.width * 0.24)), strong ? INK.line : INK.ink)
      }
    },
  }
}
