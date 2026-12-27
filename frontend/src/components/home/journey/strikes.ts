import { place } from '../earth/sun'
import { STAY, type Strike } from '../earth'
import { ROUND, stand, STEP } from './belt'

/**
 * What falls from the sky on the visitor's earth: four strikes in a round, each in the moment between two slogans and far out in the
 * open sea. A fixed plan, the same for everybody (owner: full incognito): no strike stands for a request, a customer or a server, and
 * none comes near a coast or a city, so nobody can read one from it.
 */
interface Plan { /** Which gap between the slogans. */ gap: number; /** How far from the middle it comes down, in degrees; the east is positive. */ away: number; lat: number; stage: 1 | 2 | 3; life: number }
/** They stand near the rim, where the plume is seen from the side against the dark, and in pairs left and right of the axis. */
export const PLAN: Plan[] = [
  { gap: 1, away: 60, lat: -36, stage: 2, life: 8.5 },
  { gap: 3, away: -66, lat: 43, stage: 3, life: 8.6 },
  { gap: 5, away: 56, lat: 40, stage: 2, life: 8.5 },
  { gap: 6, away: -58, lat: -36, stage: 1, life: 7 },
]
export const STRIKES = PLAN.map(({ gap, away, lat, stage, life }) => {
  const when = gap * STEP
  const lon = ((((stand(when).lon + away + 180) % 360) + 360) % 360) - 180
  return { when, lat, lon, stage, life, at: place(lat, lon), seed: gap * 7.3 }
})

/** Those that fall or are still to be seen at a moment of the round. */
export function strikes(at: number): Strike[] {
  return STRIKES.flatMap(({ when, at: spot, stage, life, seed }) => {
    const age = ((((at - when + 1.2) % ROUND) + ROUND) % ROUND) - 1.2
    return age < life + STAY ? [{ at: spot, stage, life, seed, age }] : []
  })
}
