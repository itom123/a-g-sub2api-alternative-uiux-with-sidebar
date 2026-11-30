import type { SubscriptionAllowance } from './subscriptionQuota'

/** Reset only the quota window exposed by the subscription interface. */
export function weeklySubscriptionQuotaReset() {
  return { daily: false, weekly: true, monthly: false }
}

/** Presentation only: retain the complete backend quota snapshot for enforcement. */
export function weeklySubscriptionAllowances(plans: SubscriptionAllowance[]): SubscriptionAllowance[] {
  return plans.map((plan) => {
    const weekly = plan.windows.find((window) => window.period === 'weekly')
    return {
      ...plan,
      windows: weekly ? [weekly] : [],
      state: weekly?.state ?? 'unknown',
      limitingWindow: weekly?.state === 'finite' ? weekly : null,
      urgency: weekly?.usagePercentage ?? 0,
    } as SubscriptionAllowance
  }).sort((a, b) => b.urgency - a.urgency || a.id - b.id)
}

/** Hide legacy daily/monthly quota copy without changing prices or stored limits. */
export function subscriptionWeeklyCopy(copy: string | null | undefined): string {
  return (copy ?? '')
    .replace(/日／周／月额度\s+[^／\n]+／([^／\n]+)／[^。；\n]+/g, '周额度 $1')
    .replace(/日\s+[^／\n]+／周\s+([^／\n]+)／月\s+[^\n]+/g, '周 $1')
    .replace(/不设日额度上限[；;]?\s*/g, '')
    .replace(/周／月额度\s+([^／\n]+)／[^。；\n]+/g, '周额度 $1')
    .replace(/周\s+([^／\n]+)／月\s+[^\n]+/g, '周 $1')
    .replace(/daily\/weekly\/monthly quota (CNY|USD) [\d,.]+\/([\d,.]+)\/[\d.]+/gi, 'weekly quota $1 $2')
    .replace(/no daily quota cap;\s*/gi, '')
    .replace(/weekly\/monthly quota (CNY|USD) ([\d,.]+)\/[\d.]+/gi, 'weekly quota $1 $2')
    .trim()
}
