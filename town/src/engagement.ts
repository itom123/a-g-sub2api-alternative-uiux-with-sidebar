import { ACTIVE_DAY_POINTS, pointsOf, type DayUse } from "./points.ts"

/** Contribution excludes the compatibility presence grant, top-ups, aid and treasury. */
export const ENGAGEMENT_RULES = {
  weekPoints: 560, recentWeeks: 12, volumeDays: 30,
  commitmentWeeks: [2, 4, 8, 12],
  establishedVolume: 1200, establishedWeeks: 2, establishedHomes: 84, establishedWorkplaces: 12,
  prosperousVolume: 4800, prosperousWeeks: 4, prosperousTenure: 28,
  prosperousHomes: 160, prosperousWorkplaces: 24,
} as const

export interface Engagement {
  readonly contribution30: number
  readonly qualifyingWeeks: number
  readonly lifetimeWeeks: number
  readonly commitment: number
  readonly tenureDays: number
}
export const engagementOf = (ledger: ReadonlyArray<{ readonly day: number; readonly use: DayUse }>, today: number): Engagement => {
  const daily = new Map<number, { -readonly [K in keyof DayUse]: number }>()
  for (const { day, use } of ledger) {
    if (!Number.isInteger(day) || day > today) continue
    const previous = daily.get(day) ?? { requests: 0, cny: 0, inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 }
    for (const key of Object.keys(previous) as Array<keyof DayUse>) {
      const value = use[key]
      previous[key] += Number.isFinite(value) && value > 0 ? value : 0
    }
    daily.set(day, previous)
  }
  const weeks = new Map<number, { points: number; first: number; last: number }>()
  const currentWeek = Math.floor((today + 3) / 7) // Monday in the caller's Shanghai day numbers.
  let contribution30 = 0
  for (const [day, use] of daily) {
    const contribution = Math.max(0, pointsOf(use) - (pointsOf(use) > 0 ? ACTIVE_DAY_POINTS : 0))
    if (day > today - ENGAGEMENT_RULES.volumeDays) contribution30 += contribution
    if (contribution <= 0) continue
    const week = Math.floor((day + 3) / 7)
    const row = weeks.get(week) ?? { points: 0, first: day, last: day }
    row.points += contribution; row.first = Math.min(row.first, day); row.last = Math.max(row.last, day)
    weeks.set(week, row)
  }
  const qualified = [...weeks.entries()].filter(([, row]) => row.points + 1e-9 >= ENGAGEMENT_RULES.weekPoints)
  const first = qualified.length ? Math.min(...qualified.map(([, row]) => row.first)) : today + 1
  const last = qualified.length ? Math.max(...qualified.map(([, row]) => row.last)) : today
  const span = Math.max(0, last - first + 1)
  const commitment = ENGAGEMENT_RULES.commitmentWeeks.filter(count => qualified.length >= count && span >= (count - 1) * 7 + 1).length
  return { contribution30, qualifyingWeeks: qualified.filter(([week]) => week > currentWeek - ENGAGEMENT_RULES.recentWeeks).length,
    lifetimeWeeks: qualified.length, commitment, tenureDays: Math.max(0, today - first + 1) }
}
