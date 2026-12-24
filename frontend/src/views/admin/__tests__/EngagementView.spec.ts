import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { EngagementCustomer, EngagementOverview } from '@/api/admin/engagement'
import { currencyRate } from '@/utils/currency'
import EngagementView from '../EngagementView.vue'
import {
  conditionBadge, conditionBreakdown, cumulativeTopups, driverText, hoursRange, matchesFilter, nextTopupText, percent, runwayText,
} from '@/components/admin/engagement/engagement'

const { getOverview, refresh, getCustomer } = vi.hoisted(() => ({
  getOverview: vi.fn(),
  refresh: vi.fn(),
  getCustomer: vi.fn(),
}))

vi.mock('@/api/admin/engagement', () => ({
  engagementAPI: { getOverview, refresh, getCustomer },
  default: { getOverview, refresh, getCustomer },
}))

enableAutoUnmount(afterEach)

const t = (key: string, values?: Record<string, unknown>) => (values ? `${key}${JSON.stringify(values)}` : key)

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t, locale: { value: 'en' } }) }
})

/** The table renders its rows through the column slots, so the cells' own markup is what the page shows. */
const DataTableStub = defineComponent({
  props: ['columns', 'data'],
  emits: ['rowClick'],
  template: `<table><tbody><tr v-for="row in data" :key="row.user_id" data-test="row" @click="$emit('rowClick', row)">
    <td v-for="column in columns" :key="column.key"><slot :name="'cell-' + column.key" :row="row" :value="row[column.key]" /></td>
  </tr></tbody><slot v-if="!data.length" name="empty" /></table>`,
})

function customer(overrides: Partial<EngagementCustomer> = {}): EngagementCustomer {
  return {
    user_id: 1, email: 'steady@example.test', username: 'steady', balance: 20,
    level: 2, level_progress: 0.4, lifetime_points: 2600, points_30d: 900, condition: 'thriving', vitality: 1, sustainable_share: 1.2,
    engagement: { contribution_30d: 700, qualifying_weeks: 2, lifetime_weeks: 3, commitment: 1, tenure_days: 40 },
    p_alive: 0.98, active_day_chance: 0.7, expected_daily_spend: 1.5, mean_paid_day: 2.2, balance_share: 1, active_days_30d: 20,
    spend_30d: 45, trend: 0.1, last_active_day: '2026-12-09T16:00:00Z', history_days: 50,
    daily_balance_spend: 1.4, runway_days: 14.3, topups: 3, topup_total: 60, last_topup_at: '2026-12-01T08:00:00Z', typical_topup: 20,
    topup_hazard_today: 0.02,
    forecast: {
      topup_cdf: Array.from({ length: 30 }, (_, k) => Math.min(0.9, 0.02 * (k + 1))), p_topup_1d: 0.02, p_topup_7d: 0.14, p_topup_30d: 0.6,
      next_topup_days: 25.5, expected_topup_amount_30d: 12,
      spend_7d: { mean: 10, p10: 4, p50: 9, p90: 17 }, spend_30d: { mean: 45, p10: 30, p50: 44, p90: 62 },
      balance_spend_30d: { mean: 45, p10: 30, p50: 44, p90: 62 }, p_deplete_7d: 0.05, p_deplete_30d: 0.7, depletion_days: 14, active_days_30d: 21,
    },
    drivers: [{ feature: 'runway', effect: -0.4, value: 14.3 }],
    ...overrides,
  }
}

const urgent = customer({
  user_id: 2, email: 'urgent@example.test', username: '', balance: 1.2, runway_days: 0.6, condition: 'cooling',
  forecast: { ...customer().forecast, p_topup_1d: 0.3, p_topup_7d: 0.81, next_topup_days: 2.2, p_deplete_7d: 0.95 },
  drivers: [{ feature: 'runway', effect: 1.1, value: 0.6 }, { feature: 'overdue', effect: 0.6, value: 6, reference: 5 }],
})

const lapsed = customer({ user_id: 3, email: 'quiet@example.test', p_alive: 0.2, condition: 'lapsing', runway_days: null,
  forecast: { ...customer().forecast, p_topup_7d: 0.01, next_topup_days: null } })

function overview(customers: EngagementCustomer[]): EngagementOverview {
  return {
    computed_at: '2026-12-10T01:00:00Z', ledger_through: '2026-12-10T00:59:00Z', paths: 4000,
    summary: { registered: 17, customers: customers.length, active_7d: 2, expected_active: 2.2, expected_topups_7d: 0.96, expected_topups_30d: 1.8,
      expected_topup_amount_30d: 30, expected_spend_30d: 120, expected_balance_spend_30d: 100, balances: 21.2, likely_topup_7d: 1, deplete_7d: 1, at_risk: 1 },
    model: {
      fitted_at: '2026-12-10T00:50:00Z',
      activity: { alpha: 1.95, beta: 0.99, gamma: 0.022, delta: 7.98, log_likelihood: -228.9, users: 16, fitted: true },
      spend: { p: 0.51, q: 1.16, gamma: 3.75, zero_share: 0.01, users: 16, fitted: true },
      topup: { features: ['topped_up', 'overdue', 'frequency', 'runway', 'idle', 'never_active', 'vitality'], coefficients: [-3, -0.2, -0.6, 0.6, -0.7, 0.3, 0.2, 0],
        mean: null, scale: null, rows: 520, events: 39, users: 17, base_rate: 0.075, full: true },
      backtest: { cutoffs: 30, predictions: 287, events: 64, brier: 0.16, base_brier: 0.257, skill: 0.378 },
      topup_amount: { median: 14.99, count: 40 }, balance_share: 0.37, typical_gap_days: 3.5, version: 'engagement-propensity-2',
      windows: { spend_days: 90, spend_half_life_days: 30, hazard_days: 90, horizon_days: 30, backtest_days: 30 },
    },
    customers,
  }
}

async function mountPage() {
  const wrapper = mount(EngagementView, {
    global: {
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="actions" /><slot name="filters" /><slot name="table" /></div>' },
        DataTable: DataTableStub,
        RefreshButton: true,
        EngagementOverviewCharts: true,
        EngagementCustomerDialog: { props: ['userId'], template: '<div data-test="dialog" :data-user="userId" />' },
      },
    },
  })
  await flushPromises()
  return wrapper
}

describe('EngagementView', () => {
  beforeEach(() => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    getOverview.mockResolvedValue(overview([customer(), urgent, lapsed]))
    refresh.mockResolvedValue(overview([customer()]))
  })

  afterEach(() => {
    currencyRate.value = null
    vi.clearAllMocks()
  })

  it('states its model, fit and backtest beside the figures', async () => {
    const wrapper = await mountPage()
    const model = wrapper.get('[data-testid="engagement-model"]')
    // The folded title says which model it is and how its backtest went; the fold holds the rest.
    expect(model.get('summary').text()).toContain('engagement-propensity-2')
    expect(model.get('summary').text()).toContain('engagement.model.better{"value":"38%"}')
    expect(model.findAll('[data-testid="engagement-model-fit"] > div').map((figure) => figure.get('dd').text()).slice(1)).toEqual(['engagement.detail.days{"count":30}', '0.160', '0.257'])
    expect(wrapper.get('[data-testid="engagement-stat-topups-7d"]').text()).toContain('engagement.people{"count":"1.0"}')
    expect(wrapper.get('[data-testid="engagement-stat-amount-30d"]').text()).toContain('¥210.00')
    expect(wrapper.findAll('[data-testid="engagement-coefficients"] dd')).toHaveLength(7)
  })

  it('lists customers with their chance, runway and reasons, and filters them', async () => {
    const wrapper = await mountPage()
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(3)
    expect(wrapper.get('[data-testid="engagement-p7-2"]').text()).toBe('81%')
    expect(wrapper.findAll('[data-testid="engagement-driver"]').map((d) => d.text())).toContain('engagement.drivers.runway.up{"value":"0.6","reference":""}')
    await wrapper.get('[data-testid="engagement-filter-likely"]').trigger('click')
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(1)
    await wrapper.get('[data-testid="engagement-filter-risk"]').trigger('click')
    expect(wrapper.findAll('[data-test="row"]').map((row) => row.text())).toEqual([expect.stringContaining('quiet@example.test')])
    await wrapper.get('[data-testid="engagement-filter-all"]').trigger('click')
    await wrapper.get('input[type="search"]').setValue('URGENT')
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(1)
  })

  it('opens a customer and refits on request', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('[data-test="row"]')[1]!.trigger('click')
    expect(wrapper.get('[data-test="dialog"]').attributes('data-user')).toBe('2')
    await wrapper.get('summary').trigger('click')
    await wrapper.get('[data-testid="engagement-refit"]').trigger('click')
    await flushPromises()
    expect(refresh).toHaveBeenCalledWith(true)
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(1)
  })

  it('says when forecasting is switched off', async () => {
    getOverview.mockRejectedValueOnce({ status: 503 })
    const wrapper = await mountPage()
    expect(wrapper.get('[role="alert"]').text()).toContain('engagement.disabled')
    // The name of the server's setting stands under it, so whoever reads it knows what to change.
    expect(wrapper.get('[role="alert"]').text()).toContain('ENGAGEMENT_DISABLED')
    getOverview.mockRejectedValueOnce(new Error('offline'))
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('engagement.loadFailed')
    expect(wrapper.get('[role="alert"]').text()).not.toContain('ENGAGEMENT_DISABLED')
  })

  it('retains the last figures after a refresh fails, and recovers on retry', async () => {
    const wrapper = await mountPage()
    getOverview.mockRejectedValueOnce(new Error('offline'))
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('engagement.loadFailed')
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(3)
    await wrapper.findAll('button').find((button) => button.text() === 'engagement.retry')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})

describe('engagement formatting', () => {
  it('sums per-customer first-top-up probabilities, independent of summary revenue or repeat payments', () => {
    const first = customer({ forecast: { ...customer().forecast, topup_cdf: Array.from({ length: 30 }, (_, day) => (day + 1) / 30) } })
    const second = customer({ forecast: { ...customer().forecast, topup_cdf: Array(30).fill(0.5) } })
    expect(cumulativeTopups([first, second], 7)).toHaveLength(7)
    expect(cumulativeTopups([first, second], 7)[6]).toBeCloseTo(7 / 30 + 0.5)
    expect(cumulativeTopups([first, second], 30)[29]).toBe(1.5)
    expect(cumulativeTopups([], 7)).toEqual(Array(7).fill(0))
    const states = conditionBreakdown([first, second, lapsed])
    expect(states.reduce((sum, state) => sum + state.count, 0)).toBe(3)
    expect(states.reduce((sum, state) => sum + state.share, 0)).toBeCloseTo(1)
    expect(states.find((state) => state.condition === 'thriving')?.count).toBe(2)
    expect(conditionBreakdown([]).every((state) => state.share === 0)).toBe(true)
  })
  it('reads chances, days and reasons', () => {
    expect(percent(0.004)).toBe('<1%')
    expect(percent(0.999)).toBe('>99%')
    expect(percent(0.5)).toBe('50%')
    expect(nextTopupText(t, null)).toBe('engagement.beyond')
    expect(nextTopupText(t, 0.4)).toBe('engagement.today')
    expect(nextTopupText(t, 12.6)).toBe('engagement.inDays{"days":"13"}')
    expect(runwayText(t, null)).toBe('engagement.noBurn')
    expect(runwayText(t, 400)).toBe('engagement.runwayDays{"days":"365+"}')
    expect(driverText(t, { feature: 'overdue', effect: -0.3, value: 40.2, reference: 3.5 })).toBe('engagement.drivers.overdue.down{"value":"40","reference":"3.5"}')
    expect(hoursRange([21, 22, 23])).toBe('21:00–24:00')
    expect(hoursRange(null)).toBe('—')
  })

  it('marks a state as every other list does: filled, a triangle, a cross, an empty square', () => {
    expect((['thriving', 'recovering', 'cooling', 'lapsing', 'lapsed', 'dormant'] as const).map(conditionBadge))
      .toEqual(['badge-success', 'badge-success', 'badge-warning', 'badge-danger', 'badge-danger', 'badge-gray'])
  })

  it('files customers under the filters', () => {
    expect(matchesFilter(urgent, 'likely')).toBe(true)
    expect(matchesFilter(urgent, 'deplete')).toBe(true)
    expect(matchesFilter(customer(), 'deplete')).toBe(false)
    expect(matchesFilter(lapsed, 'risk')).toBe(true)
    expect(matchesFilter(customer(), 'all')).toBe(true)
  })
})
