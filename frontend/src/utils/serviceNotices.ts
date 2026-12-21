import type { PublicSettings, SubscriptionProgressInfo, UsageLog, User, UserSubscription } from '@/types'
import { toCny } from '@/utils/currency'
import { getSubscriptionAllowance } from '@/utils/subscriptionQuota'

export const QUOTA_NOTICE_PERCENT = 80
const FRESH_MS = 6 * 60_000
export function balanceWarningThreshold(profile: User, settings: PublicSettings | null, localOverride: string | null): number | null {
  if (localOverride !== null && localOverride.trim()) {
    const local = Number(localOverride)
    if (Number.isFinite(local) && local >= 0) return local
  }
  // Account and public notification thresholds are ledger USD, unlike the legacy dashboard override (CNY).
  const ledger = profile.balance_notify_threshold != null && profile.balance_notify_threshold > 0
    ? profile.balance_notify_threshold : settings?.balance_low_notify_threshold
  if (typeof ledger === 'number' && Number.isFinite(ledger) && ledger > 0) {
    const value = toCny(ledger)
    return Number.isFinite(value) ? value : null
  }
  return 210 // Existing dashboard default, explicitly in CNY.
}

export function accountBalanceNotice(profile: User, thresholdCny: number | null): 'empty' | 'low' | null {
  // balance is already available funds; frozen_balance was removed when the hold was created.
  if (!Number.isFinite(profile.balance)) return null
  if (profile.balance <= 0) return 'empty'
  const cny = toCny(profile.balance)
  return thresholdCny !== null && Number.isFinite(cny) && cny <= thresholdCny ? 'low' : null
}

export function overflowNotice(profile: User): 'adminDisabled' | 'userDisabled' | 'allowed' | 'unknown' {
  if (profile.balance_overflow_admin_allowed === false) return 'adminDisabled'
  if (profile.balance_overflow_enabled === false) return 'userDisabled'
  return profile.balance_overflow_admin_allowed === true && profile.balance_overflow_enabled === true ? 'allowed' : 'unknown'
}

export function quotaServiceNotices(subscriptions: UserSubscription[], progress: SubscriptionProgressInfo[], fetchedAt: number | null, now: number) {
  if (fetchedAt === null || now - fetchedAt > FRESH_MS) return []
  return subscriptions.flatMap(subscription => {
    if (subscription.status !== 'active' || (subscription.expires_at && Date.parse(subscription.expires_at) <= now)) return []
    const weekly = getSubscriptionAllowance(subscription).windows.find(window => window.period === 'weekly')!
    if (weekly.state !== 'finite' || weekly.usagePercentage! < QUOTA_NOTICE_PERCENT) return []
    const server = progress.find(item => item.subscription.id === subscription.id)?.progress.weekly
    const resetTime = server?.resets_at ? Date.parse(server.resets_at) : NaN
    const sameWindow = Boolean(subscription.weekly_window_start) && server?.window_start === subscription.weekly_window_start
    const resetMatches = sameWindow && server?.used_usd === weekly.used
    // A crossed reset is unknown until the normalized /active snapshot is refreshed.
    if (sameWindow && Number.isFinite(resetTime) && resetTime <= now) return []
    const expires = subscription.expires_at ? Date.parse(subscription.expires_at) : Infinity
    return [{ id: subscription.id, groupId: subscription.group_id, name: subscription.group?.name || '',
      percentage: Math.round(weekly.usagePercentage!), remaining: weekly.remaining!, exhausted: weekly.remaining === 0,
      resetsAt: resetMatches && resetTime > now && resetTime < expires ? server!.resets_at : null }]
  })
}

/** Evidence of wallet spend only; the ledger does not record an overflow reason. */
export function recentWalletCharge(rows: UsageLog[], accountId: number, now: number): UsageLog | null {
  return rows.filter(row => row.user_id === accountId && row.billing_type === 0 && row.subscription_id == null
    && Number.isFinite(row.actual_cost) && row.actual_cost > 0 && Date.parse(row.created_at) <= now
    && Date.parse(row.created_at) >= now - 24 * 60 * 60_000)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] || null
}

export function accountTopUpPath(settings: PublicSettings | null): string {
  return settings?.payment_enabled === true && settings.payment_balance_disabled !== true ? '/purchase?tab=recharge' : '/redeem'
}
