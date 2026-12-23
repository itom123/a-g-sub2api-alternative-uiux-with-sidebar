import { beforeEach, describe, expect, it } from 'vitest'
import { currencyRate, cnyCost, groupReading, cnyNumber, cnyPreciseNumber, formatCny, fromCny, roundCnyQuota, toCny } from '../currency'
import { formatScaled } from '../pricing'
import { formatPaymentAmount } from '@/components/payment/currency'

beforeEach(() => {
  currencyRate.value = { cnyPerUsd: 7.123456, source: 'ECB', rateDate: '2026-10-09', updatedAt: '2026-10-10T19:00:00Z', nextRefreshAt: '2026-10-17T19:00:00Z' }
})

describe('CNY presentation over the unchanged USD ledger', () => {
  it('keeps precision and units when grouping a display reading', () => {
    expect(groupReading('¥120012345.00')).toBe('¥120,012,345.00')
    expect(groupReading('¥-3219.20')).toBe('¥-3,219.20')
    expect(groupReading(12500)).toBe('12,500')
    expect(groupReading('10,005.20')).toBe('10,005.20')
    expect(groupReading('0.00000024')).toBe('0.00000024')
    expect(groupReading('—')).toBe('—')
  })

  it('uses the converted amount for compact dashboard costs', () => {
    currencyRate.value!.cnyPerUsd = 2
    expect(cnyCost(0.0037)).toBe('0.0074')
    expect(cnyCost(0.125)).toBe('0.250')
    expect(cnyCost(1234.5)).toBe('2.47K')
    expect(cnyCost(750000)).toBe('1.50M')
    expect(cnyCost(1e9)).toBe('2.00B')
    expect(cnyCost(1e12)).toBe('2.00T')
    expect(cnyCost(-1e9)).toBe('-2.00B')
  })

  it('rounds quota settings after conversion while preserving fractional usage costs', () => {
    expect(roundCnyQuota(10)).toBe(71 / 7.123456)
    expect(cnyNumber(roundCnyQuota(10), 0)).toBe('71')
    expect(roundCnyQuota(0)).toBe(0)
    expect(roundCnyQuota(0.01, 1)).toBe(1 / 7.123456)
    expect(cnyNumber(0.00001234, 6)).toBe('0.000088')
    currencyRate.value = null
    expect(roundCnyQuota(10)).toBe(10)
  })
  it('converts before rounding and keeps input round trips exact', () => {
    expect(formatCny(10)).toBe('¥71.23')
    expect(cnyNumber(0.00001234, 8)).toBe('0.00008790')
    expect(fromCny(toCny(123.456))).toBeCloseTo(123.456, 12)
    expect(fromCny(165)).toBeCloseTo(23.163, 2)
  })
  it('preserves zero, refunds and missing-rate safety', () => {
    expect(formatCny(0)).toBe('¥0.00')
    expect(formatCny(-1)).toBe('¥-7.12')
    currencyRate.value = null
    expect(formatCny(10)).toBe('-')
    expect(() => fromCny(10)).toThrow('unavailable')
  })
  it('converts model prices once and never multiplies native CNY settlement cash', () => {
    currencyRate.value = { ...currencyRate.value!, cnyPerUsd: 7 }
    expect(formatScaled(10e-6 * 1.2, 1e6, 2)).toBe('¥84.00')
    expect(formatPaymentAmount(165, 'CNY', 'zh-CN')).toBe('¥165.00')
    expect(formatPaymentAmount(10, 'USD')).toBe('¥70.00')
    expect(cnyPreciseNumber(12.34567891)).toBe('86.41975237')
  })
})
