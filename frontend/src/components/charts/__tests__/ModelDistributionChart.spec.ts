import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import Select from '@/components/common/Select.vue'
import ModelDistributionChart from '../ModelDistributionChart.vue'

const messages: Record<string, string> = {
  'admin.dashboard.modelDistribution': 'Model Distribution',
  'admin.dashboard.spendingRankingTitle': 'User Spending Ranking',
  'admin.dashboard.viewModelDistribution': 'Model Distribution',
  'admin.dashboard.viewSpendingRanking': 'User Spending Ranking',
  'admin.dashboard.spendingRankingUser': 'User',
  'admin.dashboard.spendingRankingRequests': 'Requests',
  'admin.dashboard.spendingRankingTokens': 'Tokens',
  'admin.dashboard.spendingRankingSpend': 'Spend',
  'admin.dashboard.spendingRankingOther': 'Others',
  'admin.dashboard.model': 'Model',
  'admin.dashboard.requests': 'Requests',
  'admin.dashboard.tokens': 'Tokens',
  'admin.dashboard.actual': 'Actual',
  'admin.dashboard.accountCost': 'Account Cost',
  'admin.dashboard.standard': 'Standard',
  'admin.dashboard.metricTokens': 'By Tokens',
  'admin.dashboard.metricActualCost': 'By Actual Cost',
  'admin.dashboard.noDataAvailable': 'No data available',
  'admin.dashboard.viewSwitch': 'View',
  'admin.redeem.userPrefix': 'User #{id}',
}

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) => {
        const message = messages[key] ?? key
        return params
          ? message.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))
          : message
      },
    }),
  }
})

const getUserBreakdown = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin/dashboard', () => ({ getUserBreakdown }))

describe('ModelDistributionChart', () => {
  const modelStats = [
    {
      model: 'model-a',
      requests: 8,
      input_tokens: 100,
      output_tokens: 50,
      cache_creation_tokens: 0,
      cache_read_tokens: 0,
      total_tokens: 1000,
      cost: 1.5,
      actual_cost: 0.2,
    },
    {
      model: 'model-b',
      requests: 3,
      input_tokens: 40,
      output_tokens: 20,
      cache_creation_tokens: 0,
      cache_read_tokens: 0,
      total_tokens: 500,
      cost: 0.5,
      actual_cost: 1.4,
    },
  ]

  it('shows full-width shares including tiny models and recalculates them for spending', async () => {
    const wrapper = mount(ModelDistributionChart, {
      props: { modelStats: [...modelStats, { ...modelStats[0], model: 'tiny-model-with-a-complete-name', total_tokens: 1, actual_cost: 0 }], enableBreakdown: false },
      global: { stubs: { LoadingSpinner: true } }
    })
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.findAll('[role="img"]').map(e => e.attributes('aria-label'))).toEqual(['model-a: 66.6%', 'model-b: 33.3%', 'tiny-model-with-a-complete-name: <0.1%'])
    await wrapper.setProps({ metric: 'actual_cost' })
    expect(wrapper.findAll('[role="img"]').map(e => e.attributes('aria-label'))).toEqual(['model-b: 87.5%', 'model-a: 12.5%', 'tiny-model-with-a-complete-name: 0.0%'])
    await wrapper.setProps({ modelStats: modelStats.map(m => ({ ...m, actual_cost: 0 })) })
    expect(wrapper.findAll('[role="img"]').every(e => e.attributes('aria-label')?.endsWith('0.0%'))).toBe(true)
  })

  it('beside the choice of the list, names the models on the right by what was asked for or what answered', async () => {
    const wrapper = mount(ModelDistributionChart, {
      props: { modelStats, source: 'upstream', showSourceToggle: true, enableRankingView: true, enableBreakdown: false },
      global: { stubs: { LoadingSpinner: true } }
    })
    // One list that already goes by the chosen name is enough.
    expect(wrapper.findAll('[role="img"]')).toHaveLength(2)
    const [view, source] = wrapper.findAllComponents(Select)
    expect(source!.props('modelValue')).toBe('upstream')
    expect((source!.props('options') as Array<{ value: string }>).map((option) => option.value)).toEqual(['requested', 'upstream', 'mapping'])
    source!.vm.$emit('update:modelValue', 'requested')
    expect(wrapper.emitted('update:source')).toEqual([['requested']])
    expect(wrapper.emitted('update:metric')).toBeUndefined()
    // Users have no model: there the choice is gone.
    view!.vm.$emit('update:modelValue', 'spending_ranking')
    await flushPromises()
    expect(wrapper.findAllComponents(Select)).toHaveLength(1)
  })

  it('asks for the users of a model by the name it stands under, and closes them when the name changes', async () => {
    getUserBreakdown.mockReset()
    getUserBreakdown.mockResolvedValue({ users: [] })
    const wrapper = mount(ModelDistributionChart, {
      props: { modelStats: [], upstreamModelStats: modelStats, source: 'upstream', showSourceToggle: true, filters: { account_id: 7 }, startDate: '2026-11-29', endDate: '2026-12-28' },
      global: { stubs: { LoadingSpinner: true } }
    })
    await wrapper.get('tbody button').trigger('click')
    await flushPromises()
    expect(getUserBreakdown).toHaveBeenCalledWith({ account_id: 7, start_date: '2026-11-29', end_date: '2026-12-28', model: 'model-a', model_source: 'upstream' })
    expect(wrapper.find('tr.ag-breakdown-row').exists()).toBe(true)
    await wrapper.setProps({ source: 'requested', modelStats })
    expect(wrapper.find('tr.ag-breakdown-row').exists()).toBe(false)
  })

  it('places user breakdown rows in the parent table columns', async () => {
    getUserBreakdown.mockResolvedValue({
      users: [{ user_id: 7, email: 'user@example.com', requests: 5, total_tokens: 600, cost: 1, actual_cost: 0.1, account_cost: 0.9 }],
    })
    const wrapper = mount(ModelDistributionChart, {
      props: { modelStats },
      global: { stubs: { LoadingSpinner: true } }
    })
    await wrapper.find('tbody tr').trigger('click')
    await flushPromises()

    const breakdown = wrapper.find('tbody > tr.ag-breakdown-row')
    expect(breakdown.find('table').exists()).toBe(false)
    const cells = breakdown.findAll('td')
    expect(cells[0].text()).toBe('user@example.com')
    // The label covers the model and share columns; each metric keeps its own column.
    expect(cells[0].attributes('colspan')).toBe('2')
    expect(cells.length + 1).toBe(wrapper.findAll('thead th').length)
  })

  it('uses total_tokens and token ordering by default', () => {
    const wrapper = mount(ModelDistributionChart, {
      props: {
        modelStats,
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.findAll('[role=img]').map(x => x.attributes('aria-label'))).toEqual(['model-a: 66.7%', 'model-b: 33.3%'])

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('model-a')
    expect(rows[1].text()).toContain('model-b')

    expect(rows[0].text()).toContain('1.00K')
  })

  it('uses actual_cost and reorders rows in actual cost mode', () => {
    const wrapper = mount(ModelDistributionChart, {
      props: {
        modelStats,
        metric: 'actual_cost',
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    expect(wrapper.findAll('[role=img]').map(x => x.attributes('aria-label'))).toEqual(['model-b: 87.5%', 'model-a: 12.5%'])

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('model-b')
    expect(rows[1].text()).toContain('model-a')

    expect(rows[0].text()).toContain('¥1.40')
  })

  it('can hide account cost for user usage stats without account_cost', () => {
    const wrapper = mount(ModelDistributionChart, {
      props: {
        modelStats,
        showAccountCost: false,
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    expect(wrapper.text()).not.toContain('Account Cost')
    // Name, share, requests, tokens, actual, standard.
    expect(wrapper.findAll('thead th')).toHaveLength(6)
    expect(wrapper.findAll('tbody tr')[0].findAll('td')).toHaveLength(6)
  })

  it('uses the dashboard user label policy and closes the ranking with a row for everyone else', async () => {
    const wrapper = mount(ModelDistributionChart, {
      props: {
        modelStats: [],
        enableRankingView: true,
        rankingItems: [
          { user_id: 1, email: 'alpha@example.com', username: 'alpha', actual_cost: 12, requests: 10, tokens: 1000 },
          { user_id: 2, email: 'beta@example.com', username: '   ', actual_cost: 8, requests: 6, tokens: 600 },
          { user_id: 3, email: '   ', username: '', actual_cost: 0, requests: 0, tokens: 0 },
        ],
        rankingTotalActualCost: 30,
        rankingTotalRequests: 20,
        rankingTotalTokens: 2000,
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    const view = wrapper.getComponent(Select)
    expect(view.props('ariaLabel')).toBe('View')
    expect((view.props('options') as Array<{ label: string }>).map((option) => option.label)).toEqual(['Model Distribution', 'User Spending Ranking'])
    view.vm.$emit('update:modelValue', 'spending_ranking')
    await wrapper.vm.$nextTick()

    // Shares of the whole spend, so the bars add up with everyone else's.
    expect(wrapper.findAll('[role=img]').map((bar) => bar.attributes('aria-label'))).toEqual([
      'alpha: 40.0%', 'beta@example.com: 26.7%', 'User #3: 0.0%', 'Others: 33.3%',
    ])
    // A user leads to their records; the rest is nobody in particular.
    expect(wrapper.findAll('tbody tr').map((row) => row.find('button').exists())).toEqual([true, true, true, false])
    await wrapper.get('tbody tr button').trigger('click')
    expect(wrapper.emitted('ranking-click')?.[0]?.[0]).toMatchObject({ user_id: 1 })

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(4)
    expect(rows[0].text()).toContain('alpha')
    expect(rows[0].text()).not.toContain('alpha@example.com')
    expect(rows[1].text()).toContain('beta@example.com')
    expect(rows[2].text()).toContain('User #3')
    expect(rows[3].text()).toContain('Others')
    expect(rows[3].text()).toContain('4')
    expect(rows[3].text()).toContain('400')
    expect(rows[3].text()).toContain('¥10.00')
  })
})
