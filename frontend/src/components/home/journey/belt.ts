import { between, clamp, ease } from './view'

/** The slogans, in their order; the words are in the language files under home.journey. */
export const WORDS = ['pure', 'home', 'steady', 'private', 'latest', 'credit', 'start'] as const
export type WordKey = (typeof WORDS)[number]

/**
 * The slogans of the landing page (owner, 26 December 2026: on the earth, in its own perspective, and they flash up in ASCII and
 * vanish). Each one is printed on the ground at a place of its own and turns with the earth. It comes out of a storm of signs as it
 * nears the middle and falls back into one as it leaves. One turn of the earth is one round, so it closes without a seam.
 */
/** Seconds from one slogan to the next. */
export const STEP = 5.8
export const ROUND = WORDS.length * STEP
/** Degrees a second. */
export const PACE = 360 / ROUND
/** The parallel the slogans are printed along, and the one the reader looks at. */
export const BELT = 6
export const LEAN = 14
/** When the first slogan stands in the middle, and how long before and after that it is there. */
export const FACING = 2.9
export const HALF = 2.6

export interface Print {
  key: WordKey
  /** Degrees from the middle; the east is positive. */
  away: number
  /** How thick the storm of signs is, and how much of the words and of the small line is there, 0 to 1. */
  storm: number
  shown: number
  told: number
  /** How much the words tear, 0 to 1. */
  tear: number
}

/** The slogan that is there now. Between two of them the earth is alone for a moment. */
export function print(at: number): Print | undefined {
  const i = Math.floor((at - FACING + STEP / 2) / STEP)
  const from = at - FACING - i * STEP
  const [t, left] = [from + HALF, HALF - from]
  if (t <= 0 || left <= 0) return undefined
  // One short slip while it stands there: it is a signal, not a sign.
  const flaw = from > 0.7 && from < 0.82 ? 0.4 : 0
  return {
    key: WORDS[((i % WORDS.length) + WORDS.length) % WORDS.length]!, away: from * PACE,
    storm: between(t, 0, 0.2) * (1 - between(t, 0.35, 0.95)) + between(-left, -0.75, -0.5) * (1 - between(-left, -0.4, 0)),
    shown: Math.min(clamp((t - 0.25) / 0.6), clamp((left - 0.2) / 0.45)),
    told: Math.min(clamp((t - 0.6) / 0.55), clamp((left - 0.3) / 0.4)),
    tear: Math.max(flaw, t < 1.2 ? 1 - ease((t - 0.55) / 0.55) : 0, left < 0.8 ? 1 - ease((left - 0.4) / 0.35) : 0),
  }
}

/** How the earth stands: one turn in a round. */
export const stand = (at: number) => ({ lon: 60 - at * PACE, lat: LEAN })
