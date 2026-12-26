import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { EngagementCustomer, EngagementOverview } from '@/api/admin/engagement'
import { currencyRate } from '@/utils/currency'
import EngagementView from '../EngagementView.vue'
import {
  chance, conditionBadge, conditionBreakdown, cumulativeTopups, driverText, hoursRange, matchesFilter, nextTopupText, percent, rangeCny, runwayText, segmentBreakdown, spendConcentration, valueClassShare, widest,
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
    condition: 'steady', score: 86, change: { ratio: 1.05, p_down: 0.05, p_up: 0.1 },
    profile: { payer: 'topup', subscription_until: null, segment: 'settled', value_class: 'A', value_share: 0.5, paid_30d: 40, rhythm: 'any',
      client: { name: 'Claude Code', share: 0.9 }, model: { name: 'example-model', share: 0.8 } },
    level: 2, level_progress: 0.4, lifetime_points: 2600, points_30d: 900,
    engagement: { contribution_30d: 700, qualifying_weeks: 2, lifetime_weeks: 3, commitment: 1, tenure_days: 40 },
    expected_daily_spend: 1.5, mean_active_day: 2.2, balance_share: 1, active_days_30d: 20,
    spend_30d: 45, last_active_day: '2026-12-09T16:00:00Z', history_days: 50,
    daily_balance_spend: 1.4, runway_days: 14.3, topups: 3, topup_total: 60, last_topup_at: '2026-12-01T08:00:00Z', typical_topup: 20,
    topup_hazard_today: 0.02,
    forecast: {
      p_active_7d: 0.99, p_active_30d: 1, active_days_7d: 6, active_days_30d: 25.4,
      topup_cdf: Array.from({ length: 30 }, (_, k) => Math.min(0.9, 0.02 * (k + 1))), p_topup_1d: 0.02, p_topup_7d: 0.14, p_topup_7d_low: 0.08, p_topup_7d_high: 0.22, p_topup_30d: 0.6,
      next_topup_days: 25.5, topups_7d: 0.2, topups_30d: 0.9, topup_amount_30d: { mean: 18, p10: 0, p50: 20, p90: 40 },
      spend_7d: { mean: 10, p10: 4, p50: 9, p90: 17 }, spend_30d: { mean: 45, p10: 30, p50: 44, p90: 62 },
      balance_spend_30d: { mean: 45, p10: 30, p50: 44, p90: 62 }, p_deplete_7d: 0.05, p_deplete_30d: 0.7, depletion_days: 14,
    },
    drivers: [{ feature: 'balance', effect: -0.4, value: 20 }],
    ...overrides,
  }
}

const urgent = customer({
  user_id: 2, email: 'urgent@example.test', username: '', balance: 1.2, runway_days: 0.6, condition: 'cooling',
  change: { ratio: 0.3, p_down: 0.94, p_up: 0 },
  profile: { ...customer().profile, segment: 'recall', value_class: 'B', value_share: 0.3 },
  forecast: { ...customer().forecast, p_topup_1d: 0.3, p_topup_7d: 0.81, p_topup_7d_low: 0.7, p_topup_7d_high: 0.9, next_topup_days: 2.2, p_deplete_7d: 0.95 },
  drivers: [{ feature: 'balance', effect: 1.1, value: 1.2 }, { feature: 'frequency', effect: 0.6, value: 6.2 }],
})

const silent = customer({ user_id: 3, email: 'quiet@example.test', condition: 'quiet', runway_days: null, change: null, topups: 0, last_topup_at: null,
  profile: { ...customer().profile, payer: 'trial', segment: 'trial_over', value_class: 'C', value_share: 0.2 },
  forecast: { ...customer().forecast, p_active_7d: 0.2, active_days_7d: 0.3, p_topup_7d: 0.01, next_topup_days: null, spend_30d: { mean: 1, p10: 0, p50: 0, p90: 4 } } })

function overview(customers: EngagementCustomer[]): EngagementOverview {
  const score = { predictions: 397, events: 81, customers: 20, brier: 0.147, base_brier: 0.164, skill: 0.1, skill_low: -0.07, skill_high: 0.23, auc: 0.79, expected: 119, observed: 81 }
  const held = { windows: 1344, raw: 0.53, checked: 0.798, margin: { low: 0.2, high: 0.78 } }
  return {
    computed_at: '2026-12-10T01:00:00Z', ledger_through: '2026-12-10T00:59:00Z', paths: 2000,
    summary: { registered: 17, customers: customers.length, active_7d: 2, expected_active_7d: 2.2, expected_topups_7d: 0.96, expected_topups_30d: 1.8,
      topup_amount_30d: { mean: 30, p10: 10, p50: 28, p90: 60 }, spend_30d: { mean: 120, p10: 90, p50: 118, p90: 300 },
      balance_spend_30d: { mean: 100, p10: 70, p50: 98, p90: 240 }, paid_last_30d: 80, balances: 21.2, likely_topup_7d: 1, deplete_7d: 1 },
    model: {
      fitted_at: '2026-12-10T00:50:00Z', version: 'engagement-forecast-3',
      activity: { features: ['rate', 'idle', 'paid'], coefficients: [0.5, 1.35, -0.31, 0.31], standard_errors: [0.15, 0.24, 0.23, 0.09],
        mean: [0.6, 0.6, 0.6], scale: [1.5, 0.9, 0.5], rows: 708, events: 415, users: 20, base_rate: 0.586, full: true },
      topup: { features: ['frequency', 'burn', 'balance'], coefficients: [-3, 0.83, 0.38, -0.65], standard_errors: [0.25, 0.27, 0.33, 0.09],
        mean: null, scale: null, rows: 378, events: 30, users: 20, base_rate: 0.079, full: true },
      backtest: { cutoffs: 45, activity: { ...score, skill: 0.29, skill_low: 0.13, skill_high: 0.39 }, topup: score, spend: held, total_spend: held, total_topup: held },
      payments_since: '2026-11-01T16:00:00Z', typical_topup: 14.99, balance_share: 0.37,
      windows: { training_days: 90, activity_half_life_days: 3, spend_half_life_days: 7, horizon_days: 30 },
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
    getOverview.mockResolvedValue(overview([customer(), urgent, silent]))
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
    expect(model.get('summary').text()).toContain('engagement-forecast-3')
    expect(model.get('summary').text()).toContain('engagement.model.better{"value":"10%"}')
    // Each error is said with how sure it is; an interval that reaches past nothing says so.
    const fit = model.findAll('[data-testid="engagement-model-fit"] > div').map((figure) => figure.findAll('dd').map((dd) => dd.text()))
    expect(fit.map(([value]) => value)).toEqual(['engagement.model.less{"value":"29%"}', 'engagement.model.less{"value":"10%"}', '80%', 'engagement.detail.days{"count":45}'])
    expect(fit[1]![1]).toBe('engagement.model.skillRange{"low":"−7%","high":"23%"}')
    expect(wrapper.get('[data-testid="engagement-stat-topups-7d"]').text()).toContain('engagement.people{"count":"1.0"}')
    expect(wrapper.get('[data-testid="engagement-stat-amount-30d"]').text()).toContain('¥210')
    expect(wrapper.get('[data-testid="engagement-stat-spend-30d"]').text()).toContain('¥630 – ¥2,100')
    expect(wrapper.findAll('[data-testid="engagement-coefficients"] dd').map((dd) => dd.text())).toEqual(['+1.35 ± 0.24', '−0.31 ± 0.23', '+0.31 ± 0.09', '+0.83 ± 0.27', '+0.38 ± 0.33', '−0.65 ± 0.09'])
  })

  it('lists customers with their chance, state and profile, and filters them', async () => {
    const wrapper = await mountPage()
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(3)
    expect(wrapper.get('[data-testid="engagement-p7-2"]').text()).toBe('81%')
    expect(wrapper.findAll('[data-testid="engagement-profile"]').map((line) => line.text())[1]).toBe('engagement.profileLine{"payer":"engagement.payers.topup","value":"B"}')
    // What the chance rests on is said where the chance stands.
    expect(wrapper.get('[data-testid="engagement-p7-2"]').element.parentElement!.title.split('\n')).toEqual(
      ['engagement.stats.interval 70% – 90%', '↑ engagement.drivers.balance{"value":"¥8.40"}', '↑ engagement.drivers.frequency{"value":"6.2"}'])
    await wrapper.get('[data-testid="engagement-filter-likely"]').trigger('click')
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(1)
    await wrapper.get('[data-testid="engagement-filter-recall"]').trigger('click')
    expect(wrapper.findAll('[data-test="row"]').map((row) => row.text())).toEqual([expect.stringContaining('urgent@example.test')])
    await wrapper.get('[data-testid="engagement-filter-convert"]').trigger('click')
    expect(wrapper.findAll('[data-test="row"]')).toHaveLength(0)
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
    const states = conditionBreakdown([first, second, silent])
    expect(states.reduce((sum, state) => sum + state.count, 0)).toBe(3)
    expect(states.reduce((sum, state) => sum + state.share, 0)).toBeCloseTo(1)
    expect(states.find((state) => state.key === 'steady')?.count).toBe(2)
    expect(conditionBreakdown([]).every((state) => state.share === 0)).toBe(true)
    expect(segmentBreakdown([first, urgent, silent]).filter((group) => group.count).map((group) => group.key)).toEqual(['settled', 'recall', 'trial_over'])
  })

  it('never calls a forecast certain, and finds the longest name as it is set', () => {
    expect([0, 0.004, 0.42, 0.996, 1, null].map(chance)).toEqual(['<1%', '<1%', '42%', '>99%', '>99%', '—'])
    expect([0, 1].map(percent)).toEqual(['0%', '100%'])
    expect(widest(['付费 · 升温', '付费 · 沉睡或流失', '未启用'])).toBe('付费 · 沉睡或流失')
    expect(widest(['Payer, rising', 'Payer, quiet or lapsed'])).toBe('Payer, quiet or lapsed')
    expect(widest([])).toBe('')
  })

  it('adds the expected spend up from the largest customer down', () => {
    const of = (mean: number) => customer({ forecast: { ...customer().forecast, spend_30d: { mean, p10: 0, p50: mean, p90: mean } } })
    expect(spendConcentration([of(10), of(60), of(30)])).toEqual([0.6, 0.9, 1])
    expect(spendConcentration([of(0)])).toEqual([0])
    expect(spendConcentration([])).toEqual([])
    expect(valueClassShare([customer(), urgent, silent], 'A')).toEqual({ count: 1, share: 0.5 })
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
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    expect(driverText(t, { feature: 'frequency', effect: -0.3, value: 40.2 }, 1)).toBe('engagement.drivers.frequency{"value":"40"}')
    // Without a top-up there is no rhythm to state, only that there was none.
    expect(driverText(t, { feature: 'frequency', effect: -0.3, value: 14 }, 0)).toBe('engagement.neverToppedUp')
    expect(driverText(t, { feature: 'burn', effect: 0.3, value: 2 }, 0)).toBe('engagement.drivers.burn{"value":"¥14.00"}')
    expect(rangeCny({ mean: 0, p10: 0, p50: 0, p90: 1000 })).toBe('¥0 – ¥7,000')
    currencyRate.value = null
    expect(hoursRange([21, 22, 23])).toBe('21:00–24:00')
    expect(hoursRange(null)).toBe('—')
  })

  it('marks a state as every other list does: filled, a triangle, a cross, an empty square', () => {
    expect((['rising', 'steady', 'new', 'cooling', 'quiet', 'lapsed', 'not_started'] as const).map(conditionBadge))
      .toEqual(['badge-success', 'badge-success', 'badge-success', 'badge-warning', 'badge-danger', 'badge-danger', 'badge-gray'])
  })

  it('files customers under the filters', () => {
    expect(matchesFilter(urgent, 'likely')).toBe(true)
    expect(matchesFilter(urgent, 'deplete')).toBe(true)
    expect(matchesFilter(customer(), 'deplete')).toBe(false)
    expect(matchesFilter(urgent, 'recall')).toBe(true)
    expect(matchesFilter(silent, 'recall')).toBe(false)
    expect(matchesFilter(customer({ profile: { ...customer().profile, segment: 'convert' } }), 'convert')).toBe(true)
    expect(matchesFilter(customer(), 'all')).toBe(true)
  })
})
