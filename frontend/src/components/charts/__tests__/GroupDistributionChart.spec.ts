import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import GroupDistributionChart from '../GroupDistributionChart.vue'

const messages: Record<string, string> = {
  'admin.dashboard.groupDistribution': 'Group Distribution',
  'admin.dashboard.group': 'Group',
  'admin.dashboard.noGroup': 'No Group',
  'admin.dashboard.requests': 'Requests',
  'admin.dashboard.tokens': 'Tokens',
  'admin.dashboard.actual': 'Actual',
  'admin.dashboard.accountCost': 'Account Cost',
  'admin.dashboard.standard': 'Standard',
  'admin.dashboard.metricTokens': 'By Tokens',
  'admin.dashboard.metricActualCost': 'By Actual Cost',
  'admin.dashboard.noDataAvailable': 'No data available',
}

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => messages[key] ?? key,
    }),
  }
})


vi.mock('vue-chartjs', () => ({
  Doughnut: {
    props: ['data'],
    template: '<div class="chart-data">{{ JSON.stringify(data) }}</div>',
  },
}))

describe('GroupDistributionChart', () => {
  const groupStats = [
    {
      group_id: 1,
      group_name: 'group-a',
      requests: 9,
      total_tokens: 1200,
      cost: 1.8,
      actual_cost: 0.1,
    },
    {
      group_id: 2,
      group_name: 'group-b',
      requests: 4,
      total_tokens: 600,
      cost: 0.7,
      actual_cost: 0.9,
    },
  ]

  const bars = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('[data-testid="group-share-bars"] > div').map((bar) => bar.text())

  it('uses total_tokens and token ordering by default', () => {
    const wrapper = mount(GroupDistributionChart, {
      props: {
        groupStats,
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    // Each group's share as a bar, in the table's order (owner, 6 December: no donut, no scroll box).
    expect(bars(wrapper)).toEqual(['group-a66.7%', 'group-b33.3%'])
    expect(wrapper.findAll('.ag-share-meter')).toHaveLength(2)

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('group-a')
    expect(rows[1].text()).toContain('group-b')
  })

  it('uses actual_cost and reorders rows in actual cost mode', () => {
    const wrapper = mount(GroupDistributionChart, {
      props: {
        groupStats,
        metric: 'actual_cost',
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    expect(bars(wrapper)).toEqual(['group-b90.0%', 'group-a10.0%'])

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0].text()).toContain('group-b')
    expect(rows[1].text()).toContain('group-a')
  })

  it('lists every group in the table, however many there are, and names the ungrouped share', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ group_id: i, group_name: i ? `group-${i}` : '', requests: 1, total_tokens: 100 - i, cost: 1, actual_cost: 1 }))
    const wrapper = mount(GroupDistributionChart, { props: { groupStats: many }, global: { stubs: { LoadingSpinner: true } } })
    expect(wrapper.findAll('tbody tr')).toHaveLength(9)
    expect(wrapper.find('.max-h-48').exists()).toBe(false)
    expect(bars(wrapper)).toContain('No Group11.6%')
  })

  it('keeps the donut for the account page side card (layout="donut")', () => {
    const wrapper = mount(GroupDistributionChart, { props: { groupStats, layout: 'donut' }, global: { stubs: { LoadingSpinner: true } } })
    const chartData = JSON.parse(wrapper.find('.chart-data').text())
    expect(chartData.labels).toEqual(['group-a', 'group-b'])
    expect(chartData.datasets[0].data).toEqual([1200, 600])
    expect(wrapper.find('[data-testid="group-share-bars"]').exists()).toBe(false)
  })

  it('can hide account cost for user usage stats without account_cost', () => {
    const wrapper = mount(GroupDistributionChart, {
      props: {
        groupStats,
        showAccountCost: false,
      },
      global: {
        stubs: {
          LoadingSpinner: true,
        },
      },
    })

    expect(wrapper.text()).not.toContain('Account Cost')
    expect(wrapper.findAll('thead th')).toHaveLength(5)
    expect(wrapper.findAll('tbody tr')[0].findAll('td')).toHaveLength(5)
  })
})
