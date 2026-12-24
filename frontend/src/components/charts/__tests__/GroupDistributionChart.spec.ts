import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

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

const getUserBreakdown = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin/dashboard', () => ({ getUserBreakdown }))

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

  const bars = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('[data-testid="group-share-bars"] tbody tr').map((row) => row.get('.ag-share-name').text() + row.get('.ag-share-of').text())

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

  it('opens a group into its users in place, asks for that group only, and folds again', async () => {
    getUserBreakdown.mockResolvedValue({ users: [{ user_id: 7, email: 'user@example.com', requests: 5, total_tokens: 600, cost: 1, actual_cost: 0.1, account_cost: 0.9 }] })
    const wrapper = mount(GroupDistributionChart, {
      props: { groupStats: [...groupStats, { group_id: 0, group_name: '', requests: 1, total_tokens: 10, cost: 0, actual_cost: 0 }], startDate: '2026-12-01', endDate: '2026-12-02', filters: { user_id: 9 } },
      global: { stubs: { LoadingSpinner: true } },
    })
    const [first] = wrapper.findAll('button.ag-distribution-trigger')
    // What belongs to no group has nothing to open.
    expect(wrapper.findAll('button.ag-distribution-trigger')).toHaveLength(2)
    expect(first!.attributes('aria-expanded')).toBe('false')
    await first!.trigger('click')
    await flushPromises()
    expect(getUserBreakdown).toHaveBeenCalledTimes(1)
    expect(getUserBreakdown.mock.calls[0]![0]).toMatchObject({ group_id: 1, start_date: '2026-12-01', end_date: '2026-12-02', user_id: 9 })
    expect(first!.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('tr.ag-breakdown-row').text()).toContain('user@example.com')
    await first!.trigger('click')
    expect(wrapper.find('tr.ag-breakdown-row').exists()).toBe(false)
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
    // Name, share, requests, tokens, actual, standard.
    expect(wrapper.findAll('thead th')).toHaveLength(6)
    expect(wrapper.findAll('tbody tr')[0].findAll('td')).toHaveLength(6)
  })
})
