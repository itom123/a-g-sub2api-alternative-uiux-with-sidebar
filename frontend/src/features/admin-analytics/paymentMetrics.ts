import type { DashboardStats } from '@/types/payment'

/** Keep settlement currencies explicit, including USD (never relabel as CNY). */
export function paymentMoney(amount: number, currency: string, locale?: string): string {
  return new Intl.NumberFormat(locale || 'zh-CN', {
    style: 'currency', currency, currencyDisplay: 'code',
  }).format(amount)
}

export function paymentCurrencies(stats: DashboardStats | null): string[] {
  return [...new Set([
    ...Object.keys(stats?.total_amount ?? {}),
    ...Object.keys(stats?.analytics?.previous_amount ?? {}),
  ])].sort()
}

export function paymentRatio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null
}

export function paymentChange(current: number, previous: number): number | null {
  return previous > 0 ? (current - previous) / previous : null
}
