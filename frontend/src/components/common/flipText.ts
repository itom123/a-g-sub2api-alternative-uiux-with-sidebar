/** One character of a FlipText figure. `from` is the character it flips away from, or null when it does not flip. */
export interface FlipCell {
  key: string
  char: string
  from: string | null
  delay: number
}

/** Both halves together; short enough to read as a tick, long enough to be seen. */
export const FLIP_DURATION_MS = 280
/** Changed characters start one after another from the right, like a board settling. */
export const FLIP_STAGGER_MS = 28
const MAX_STAGGERED = 6

/**
 * Lines the old and new text up from the right (units stay over units as figures grow) and marks the characters that
 * changed. A character with nothing before it (the figure grew) simply appears; only replaced characters flip.
 */
export function flipCells(previous: string, next: string, animate: boolean): FlipCell[] {
  const cells: FlipCell[] = []
  const chars = Array.from(next)
  const before = Array.from(previous)
  let order = 0
  for (let fromRight = 0; fromRight < chars.length; fromRight++) {
    const char = chars[chars.length - 1 - fromRight]!
    const old = before[before.length - 1 - fromRight]
    const flips = animate && old !== undefined && old !== char && char.trim() !== '' && old.trim() !== ''
    cells.unshift({
      key: `r${fromRight}`,
      char,
      from: flips ? old! : null,
      delay: flips ? Math.min(order++, MAX_STAGGERED) * FLIP_STAGGER_MS : 0,
    })
  }
  return cells
}
