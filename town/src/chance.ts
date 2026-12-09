/**
 * The engine's own chance: a number in [0, 1) from whole numbers (a seed, a day, a place, a purpose),
 * so the same question always gets the same answer and AG's Go service can ask it too
 * (`backend/internal/town/chance.go` does the same 32-bit arithmetic, checked against samples in
 * describe.json). Inkline's own random numbers live in the save and are never touched by this.
 */

/** One 32-bit mixing step (a xor-multiply, then murmur3's finaliser). */
export const mix = (h: number, v: number): number => {
  let x = (Math.imul((h ^ v) >>> 0, 0x9e3779b1) + 0x7f4a7c15) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}

/** A number in [0, 1) from whole numbers (each taken modulo 2^32). */
export const chance = (...parts: ReadonlyArray<number>): number => {
  let h = 0x2545f491
  for (const p of parts) h = mix(h, Math.trunc(p) | 0)
  return h / 4294967296
}

/** Purposes, so two questions about the same day never share an answer. */
export const PURPOSE = {
  sky: 1,
  keep: 2,
  disaster: 3,
  severity: 4,
  temperament: 5,
  strike: 6,
  notice: 7,
  slip: 8,
  /** The county's campaign waves (运动) and the town's events (事件), `events.ts`. */
  wave: 9,
  event: 10
} as const

/** A sequence of chances for one purpose, for the engine's choices within a call. */
export const draws = (...parts: ReadonlyArray<number>) => {
  let n = 0
  return () => chance(...parts, n++)
}
