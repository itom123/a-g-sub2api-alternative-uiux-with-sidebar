import type { UserUsageTrendPoint } from '@/types'

/**
 * Data rules for the multi-user activity chart on the admin dashboard (DESIGN.md, "Charts with many series").
 * Up to 24 users share one chart, so colour cannot carry identity alone: the four users with the largest totals
 * take the four series inks, everyone else is a grey context line, and the ranked list beside the chart names
 * every user with their total. The tooltip lists the largest values at the hovered time and folds the rest.
 */
export type UserTrendMetric = 'tokens' | 'actual_cost'

/** Users that get a series ink; the rest are context lines. */
export const SERIES_SLOTS = 4
/** Rows a tooltip lists before folding the remaining users into one line. */
export const TOOLTIP_ROWS = 8

export interface UserSeries {
  id: number
  name: string
  /** One value per chart label, 0 where the user had no activity. */
  values: number[]
  total: number
  /** 0-3 for a series ink, null for a grey context line. Fixed when the data loads, so hiding a user never repaints others. */
  slot: number | null
}

type NamedPoint = Pick<UserUsageTrendPoint, 'user_id' | 'username' | 'email'>

export function userDisplayName(point: NamedPoint, fallback: (id: number) => string): string {
  return point.username?.trim() || point.email?.trim() || fallback(point.user_id)
}

function metricValue(point: UserUsageTrendPoint, metric: UserTrendMetric): number {
  const value = Number(metric === 'tokens' ? point.tokens : point.actual_cost)
  return Number.isFinite(value) ? value : 0
}

/** Groups points by user id (never by name, which can repeat), aligns them to the labels and ranks users by total. */
export function buildUserSeries(
  points: UserUsageTrendPoint[],
  labels: string[],
  metric: UserTrendMetric,
  fallback: (id: number) => string,
): UserSeries[] {
  const groups = new Map<number, { name: string; data: Map<string, number> }>()
  for (const point of points) {
    let group = groups.get(point.user_id)
    if (!group) {
      group = { name: userDisplayName(point, fallback), data: new Map() }
      groups.set(point.user_id, group)
    }
    group.data.set(point.date, (group.data.get(point.date) ?? 0) + metricValue(point, metric))
  }
  const axis = labels.length ? labels : [...new Set(points.map((point) => point.date))].sort()
  const series: UserSeries[] = [...groups].map(([id, group]) => {
    const values = axis.map((label) => group.data.get(label) ?? 0)
    return { id, name: group.name, values, total: values.reduce((sum, value) => sum + value, 0), slot: null }
  })
  series.sort((a, b) => b.total - a.total || a.id - b.id)
  series.forEach((item, index) => {
    item.slot = index < SERIES_SLOTS ? index : null
  })
  return series
}

export interface TooltipSplit {
  /** Values at or above the cut are listed; 0 and below never are. */
  cut: number
  restCount: number
  restTotal: number
}

/** Which values one tooltip lists: the largest `rows` non-zero values (ties included); the rest fold into one line. */
export function splitTooltip(values: number[], rows = TOOLTIP_ROWS): TooltipSplit {
  const positive = values.filter((value) => value > 0).sort((a, b) => b - a)
  if (positive.length <= rows) return { cut: positive.at(-1) ?? Number.POSITIVE_INFINITY, restCount: 0, restTotal: 0 }
  const cut = positive[rows - 1]!
  const rest = positive.filter((value) => value < cut)
  return { cut, restCount: rest.length, restTotal: rest.reduce((sum, value) => sum + value, 0) }
}

export function sharePercent(part: number, whole: number): string {
  if (!(whole > 0) || !(part > 0)) return '0%'
  const share = (part / whole) * 100
  return `${share >= 10 ? share.toFixed(0) : share.toFixed(1)}%`
}

/** '#rrggbb' at reduced strength, for lines that step back while another user is highlighted. */
export function withAlpha(colour: string, alpha: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour.trim())
  if (!match) return colour
  const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
