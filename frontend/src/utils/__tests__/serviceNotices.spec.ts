import { beforeEach, describe, expect, it } from 'vitest'
import type { PublicSettings, SubscriptionProgressInfo, UsageLog, User, UserSubscription } from '@/types'
import { currencyRate } from '@/utils/currency'
import { accountBalanceNotice, accountTopUpPath, balanceWarningThreshold, overflowNotice, quotaServiceNotices, recentWalletCharge } from '../serviceNotices'
const now = Date.parse('2026-12-04T18:00:00Z')
const user = (over: Partial<User> = {}) => ({ id: 7, balance: 10, frozen_balance: 100, balance_notify_threshold: null, balance_overflow_enabled: true, balance_overflow_admin_allowed: true, ...over }) as User
const sub = (id: number, used = 80) => ({ id, group_id: id, status: 'active', weekly_usage_usd: used, daily_usage_usd: 100, monthly_usage_usd: 100, weekly_window_start: '2026-12-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', group: { name: `Plan ${id}`, weekly_limit_usd: 100, daily_limit_usd: null, monthly_limit_usd: null } }) as UserSubscription
beforeEach(() => { currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' } })
describe('personalized service notice policy', () => {
  it('uses local CNY override, account ledger threshold then site ledger threshold without mixing units', () => {
    const settings = { balance_low_notify_threshold: 5 } as PublicSettings
    expect(balanceWarningThreshold(user({ balance_notify_threshold: 2 }), settings, '14')).toBe(14)
    expect(balanceWarningThreshold(user({ balance_notify_threshold: 2 }), settings, null)).toBe(14)
    expect(balanceWarningThreshold(user(), settings, null)).toBe(35)
    expect(balanceWarningThreshold(user(), null, 'bad')).toBe(210)
    currencyRate.value = null
    expect(balanceWarningThreshold(user({ balance_notify_threshold: 2 }), settings, null)).toBeNull()
    expect(accountBalanceNotice(user(), 210)).toBeNull()
    expect(accountBalanceNotice(user({ balance: 0 }), null)).toBe('empty')
  })
  it('compares available balance without subtracting frozen funds again, and reacts to recovery', () => {
    expect(accountBalanceNotice(user({ balance: 10, frozen_balance: 100 }), 35)).toBeNull()
    expect(accountBalanceNotice(user({ balance: 5 }), 35)).toBe('low')
    expect(accountBalanceNotice(user({ balance: -1 }), 35)).toBe('empty')
    expect(accountBalanceNotice(user({ balance: 20 }), 35)).toBeNull()
  })
  it('never treats permission flags as evidence of active fallback', () => {
    expect(overflowNotice(user())).toBe('allowed')
    expect(overflowNotice(user({ balance_overflow_admin_allowed: false }))).toBe('adminDisabled')
    expect(overflowNotice(user({ balance_overflow_enabled: false }))).toBe('userDisabled')
    expect(overflowNotice(user({ balance_overflow_enabled: undefined }))).toBe('unknown')
    expect(recentWalletCharge([], 7, now)).toBeNull()
  })
  it('keeps independent pools separate at 80% and exhaustion, ignoring stale, expired and unknown windows', () => {
    const values = [sub(1, 79.99), sub(2, 80), sub(3, 101), { ...sub(4), group: undefined }, { ...sub(5), expires_at: '2026-12-01T00:00:00Z' }]
    const notices = quotaServiceNotices(values, [], now, now)
    expect(notices.map(notice => [notice.id, notice.remaining, notice.exhausted])).toEqual([[2, 20, false], [3, 0, true]])
    expect(quotaServiceNotices(values, [], now - 360001, now)).toEqual([])
    expect(quotaServiceNotices(values, [], null, now)).toEqual([])
  })
  it('uses confirmed backend reset dates only and drops crossed-reset quota claims', () => {
    const subscription = sub(1)
    const server = (resetsAt: string) => [{ subscription, progress: { id: 1, weekly: { window_start: subscription.weekly_window_start, used_usd: 80, resets_at: resetsAt } } }] as SubscriptionProgressInfo[]
    expect(quotaServiceNotices([subscription], server('2026-12-08T00:00:00Z'), now, now)[0].resetsAt).toBe('2026-12-08T00:00:00Z')
    expect(quotaServiceNotices([subscription], server('2026-12-03T00:00:00Z'), now, now)).toEqual([])
    const concurrent = server('2026-12-03T00:00:00Z')
    concurrent[0].progress.weekly!.used_usd = 81
    expect(quotaServiceNotices([subscription], concurrent, now, now)).toEqual([])
    expect(quotaServiceNotices([subscription], server('2027-02-01T00:00:00Z'), now, now)[0].resetsAt).toBeNull()
  })
  it('requires a positive recent charge belonging to this account, without claiming its billing reason', () => {
    const row = { id: 1, user_id: 7, billing_type: 0, subscription_id: null, actual_cost: 0.5, created_at: '2026-12-04T17:00:00Z' } as UsageLog
    expect(recentWalletCharge([row], 7, now)).toEqual(row)
    for (const change of [{ user_id: 8 }, { billing_type: 1 }, { actual_cost: 0 }, { subscription_id: 2 }, { created_at: '2026-12-02T17:00:00Z' }]) expect(recentWalletCharge([{ ...row, ...change }], 7, now)).toBeNull()
    expect(accountTopUpPath({ payment_enabled: true, payment_balance_disabled: false } as PublicSettings)).toBe('/purchase?tab=recharge')
    expect(accountTopUpPath({ payment_enabled: true, payment_balance_disabled: true } as PublicSettings)).toBe('/redeem')
    expect(accountTopUpPath(null)).toBe('/redeem')
  })
})
