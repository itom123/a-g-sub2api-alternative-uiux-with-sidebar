import { getLocale } from '@/i18n'
import { currencyRate } from '@/utils/currency'

type UsageValue = number | null | undefined
const isValue = (value: UsageValue): value is number => typeof value === 'number' && Number.isFinite(value)
const locale = () => getLocale() === 'zh' ? 'zh-CN' : 'en-US'

/** Keep the usage page's two-decimal K/M/B contract. Missing is not zero. */
export function formatUsageTokens(value: UsageValue): string {
  if (!isValue(value)) return '—'
  // Thresholds sit where two decimals round up, so 999,999 reads 1.00M and never 1000.00K.
  if (value >= 999_995_000) return `${(value / 1e9).toFixed(2)}B`
  if (value >= 999_995) return `${(value / 1e6).toFixed(2)}M`
  if (value >= 1e3) return `${(value / 1e3).toFixed(2)}K`
  return new Intl.NumberFormat(locale()).format(value)
}

/**
 * A figure in a metric card or strip (requests, tokens, calls per day): whole and grouped below 10,000, then the
 * K/M/B contract above, so no figure outgrows its column or runs into the next one (owner, 6 December 2026:
 * "1,181,869,809 30" read as one number). Show the exact value (formatUsageInteger) on hover.
 */
export function formatUsageCount(value: UsageValue): string {
  if (!isValue(value)) return '—'
  return Math.abs(value) < 1e4 ? formatUsageInteger(Math.round(value)) : formatUsageTokens(value)
}

export function formatUsageDuration(ms: UsageValue): string {
  if (!isValue(ms)) return '—'
  return ms < 1000 ? `${ms.toFixed(0)}ms` : `${(ms / 1000).toFixed(2)}s`
}

export function formatUsageInteger(value: UsageValue): string {
  return isValue(value) ? new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(value) : '—'
}

/** Input is always ledger USD; convert once, or explicitly fall back to USD. */
export function formatUsageMoney(usd: UsageValue): string {
  if (!isValue(usd)) return '—'
  const rate = currencyRate.value?.cnyPerUsd
  const hasRate = typeof rate === 'number' && Number.isFinite(rate) && rate > 0
  const value = hasRate ? usd * rate : usd
  if (!Number.isFinite(value)) return '—'
  return `${hasRate ? '¥' : '$'}${new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`
}
