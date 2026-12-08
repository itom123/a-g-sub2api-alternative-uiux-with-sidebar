/** Construction is earned by usage; ordinary production runs on a separate, bounded real clock. */
export const CONSTRUCTION_STEP_MINUTES = 1 / 12 // the official decides once every five game seconds
export const OPERATION_REAL_HOUR_MS = 3_600_000 // one game minute of ordinary work per real hour
export const OPERATION_CATCH_UP_MS = 3 * 24 * OPERATION_REAL_HOUR_MS

const positive = (x: unknown): number => typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0
const wholeSteps = (minutes: number) => Math.floor(minutes / CONSTRUCTION_STEP_MINUTES + 1e-9)

/**
 * Keep sub-step construction credit in the save. A sequence of small increments must neither lose
 * its fractions nor receive a free five-second decision for every request. Larger unfinished work
 * remains in target - growth, as in old saves, so catch-up progress retains its meaning.
 */
export const constructionPlan = (growth: number, target: number, remainder: unknown, budget: number, raisingMinutes = 0) => {
  const credited = positive(growth)
  const pending = Math.min(credited, CONSTRUCTION_STEP_MINUTES, positive(remainder))
  const applied = credited - pending
  const earned = Math.max(credited, positive(target))
  const available = Math.max(0, earned - applied)
  const minutes = wholeSteps(Math.min(positive(budget), Math.max(available, positive(raisingMinutes)))) * CONSTRUCTION_STEP_MINUTES
  const built = Math.min(earned, applied + minutes)
  const left = Math.max(0, earned - built)
  return left < CONSTRUCTION_STEP_MINUTES - 1e-9
    ? { minutes, growth: earned, pending: left }
    : { minutes, growth: built, pending: 0 }
}

export interface OperationClock {
  readonly version: 1
  /** Real time through which ordinary work was settled, in milliseconds. */
  readonly through: number
  readonly minutes: number
  /** Long offline gaps beyond the bounded catch-up window are recorded, never silently replayed. */
  readonly skippedRealMs: number
}

/** A saved cursor makes retries and differently divided calls settle the same elapsed time once. */
export const operationPlan = (previous: Partial<OperationClock> | undefined, legacySavedAt: unknown,
  now: number, budget: number, hungry: boolean, founding: boolean) => {
  const at = positive(now)
  const prior = positive(previous?.through) || Math.min(at, positive(legacySavedAt)) || at
  const total = positive(previous?.minutes)
  const skipped = positive(previous?.skippedRealMs)
  if (!at || founding || hungry || prior > at) return {
    minutes: 0, start: Math.max(at, prior), pending: false,
    clock: { version: 1 as const, through: Math.max(at, prior), minutes: total, skippedRealMs: skipped }
  }
  const start = Math.max(prior, at - OPERATION_CATCH_UP_MS)
  const available = (at - start) / OPERATION_REAL_HOUR_MS
  const minutes = wholeSteps(Math.min(available, positive(budget))) * CONSTRUCTION_STEP_MINUTES
  const through = start + minutes * OPERATION_REAL_HOUR_MS
  return {
    minutes, start, pending: at - through >= OPERATION_REAL_HOUR_MS * CONSTRUCTION_STEP_MINUTES - 1e-3,
    clock: { version: 1 as const, through, minutes: total + minutes, skippedRealMs: skipped + start - prior }
  }
}
