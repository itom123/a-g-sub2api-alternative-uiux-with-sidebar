import { describe, expect, it } from 'vitest'
import type { UserUsageTrendPoint } from '@/types'
import { buildUserSeries, sharePercent, splitTooltip, userDisplayName, withAlpha } from '../userTrend'

const point = (user_id: number, date: string, tokens: number, extra: Partial<UserUsageTrendPoint> = {}): UserUsageTrendPoint => ({
  user_id, date, tokens, actual_cost: tokens / 1000, cost: tokens / 1000, requests: 1, username: `user-${user_id}`, email: '', ...extra,
})
const fallback = (id: number) => `用户 #${id}`

describe('multi-user activity series', () => {
  it('ranks users by total and gives only the top four a series ink', () => {
    const points = [1, 2, 3, 4, 5, 6].flatMap((id) => [point(id, '10-01', id * 10), point(id, '10-02', id * 5)])
    const series = buildUserSeries(points, ['10-01', '10-02'], 'tokens', fallback)
    expect(series.map((item) => item.id)).toEqual([6, 5, 4, 3, 2, 1])
    expect(series.map((item) => item.slot)).toEqual([0, 1, 2, 3, null, null])
    expect(series[0]).toMatchObject({ values: [60, 30], total: 90 })
  })

  it('keeps users apart by id even when names repeat, and fills missing dates with zero', () => {
    const points = [point(1, '10-01', 5, { username: 'same' }), point(2, '10-02', 7, { username: 'same' })]
    const series = buildUserSeries(points, ['10-01', '10-02'], 'tokens', fallback)
    expect(series).toHaveLength(2)
    expect(series.find((item) => item.id === 1)?.values).toEqual([5, 0])
  })

  it('reads the selected metric and falls back to the point dates when the chart has no labels', () => {
    const points = [point(1, '10-02', 2000), point(1, '10-01', 1000)]
    const series = buildUserSeries(points, [], 'actual_cost', fallback)
    expect(series[0]!.values).toEqual([1, 2])
  })

  it('names users by username, then email, then id', () => {
    expect(userDisplayName({ user_id: 3, username: ' alice ', email: 'a@example.invalid' }, fallback)).toBe('alice')
    expect(userDisplayName({ user_id: 3, username: '', email: 'a@example.invalid' }, fallback)).toBe('a@example.invalid')
    expect(userDisplayName({ user_id: 3, username: '', email: '' }, fallback)).toBe('用户 #3')
  })
})

describe('tooltip folding', () => {
  it('lists every non-zero value when there are eight or fewer', () => {
    expect(splitTooltip([0, 3, 1, 2])).toEqual({ cut: 1, restCount: 0, restTotal: 0 })
  })

  it('lists the eight largest and folds the rest into one line', () => {
    const values = Array.from({ length: 12 }, (_, index) => index + 1)
    expect(splitTooltip(values)).toEqual({ cut: 5, restCount: 4, restTotal: 1 + 2 + 3 + 4 })
  })

  it('lists nothing when every value is zero', () => {
    expect(splitTooltip([0, 0]).cut).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('helpers', () => {
  it('formats shares and alpha colours', () => {
    expect(sharePercent(1, 3)).toBe('33%')
    expect(sharePercent(1, 300)).toBe('0.3%')
    expect(sharePercent(1, 0)).toBe('0%')
    expect(withAlpha('#0143bf', 0.3)).toBe('rgba(1, 67, 191, 0.3)')
    expect(withAlpha('var(--x)', 0.3)).toBe('var(--x)')
  })
})
