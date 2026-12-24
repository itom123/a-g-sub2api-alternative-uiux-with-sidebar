import { describe, expect, it } from 'vitest'
import { planValidity, planValiditySuffix } from '../validity'

const t = (key: string): string =>
  ({
    'payment.perMonth': '月',
    'payment.days': '天',
    'payment.weeks': '周',
    'payment.months': '个月',
  })[key] ?? key

const suffix = (validity_days: number, validity_unit: string) =>
  planValiditySuffix({ validity_days, validity_unit }, t)

describe('planValiditySuffix', () => {
  // #4607：管理端表单保存的是复数 'months'，此前用户侧只匹配单数 'month'，
  // 「1 个月」的套餐被显示成「1天」。
  it('renders admin-form plural months correctly', () => {
    expect(suffix(1, 'months')).toBe('月')
    expect(suffix(3, 'months')).toBe('3 个月')
  })

  it('renders singular month the same way', () => {
    expect(suffix(1, 'month')).toBe('月')
    expect(suffix(6, 'month')).toBe('6 个月')
  })

  // 计费侧 weeks 按 ×7 天换算；显示必须是周数而非天数。
  it('renders weeks as weeks instead of mislabeled days', () => {
    expect(suffix(2, 'weeks')).toBe('2 周')
    expect(suffix(1, 'week')).toBe('1 周')
  })

  it('renders day-based and legacy units as days', () => {
    expect(suffix(30, 'days')).toBe('30 天')
    expect(suffix(30, 'day')).toBe('30 天') // 数据库默认值
    expect(suffix(30, '')).toBe('30 天')
  })

  // 后端 psComputeValidityDays 对未知单位一律按天计费，显示保持一致，
  // 避免出现「显示 1 年、实际 1 天」这类误导。
  it('falls back to days for units billing does not honor', () => {
    expect(suffix(1, 'year')).toBe('1 天')
    expect(suffix(365, 'unknown')).toBe('365 天')
  })

  it('normalizes casing and whitespace', () => {
    expect(suffix(1, ' Months ')).toBe('月')
    expect(suffix(2, 'WEEKS')).toBe('2 周')
  })
})

describe('planValidity (admin list)', () => {
  const words = (key: string): string =>
    ({ 'payment.oneMonth': '1 个月', 'payment.days': '天', 'payment.weeks': '周', 'payment.months': '个月' })[key] ?? key
  const validity = (validity_days: number, validity_unit: string) => planValidity({ validity_days, validity_unit }, words)

  // The table's own default is the singular 'day' (migration 095). The list used to print the raw key "payment.admin.day".
  it.each([
    [30, 'day', '30 天'],
    [30, 'days', '30 天'],
    [30, '', '30 天'],
    [2, 'week', '2 周'],
    [1, 'month', '1 个月'],
    [3, 'months', '3 个月'],
    [365, 'unknown', '365 天'],
  ])('reads %i %s as %s, never as a text key', (days, unit, text) => {
    expect(validity(days, unit)).toBe(text)
  })
})
