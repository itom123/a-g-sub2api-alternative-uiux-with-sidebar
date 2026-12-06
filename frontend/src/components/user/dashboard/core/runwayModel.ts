/**
 * How long the wallet lasts, measured against the user's own habits (owner, 6 December 2026: some top up for a day,
 * some for half a day of intensive work; a fixed 7-day-to-90-day bar showed them a warning all the time). The model:
 *
 *   capacity  the user's usual full wallet: the largest of the balance now, their largest top-up in 90 days and the
 *             highest balance this browser has seen in 90 days (so it learns as they use AG);
 *   pace      ledger USD per hour: their habit (spend per day they use AG, spread over the day) or, while they are
 *             calling, the faster of that and today's pace so far;
 *   cycle     how long a full wallet lasts at that pace: the length of their own bar;
 *   fill      balance ÷ capacity: how full the wallet is for them. Under 35% (or 3 hours) is a warning, under 15% (or
 *             one hour) an alert.
 *
 * All amounts are ledger USD, like every amount on the page.
 */

export interface TopUp { amountUsd: number; at: string }
export interface DaySpend { date: string; usd: number }
export type RunwayBasis = 'auto' | 'range' | 'rolling30' | 'today'
export type RunwayTone = 'good' | 'warn' | 'crit' | 'unknown'
export type PulseSpeed = 'halted' | 'slow' | 'steady' | 'fast' | 'surge'

export interface RunwayInputs {
  balanceUsd: number | null
  now: Date
  basis: RunwayBasis
  topUps: TopUp[]
  /** Daily actual spend over the last 30 days (days without use may be absent or 0). */
  daily: DaySpend[]
  todayUsd: number | null
  rangeUsd: number | null
  rangeDays: number | null
  rolling30Usd: number | null
  /** Highest balance seen in this browser within 90 days, if any. */
  seenPeakUsd: number | null
  /** Calls in the last 60 minutes and the time of the last call (activity now). */
  requests60m: number | null
  lastCallAt: string | null
  /** Calls on the last 30 days and the days with calls, for the usual calls per hour. */
  requests30d: number | null
  activeDays30d: number | null
}

export interface RunwayResult {
  paceUsdPerHour: number | null
  paceSource: 'session' | 'habit' | 'range' | 'rolling30' | 'today' | 'none'
  runwayHours: number | null
  capacityUsd: number | null
  capacitySource: 'topup' | 'peak' | 'balance' | 'none'
  cycleHours: number | null
  fill: number | null
  tone: RunwayTone
  pulse: PulseSpeed
  /** Seconds per breath for the pulse; null when halted. */
  pulseSeconds: number | null
}

export const RUNWAY_WARN = 0.35
export const RUNWAY_CRIT = 0.15
const WARN_HOURS = 3
const CRIT_HOURS = 1
const WINDOW_MS = 90 * 86_400_000
/** No call for this long: the wallet is at rest and the pulse stops. */
const IDLE_MS = 10 * 60_000
/** Calls within this long count as "using AG now" for the pace. */
const ACTIVE_MS = 30 * 60_000

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)

function habitPerHour(daily: DaySpend[], rolling30Usd: number | null, activeDays: number | null): number | null {
  const spent = daily.filter((day) => finite(day.usd) && day.usd > 0)
  if (spent.length) return spent.reduce((sum, day) => sum + day.usd, 0) / spent.length / 24
  if (finite(rolling30Usd) && rolling30Usd > 0 && finite(activeDays) && activeDays > 0) return rolling30Usd / activeDays / 24
  return null
}

function hoursIntoToday(now: Date): number {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return Math.max(1, (now.getTime() - start.getTime()) / 3_600_000)
}

export function runwayModel(input: RunwayInputs): RunwayResult {
  const { now } = input
  const lastCall = input.lastCallAt ? new Date(input.lastCallAt).getTime() : NaN
  const sinceCall = Number.isFinite(lastCall) ? now.getTime() - lastCall : Infinity
  const habit = habitPerHour(input.daily, input.rolling30Usd, input.activeDays30d)
  const today = finite(input.todayUsd) && input.todayUsd > 0 ? input.todayUsd / hoursIntoToday(now) : null

  let pace: number | null = null
  let paceSource: RunwayResult['paceSource'] = 'none'
  if (input.basis === 'auto') {
    if (sinceCall <= ACTIVE_MS && today !== null && (habit === null || today > habit)) { pace = today; paceSource = 'session' }
    else if (habit !== null) { pace = habit; paceSource = 'habit' }
    else if (today !== null) { pace = today; paceSource = 'session' }
  } else if (input.basis === 'range') {
    if (finite(input.rangeUsd) && finite(input.rangeDays) && input.rangeDays > 0) { pace = input.rangeUsd / input.rangeDays / 24; paceSource = 'range' }
  } else if (input.basis === 'rolling30') {
    if (finite(input.rolling30Usd)) { pace = input.rolling30Usd / 30 / 24; paceSource = 'rolling30' }
  } else if (finite(input.todayUsd)) {
    pace = input.todayUsd / 24
    paceSource = 'today'
  }

  const cutoff = now.getTime() - WINDOW_MS
  const recentTopUps = input.topUps.filter((topUp) => finite(topUp.amountUsd) && topUp.amountUsd > 0 && new Date(topUp.at).getTime() >= cutoff)
  const largestTopUp = recentTopUps.reduce((max, topUp) => Math.max(max, topUp.amountUsd), 0)
  const balance = finite(input.balanceUsd) ? Math.max(0, input.balanceUsd) : null
  const peak = finite(input.seenPeakUsd) ? input.seenPeakUsd : 0
  let capacity: number | null = null
  let capacitySource: RunwayResult['capacitySource'] = 'none'
  if (balance !== null) {
    capacity = Math.max(balance, largestTopUp, peak)
    capacitySource = capacity === balance && balance >= largestTopUp && balance >= peak ? 'balance' : largestTopUp >= peak ? 'topup' : 'peak'
    if (capacity <= 0) { capacity = null; capacitySource = 'none' }
  }

  const runwayHours = balance === null ? null : balance === 0 ? 0 : pace !== null && pace > 0 ? balance / pace : null
  const cycleHours = capacity !== null && pace !== null && pace > 0 ? capacity / pace : null
  const fill = balance !== null && capacity !== null ? Math.min(1, balance / capacity) : balance === 0 ? 0 : null

  let tone: RunwayTone = 'unknown'
  if (balance === 0) tone = 'crit'
  else if (runwayHours !== null && fill !== null) {
    if (fill < RUNWAY_CRIT || runwayHours < CRIT_HOURS) tone = 'crit'
    else if (fill < RUNWAY_WARN || runwayHours < WARN_HOURS) tone = 'warn'
    else tone = 'good'
  }

  const { speed: pulse, seconds: pulseSeconds } = spendPulse(input)
  return { paceUsdPerHour: pace, paceSource, runwayHours, capacityUsd: capacity, capacitySource, cycleHours, fill, tone, pulse, pulseSeconds }
}

export type PulseInputs = Pick<RunwayInputs, 'now' | 'lastCallAt' | 'requests60m' | 'requests30d' | 'activeDays30d'>

/**
 * How fast the account is spending right now, for the breathing pulse beside the wallet and each subscription: calls in
 * the last hour against the user's usual calls per hour on a day of use. No call for ten minutes and it stops.
 */
export function spendPulse(input: PulseInputs): { speed: PulseSpeed; seconds: number | null } {
  const lastCall = input.lastCallAt ? new Date(input.lastCallAt).getTime() : NaN
  const sinceCall = Number.isFinite(lastCall) ? input.now.getTime() - lastCall : Infinity
  if (sinceCall > IDLE_MS) return { speed: 'halted', seconds: null }
  const usualPerHour = finite(input.requests30d) && finite(input.activeDays30d) && input.activeDays30d > 0 ? input.requests30d / input.activeDays30d / 24 : null
  const recent = finite(input.requests60m) ? input.requests60m : null
  const ratio = recent !== null && usualPerHour !== null && usualPerHour > 0 ? recent / usualPerHour : 1
  const speed: PulseSpeed = ratio >= 3 ? 'surge' : ratio >= 1.5 ? 'fast' : ratio >= 0.5 ? 'steady' : 'slow'
  // 2.4 s a breath at the usual pace, quicker as the pace rises (never faster than 0.6 s, never slower than 3.6 s).
  return { speed, seconds: Math.round(Math.min(3.6, Math.max(0.6, 2.4 / Math.sqrt(Math.max(ratio, 0.25)))) * 10) / 10 }
}

/** A duration in the unit a person would say: minutes under an hour, hours under two days, then days. */
export function spanParts(hours: number): { value: number; unit: 'minutes' | 'hours' | 'days' } {
  if (hours < 1) return { value: Math.max(1, Math.round(hours * 60)), unit: 'minutes' }
  if (hours < 48) return { value: hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours), unit: 'hours' }
  const days = hours / 24
  return { value: days < 10 ? Math.round(days * 10) / 10 : Math.round(days), unit: 'days' }
}

const PEAK_KEY = 'ag.wallet.peak'
/** The highest balance this browser has seen for the user within 90 days, updated with the balance now. */
export function rememberPeak(userId: number | null | undefined, balanceUsd: number | null, now = new Date()): number | null {
  if (userId == null) return null
  const key = `${PEAK_KEY}:${userId}`
  let stored: { usd: number; at: string } | null = null
  try {
    const raw = localStorage.getItem(key)
    stored = raw ? JSON.parse(raw) : null
  } catch { stored = null }
  const fresh = stored && finite(stored.usd) && now.getTime() - new Date(stored.at).getTime() < WINDOW_MS ? stored : null
  const current = finite(balanceUsd) ? balanceUsd : null
  const next = current !== null && (!fresh || current >= fresh.usd) ? { usd: current, at: now.toISOString() } : fresh
  try { if (next && next !== fresh) localStorage.setItem(key, JSON.stringify(next)) } catch { /* private mode: no memory */ }
  return next?.usd ?? null
}
