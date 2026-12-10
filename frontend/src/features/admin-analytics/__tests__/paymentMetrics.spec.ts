import { describe, expect, it } from 'vitest'
import { paymentChange, paymentMoney, paymentRatio, paymentCurrencies } from '../paymentMetrics'
import type { DashboardStats } from '@/types/payment'

describe('payment reporting accuracy', () => {
  it('keeps native currencies explicit, without converting USD to CNY', () => {
    expect(paymentMoney(50, 'USD', 'en')).toContain('USD')
    expect(paymentMoney(50, 'CNY', 'en')).toContain('CNY')
    expect(paymentMoney(50, 'JPY', 'en')).not.toContain('.00')
  })
  it('does not invent conversion or growth with an empty denominator', () => {
    expect(paymentRatio(0, 0)).toBeNull()
    expect(paymentChange(100, 0)).toBeNull()
    expect(paymentChange(0, 100)).toBe(-1)
    expect(paymentRatio(3, 4)).toBe(.75)
  })
  it('retains currencies with previous receipts when current receipts are zero', () => {
    expect(paymentCurrencies({ total_amount: { CNY: 10 }, analytics: { previous_amount: { USD: 20 } } } as unknown as DashboardStats)).toEqual(['CNY', 'USD'])
  })
})
