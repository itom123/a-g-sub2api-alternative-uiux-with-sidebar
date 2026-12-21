import { afterEach, describe, expect, it } from 'vitest'
import { rememberPeak, runwayModel, spanParts, type RunwayInputs } from '../runwayModel'

const now = new Date('2026-12-06T15:00:00')
const base: RunwayInputs = {
  balanceUsd: null, now, basis: 'auto', topUps: [], daily: [], todayUsd: null, rangeUsd: null, rangeDays: null,
  rolling30Usd: null, seenPeakUsd: null, requests60m: null, lastCallAt: null, requests30d: null, activeDays30d: null,
}
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()

describe('runwayModel', () => {
  it('measures a daily top-up user against their own day, not against 90 days', () => {
    // Tops up ¥50 (≈ $7) and spends about that on each day of use: a full wallet lasts about a day.
    const result = runwayModel({ ...base, balanceUsd: 5.25, topUps: [{ amountUsd: 7, at: ago(60 * 20) }], daily: [{ date: '2026-12-05', usd: 7 }, { date: '2026-12-04', usd: 7 }] })
    expect(result.cycleHours).toBeCloseTo(24, 5)
    expect(result.runwayHours).toBeCloseTo(18, 5)
    expect(result.fill).toBeCloseTo(0.75, 5)
    expect(result.tone).toBe('good')
    expect(result.capacitySource).toBe('topup')
  })

  it('warns and alerts on the share of the user\'s usual wallet that is left', () => {
    const input = { ...base, topUps: [{ amountUsd: 10, at: ago(600) }], daily: [{ date: '2026-12-05', usd: 24 }] }
    expect(runwayModel({ ...input, balanceUsd: 3 }).tone).toBe('warn') // 30% of the usual wallet, 3 hours left
    expect(runwayModel({ ...input, balanceUsd: 1 }).tone).toBe('crit') // 10%, an hour left
    expect(runwayModel({ ...input, balanceUsd: 0 }).tone).toBe('crit')
  })

  it('uses today\'s faster pace while the user is calling, and their habit when idle', () => {
    const input = { ...base, balanceUsd: 30, daily: [{ date: '2026-12-05', usd: 24 }], todayUsd: 45 } // habit $1/h; today $3/h by 15:00
    expect(runwayModel({ ...input, lastCallAt: ago(5) }).paceSource).toBe('session')
    expect(runwayModel({ ...input, lastCallAt: ago(5) }).paceUsdPerHour).toBeCloseTo(3, 5)
    expect(runwayModel({ ...input, lastCallAt: ago(120) }).paceSource).toBe('habit')
    expect(runwayModel({ ...input, lastCallAt: ago(120) }).runwayHours).toBeCloseTo(30, 5)
  })

  it('keeps the manual bases', () => {
    expect(runwayModel({ ...base, balanceUsd: 30, basis: 'rolling30', rolling30Usd: 720 }).runwayHours).toBeCloseTo(30, 5)
    expect(runwayModel({ ...base, balanceUsd: 30, basis: 'range', rangeUsd: 48, rangeDays: 2 }).runwayHours).toBeCloseTo(30, 5)
  })

  it('learns the usual wallet from the highest balance seen when there are no top-ups', () => {
    const result = runwayModel({ ...base, balanceUsd: 20, seenPeakUsd: 100, daily: [{ date: '2026-12-05', usd: 24 }] })
    expect(result.capacitySource).toBe('peak')
    expect(result.fill).toBeCloseTo(0.2, 5)
    expect(result.tone).toBe('warn')
  })

  it('breathes faster as spending speeds up, and stops when nothing is called', () => {
    const usual = { ...base, balanceUsd: 10, requests30d: 720, activeDays30d: 30 } // one call an hour usually
    expect(runwayModel({ ...usual, lastCallAt: ago(30) }).pulse).toBe('halted')
    expect(runwayModel({ ...usual, lastCallAt: ago(1), requests60m: 1 }).pulseSeconds).toBe(2.4)
    const fast = runwayModel({ ...usual, lastCallAt: ago(1), requests60m: 4 })
    expect(fast.pulse).toBe('surge')
    expect(fast.pulseSeconds).toBe(1.2)
    expect(runwayModel({ ...usual, lastCallAt: ago(1), requests60m: 0 }).pulseSeconds).toBe(3.6)
  })
})

describe('spanParts', () => {
  it.each([[0.4, 24, 'minutes'], [5.25, 5.3, 'hours'], [30, 30, 'hours'], [72, 3, 'days'], [5112, 213, 'days']])('says %s hours as %s %s', (hours, value, unit) => {
    expect(spanParts(hours)).toEqual({ value, unit })
  })
})

describe('rememberPeak', () => {
  afterEach(() => localStorage.clear())
  it('keeps the highest balance for 90 days and forgets it after', () => {
    expect(rememberPeak(7, 50, now)).toBe(50)
    expect(rememberPeak(7, 20, now)).toBe(50)
    expect(rememberPeak(7, 20, new Date(now.getTime() + 91 * 86_400_000))).toBe(20)
    expect(rememberPeak(null, 20, now)).toBeNull()
  })
})
