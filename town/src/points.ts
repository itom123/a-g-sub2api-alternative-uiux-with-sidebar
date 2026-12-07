/**
 * Usage-led development: 6 per active day plus 40 per reference spend and weighted token work.
 * The volume component is linear, so concentrating the same work does not lose rewards.
 * The small presence grant is retained for compatibility; free models earn work credit too.
 * Work = input + 4*output + 1.25*cache writes + 0.1*cache reads.
 * Re-evaluation from the permanent daily ledger never lowers the previous logarithmic reward.
 * Go uses the same law, checked against the samples published by describe.
 */

/** Points for any day with use, however small. */
export const ACTIVE_DAY_POINTS = 6
/** Points for each reference spend. */
export const SPEND_POINTS = 40
/** Points for each reference amount of weighted token work. */
export const WORK_POINTS = 40
/** A typical day's spend, in yuan. */
export const REFERENCE_CNY = 15
/** A typical day's token work. */
export const REFERENCE_WORK = 5_000_000
/** Weights of each kind of token in a day's work. */
export const WORK_WEIGHTS = { input: 1, output: 4, cacheWrite: 1.25, cacheRead: 0.1 } as const
/** What a typical day earns. */
export const TYPICAL_DAY_POINTS = ACTIVE_DAY_POINTS + SPEND_POINTS + WORK_POINTS

/** One day of a customer's use, as the ledger keeps it. */
export interface DayUse {
  readonly requests: number
  readonly cny: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheWriteTokens: number
  readonly cacheReadTokens: number
}

const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)

/** A day's token work. */
export const workOf = (u: DayUse): number =>
  WORK_WEIGHTS.input * clean(u.inputTokens) + WORK_WEIGHTS.output * clean(u.outputTokens) + WORK_WEIGHTS.cacheWrite * clean(u.cacheWriteTokens) + WORK_WEIGHTS.cacheRead * clean(u.cacheReadTokens)

/** A day's points (0 for a day without use). */
export const pointsOf = (u: DayUse): number => {
  const work = workOf(u)
  const cny = clean(u.cny)
  if (clean(u.requests) === 0 && cny === 0 && work === 0) return 0
  return ACTIVE_DAY_POINTS + SPEND_POINTS * (cny / REFERENCE_CNY) + WORK_POINTS * (work / REFERENCE_WORK)
}
