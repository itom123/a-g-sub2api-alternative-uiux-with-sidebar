import type { ModelCheckResult, ModelCheckWeekModel } from '@/api/modelCheck'
import { formatDateOnly } from '@/utils/format'

/** The numbers that a model is asked for: 1 to 355. */
export const NUMBERS = 355
/** Up to this width of the page its rooms stand under each other. `check.css` uses the same number. */
export const NARROW = 760
const HALF = 8
const WEIGHTS = Array.from({ length: 6 * HALF + 1 }, (_, place) => Math.exp(-((place - 3 * HALF) ** 2) / (2 * HALF * HALF)))

/**
 * How much more or less often than the mean each number came, smoothed over its neighbours: 0.5 is half as often again.
 * About three counts stand behind a number, so the raw counts would only show chance.
 */
export function shape(counts: number[]): number[] {
  const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length
  if (!mean) return counts.map(() => 0)
  return counts.map((_, at) => {
    let sum = 0, weight = 0
    WEIGHTS.forEach((share, place) => {
      const count = counts[at + place - 3 * HALF]
      if (count !== undefined) { sum += share * count; weight += share }
    })
    return sum / weight / mean - 1
  })
}

/** A share in whole per cent. Nothing is ever 0% or 100%: it is a statistical match. */
export const percent = (share: number) => share >= 0.995 ? '>99%' : share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`
export function signed(share: number) {
  const whole = Math.round(share * 100)
  return `${whole < 0 ? '−' : whole ? '+' : ''}${Math.abs(whole)}%`
}

/** A day from the server, `2027-01-05`, as the site writes days. It is read as a day here, not as midnight in London. */
export const day = (date: string) => formatDateOnly(new Date(`${date.slice(0, 10)}T00:00`))

/** The lamp beside each result in the list of runs. A word always stands with it. */
export const LAMPS: Record<ModelCheckResult, 'ok' | 'warn' | 'issue' | 'none'> = { match: 'ok', similar: 'warn', unconfirmed: 'issue', not_in_library: 'none', incomplete: 'none' }

export const unfinished = (model: ModelCheckWeekModel) => model.marks.filter(mark => mark.state === 'none').length
/** Without one answer there is no score: 0/12 would say that every answer was wrong. */
export const score = (model: ModelCheckWeekModel) => unfinished(model) < model.marks.length ? `${model.right}/${model.marks.length}` : '–'
