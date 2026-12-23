import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import UsageStatsCards from '../UsageStatsCards.vue'

const messages: Record<string, string> = {
  'usage.totalRequests': 'Total Requests',
  'usage.inSelectedRange': 'in selected range',
  'usage.totalTokens': 'Total Tokens',
  'usage.in': 'In',
  'usage.out': 'Out',
  'usage.cacheTotal': 'Cache',
  'usage.cacheBreakdown': 'Cache Token Breakdown',
  'usage.cacheCreationTokensLabel': 'Cache Creation',
  'usage.cacheReadTokensLabel': 'Cache Read',
  'usage.totalCost': 'Total Cost',
  'usage.accountCost': 'Cost',
  'usage.standardCost': 'Standard',
  'usage.avgDuration': 'Avg Duration',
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

const stats = {
  total_requests: 1,
  total_input_tokens: 100,
  total_output_tokens: 50,
  total_cache_tokens: 34,
  total_cache_creation_tokens: 12,
  total_cache_read_tokens: 22,
  total_tokens: 184,
  total_cost: 0.001,
  total_actual_cost: 0.001,
  total_account_cost: 0.001,
  average_duration_ms: 250,
}

describe('UsageStatsCards', () => {
  it.each([[0, 0, '0', '0ms'], [1000, 999, '1.00K', '999ms'], [6893947355, 13206.111, '6.89B', '13.21s']])('preserves the usage-page display contract for %s tokens', (tokens, duration, tokenText, durationText) => {
    const wrapper = mount(UsageStatsCards, { props: { stats: { ...stats, total_tokens: tokens, average_duration_ms: duration } } })
    expect(wrapper.text()).toContain(tokenText)
    expect(wrapper.text()).toContain(durationText)
  })
  it('preserves the usage page zero-value fallback when stats are absent', () => {
    const wrapper = mount(UsageStatsCards, { props: { stats: null } })
    expect(wrapper.text()).toContain('0ms')
    expect(wrapper.text()).toContain('Total Tokens0')
  })
  it.each(['mouseenter', 'focusin'])('shows cache token breakdown values on %s', async (event) => {
    const wrapper = mount(UsageStatsCards, {
      props: {
        stats,
      },
      global: {
        stubs: {
          Icon: true,
          Teleport: true,
        },
      },
    })

    const trigger = wrapper.get('[data-testid="usage-token-breakdown"] [tabindex="0"]')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    await trigger.trigger(event)
    const text = wrapper.text()
    expect(trigger.attributes('aria-describedby')).toBe(wrapper.get('[role="tooltip"]').attributes('id'))
    expect(wrapper.get('[data-testid="usage-token-breakdown"]').text()).toContain('34')
    expect(text).toContain('Cache')
    expect(text).toContain('Cache Token Breakdown')
    expect(text).toContain('Cache Creation')
    expect(text).toContain('12')
    expect(text).toContain('Cache Read')
    expect(text).toContain('22')
    await trigger.trigger(event === 'mouseenter' ? 'mouseleave' : 'focusout')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('reads the headline cost short and keeps the exact cost bases in the cost list', () => {
    const wrapper = mount(UsageStatsCards, { props: { stats: { ...stats, total_actual_cost: 847.3272, total_cost: 3804.6516, total_account_cost: 3804.6516 } } })
    expect(wrapper.get('[data-figure="cost"] dd').text()).toBe('¥847.33')
    const costs = wrapper.get('[data-testid="usage-cost-breakdown"]').text()
    expect(costs).toContain('¥847.3272')
    expect(costs).toContain('Cost¥3804.6516')
    expect(costs).toContain('Standard¥3804.6516')
  })

  it('keeps the cache tooltip out of the layout while it is hidden', () => {
    const wrapper = mount(UsageStatsCards, {
      props: {
        stats,
      },
      global: {
        stubs: {
          Icon: true,
          Teleport: true,
        },
      },
    })

    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Cache Token Breakdown')
    wrapper.unmount()
  })
})
