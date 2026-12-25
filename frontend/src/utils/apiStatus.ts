import type { StatusCell } from '@/components/user/monitor/statusCells'

/** The API entries a signed-in reader may see; US and NL never stand together: one of them is the active one. */
export const ENTRIES = ['US', 'NL', 'SG', 'JP'] as const
export type Entry = typeof ENTRIES[number]
const STATES = ['pass', 'part', 'fail', 'unknown'] as const
export type RoundState = typeof STATES[number]

/** One slot of five minutes. How it went, and never from how many places it was asked (owner, 25 December 2026). */
export interface Round { at: number; state: RoundState; ms?: number }
export interface ApiSample { checked_at: number; rounds: Partial<Record<Entry, Round[]>> }
/** One entry as the sidebar and the landing page show it. */
export interface EntryRow { id: Entry; state: RoundState; rounds: Round[]; cells: StatusCell[]; label: string }

export const ROUNDS = 12
/** Two rounds, and the time to collect them (user_api_status.go). */
export const MAX_AGE_MS = 720_000

/** The place of the last round that was checked, unless it is older than the one before the newest: a slot that has just
 *  begun has no answer yet, and its row should not lose its word every five minutes. */
export function latest(rounds: Round[]): number {
  const last = rounds.length - 1
  return rounds[last]?.state === 'unknown' && rounds[last - 1] && rounds[last - 1]!.state !== 'unknown' ? last - 1 : last
}

export function validSample(sample: ApiSample | null | undefined, now: number): sample is ApiSample {
  const rows = sample?.rounds
  if (!sample || !Number.isSafeInteger(sample.checked_at) || !rows || !rows.SG || !rows.JP || (rows.US && rows.NL)) return false
  const age = now - sample.checked_at * 1000
  return age >= -30_000 && age < MAX_AGE_MS && Object.entries(rows).every(([code, row]) =>
    ENTRIES.some((id) => id === code) && Array.isArray(row) && row.length === ROUNDS &&
    row.every((round) => Number.isSafeInteger(round?.at) && STATES.includes(round.state)))
}

type Translate = (key: string, values?: Record<string, unknown>) => string
export const clock = (seconds: number) => new Date(seconds * 1000).toTimeString().slice(0, 8)

/** How a round went, and how long the answer took. */
export function howItWent(round: Round | undefined, t: Translate): string[] {
  const state = round?.state ?? 'unknown'
  return [t(`nav.apiStatus.how.${state}`), ...(round?.ms && state !== 'unknown' ? [t('nav.apiStatus.took', { ms: round.ms })] : [])]
}

export const noRounds = (): Round[] => Array.from({ length: ROUNDS }, () => ({ at: 0, state: 'unknown' as const }))
