import { describe, expect, it } from 'vitest'
import { getSubscriptionAllowance } from '../subscriptionQuota'
import { subscriptionWeeklyCopy, weeklySubscriptionAllowances } from '../subscriptionDisplay'
import type { Group, UserSubscription } from '@/types'

describe('weekly-only subscription presentation', () => {
  it('removes daily and monthly windows rather than relabeling them unlimited', () => {
    const snapshot = getSubscriptionAllowance({ id: 1, group_id: 2, expires_at: null,
      daily_usage_usd: 0, weekly_usage_usd: 35, monthly_usage_usd: 200,
      group: { daily_limit_usd: null, weekly_limit_usd: 54, monthly_limit_usd: 218 } as Group } as UserSubscription)
    const [display] = weeklySubscriptionAllowances([snapshot])
    expect(display.windows.map(w => w.period)).toEqual(['weekly'])
    expect(display.limitingWindow?.remaining).toBe(19)
    expect(snapshot.windows).toHaveLength(3)
    expect(snapshot.windows.find(w => w.period === 'monthly')?.limit).toBe(218)
  })

  it.each([
    ['日／周／月额度 ¥121／¥364／¥1457。成员 Key 共用。', '周额度 ¥364。成员 Key 共用。'],
    ['不设日额度上限；周／月额度 ¥364／¥1457。', '周额度 ¥364。'],
    ['不设日额度上限；周 ¥364／月 ¥1457', '周 ¥364'],
    ['daily/weekly/monthly quota CNY 121/364/1457, shared.', 'weekly quota CNY 364, shared.'],
    ['no daily quota cap; weekly/monthly quota CNY 364/1457, shared.', 'weekly quota CNY 364, shared.'],
    ['Fixed CNY 783 per 30 days; rate ×0.20.', 'Fixed CNY 783 per 30 days; rate ×0.20.'],
  ])('preserves the weekly amount and surrounding copy', (input, expected) => {
    expect(subscriptionWeeklyCopy(input)).toBe(expected)
  })
})
