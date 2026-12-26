/**
 * The page as a sheet of letters: one cell is one sign, four bytes (sign, weight, ink, and one that is free). The graphics card
 * turns it into a sharp picture (painter.ts).
 */
export const INK = { ink: 0, line: 1 } as const
export const code = (sign: string) => sign.charCodeAt(0) - 32

/** The height of a cell that is a whole number of dots on this screen, as its width is (painter.ts): otherwise the sheet slides away from the page, row by row. */
export function tallness(cw: number, sharpness: number) {
  const dots = Math.max(3, Math.round(cw * sharpness))
  return (Math.max(5, Math.round(dots * 1.75)) * cw) / dots
}

const SIZE = 128
const TABLE = (() => {
  // A fixed seed: the same lines on every visit.
  let state = 20261226
  return Float32Array.from({ length: SIZE * SIZE }, () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  })
})()
/** The same number for the same question, 0 to 1. */
export const pick = (a: number, b = 0) => TABLE[(((b * 57 + 13) & 127) << 7) | ((a + b * 31) & 127)]!

/** Smooth noise, 0 to 1. */
export function noise(x: number, y: number) {
  const [left, top] = [Math.floor(x), Math.floor(y)]
  let [u, v] = [x - left, y - top]
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  const [row, below] = [(top & 127) << 7, ((top + 1) & 127) << 7]
  const [col, right] = [left & 127, (left + 1) & 127]
  const a = TABLE[row | col]!
  const c = TABLE[below | col]!
  const upper = a + (TABLE[row | right]! - a) * u
  return upper + (c + (TABLE[below | right]! - c) * u - upper) * v
}

/** How much of the picture is left behind the words of the IP check, and how wide its edge is, in CSS pixels. */
const QUIET = 0.22
const AIR = 34

export interface Room { left: number; right: number; top: number; bottom: number }

export class Grid {
  cols = 0
  rows = 0
  /** One cell, in CSS pixels. */
  cw = 8
  ch = 14
  /** Where the first cell begins, so that the axis of the page is a line between two cells. */
  ox = 0
  data = new Uint8Array(0)

  resize(width: number, height: number, cw: number, ch: number) {
    this.cw = cw
    this.ch = ch
    this.cols = 2 * Math.ceil(width / 2 / cw)
    this.rows = Math.ceil(height / ch)
    this.ox = width / 2 - (this.cols / 2) * cw
    this.data = new Uint8Array(this.cols * this.rows * 4)
  }
  clear() { this.data.fill(0) }
  x(col: number) { return this.ox + (col + 0.5) * this.cw }
  y(row: number) { return (row + 0.5) * this.ch }

  put(col: number, row: number, sign: number, weight: number, ink = 0) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return
    const at = (row * this.cols + col) * 4
    this.data[at] = sign
    this.data[at + 1] = weight <= 0 ? 0 : weight >= 1 ? 255 : weight * 255
    this.data[at + 2] = ink
  }
  /** Every cell whose middle lies in a rectangle. */
  each(left: number, top: number, right: number, bottom: number, draw: (col: number, row: number, x: number, y: number) => void) {
    const [c0, c1] = [Math.max(0, Math.ceil((left - this.ox) / this.cw - 0.5)), Math.min(this.cols - 1, Math.ceil((right - this.ox) / this.cw - 0.5) - 1)]
    const [r0, r1] = [Math.max(0, Math.ceil(top / this.ch - 0.5)), Math.min(this.rows - 1, Math.ceil(bottom / this.ch - 0.5) - 1)]
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) draw(col, row, this.x(col), this.y(row))
  }
  /** Behind the IP check the picture is only a breath, and it comes back softly around it. */
  hush(room: Room) {
    const [left, right, top, bottom] = [room.left - AIR, room.right + AIR, room.top - AIR, room.bottom + AIR]
    this.each(left, top, right, bottom, (col, row, x, y) => {
      const away = Math.max(room.left - x, x - room.right, room.top - y, y - room.bottom)
      const back = Math.min(1, Math.max(0, (away + AIR) / (2 * AIR)))
      this.data[(row * this.cols + col) * 4 + 1]! *= QUIET + (1 - QUIET) * back * back * (3 - 2 * back)
    })
  }
}
