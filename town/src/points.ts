/**
 * The town's own unit: points a customer earns each day they use AG. Using AG is what grows a town,
 * so the unit counts using it first, and how much only with diminishing returns, half by tokens and
 * half by spend, so neither money nor a cheap model's flood of tokens decides a town.
 *
 *   points(day) = A + S·ln(1 + spend/S₀) + W·ln(1 + work/W₀)      on any day with use; 0 otherwise
 *
 * - A: any day of use, free models included, earns ACTIVE_DAY_POINTS.
 * - work = input + 4·output + 1.25·cache writes + 0.1·cache reads: tokens weighted by the usual price
 *   ratios between kinds of token, but not by any model's price level, so a token counts alike on a
 *   cheap model and a dear one.
 * - S₀ and W₀ are a typical day of AG use (production's medians per active customer-day, Dec 2026:
 *   ¥15.75 and 4.6 M of work). A typical day earns A + (S + W)·ln 2 ≈ 20 points; ten times the
 *   spend and the tokens earns 2.8 times that, a hundred times 4.7 times; a tiny day still earns A.
 *
 * A day's points are worked out from the whole day's use, so spreading use over many days earns more
 * than the same use in one: coming back is what counts. AG's Go service has the same function,
 * checked against the samples `describe` publishes.
 */

/** Points for any day with use, however small. */
export const ACTIVE_DAY_POINTS = 6
/** Points for each e-fold of spend over the reference (×e^1 spend: +10 points). */
export const SPEND_POINTS = 10
/** Points for each e-fold of token work over the reference. */
export const WORK_POINTS = 10
/** A typical day's spend, in yuan. */
export const REFERENCE_CNY = 15
/** A typical day's token work. */
export const REFERENCE_WORK = 5_000_000
/** Weights of each kind of token in a day's work. */
export const WORK_WEIGHTS = { input: 1, output: 4, cacheWrite: 1.25, cacheRead: 0.1 } as const
/** What a typical day earns. */
export const TYPICAL_DAY_POINTS = ACTIVE_DAY_POINTS + (SPEND_POINTS + WORK_POINTS) * Math.LN2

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
  return ACTIVE_DAY_POINTS + SPEND_POINTS * Math.log1p(cny / REFERENCE_CNY) + WORK_POINTS * Math.log1p(work / REFERENCE_WORK)
}
