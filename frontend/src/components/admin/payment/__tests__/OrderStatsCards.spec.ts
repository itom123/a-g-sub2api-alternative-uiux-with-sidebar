import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import type { DashboardStats } from '@/types/payment'
import OrderStatsCards from '../OrderStatsCards.vue'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const stats = (over: Partial<DashboardStats> = {}): DashboardStats => ({
  today_amount: {},
  total_amount: { CNY: 3219.2 },
  today_count: 0,
  total_count: 18,
  avg_amount: { CNY: 178.84 },
  pending_orders: 2,
  daily_series: [],
  payment_methods: [],
  top_users: {},
  ...over,
})
const render = (value: DashboardStats, days = 30) => mount(OrderStatsCards, { props: { stats: value, days }, global: { plugins: [i18n] } })

// A card's rows: its label, its figure (StatFigure draws a figure, not a paragraph) and its caption.
const ROWS = ':scope > p, :scope > .ag-stat-figure'

describe('OrderStatsCards', () => {
  it('uses consistent text labels, figures and captions without decorative heading icons', () => {
    const wrapper = render(stats())
    const cards = wrapper.findAll('.ag-pay-stat')
    expect(cards).toHaveLength(4)
    for (const card of cards) {
      const rows = card.findAll(ROWS)
      expect(rows).toHaveLength(3)
      expect(rows[0].findAll('svg')).toHaveLength(0)
      expect(rows[0].text()).not.toBe('')
      expect(rows[1].text()).not.toBe('')
      expect(rows[2].text()).not.toBe('')
    }
    const labels = cards.map(card => card.get('.ag-pay-stat-label').text())
    expect(new Set(labels).size).toBe(4)
  })

  it('never leaves a card blank: no income today reads as zero in the window currency', () => {
    const wrapper = render(stats())
    const today = wrapper.get('[data-testid="payment-stat-today-revenue"]')
    expect(today.findAll(ROWS)[1].text()).toMatch(/0\.00/)
    const nothing = render(stats({ total_amount: {}, avg_amount: {}, total_count: 0 }))
    expect(nothing.get('[data-testid="payment-stat-average"]').findAll(ROWS)[1].text()).toMatch(/0\.00/)
  })

  it('says the totals cover the chosen window and shows orders awaiting payment', () => {
    const wrapper = render(stats(), 7)
    expect(wrapper.get('[data-testid="payment-stat-total-revenue"]').text()).toContain('近 7 天 · 18 订单')
    expect(wrapper.get('[data-testid="payment-stat-today-orders"]').text()).toContain('待支付 2 单')
    expect(wrapper.get('[data-testid="payment-stat-average"]').text()).toContain('近 7 天 · 每单')
  })
})
