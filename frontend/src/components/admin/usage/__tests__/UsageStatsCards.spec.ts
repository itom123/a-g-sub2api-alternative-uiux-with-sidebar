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

/** What every room says, by its key, in the order of the page. */
const rooms = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('[data-figure]').map((room) => [room.attributes('data-figure'), room.get('dd').text()])
const columns = (wrapper: ReturnType<typeof mount>) => (wrapper.get('[data-testid="usage-summary"]').element as HTMLElement).style.getPropertyValue('--ag-rooms')

describe('UsageStatsCards', () => {
  it('gives every figure a room of its own with nothing under it (owner, 7 December): two rows of four, for an admin three of three', () => {
    const customer = mount(UsageStatsCards, { props: { stats, showAccountCost: false } })
    expect(columns(customer)).toBe('4')
    expect(rooms(customer)).toEqual([
      ['cost', '¥0.00'], ['requests', '1'], ['tokens', '184'], ['duration', '250ms'],
      ['standard', '¥0.00'], ['input', '100'], ['output', '50'], ['cache', '34'],
    ])
    const admin = mount(UsageStatsCards, { props: { stats } })
    expect(columns(admin)).toBe('3')
    expect(rooms(admin).map(([key]) => key)).toEqual(['cost', 'account', 'standard', 'requests', 'tokens', 'duration', 'input', 'output', 'cache'])
    for (const wrapper of [customer, admin]) {
      // Its name says what the standard price is; a line through a figure only makes it hard to read.
      expect(wrapper.find('.line-through').exists()).toBe(false)
      expect(wrapper.find('.ag-figure-note').exists()).toBe(false)
      expect(wrapper.findAll('[data-figure]').every((room) => room.element.children.length === 2)).toBe(true)
    }
    // A server that does not know the cost leaves no hole.
    const { total_account_cost: _unknown, ...older } = stats
    const without = mount(UsageStatsCards, { props: { stats: older as typeof stats } })
    expect(columns(without)).toBe('4')
    expect(rooms(without)).toHaveLength(8)
  })
  it.each([[0, 0, '0', '0ms'], [1000, 999, '1.00K', '999ms'], [6893947355, 13206.111, '6.89B', '13.21s']])('preserves the usage-page display contract for %s tokens', (tokens, duration, tokenText, durationText) => {
    const wrapper = mount(UsageStatsCards, { props: { stats: { ...stats, total_tokens: tokens, average_duration_ms: duration } } })
    expect(wrapper.text()).toContain(tokenText)
    expect(wrapper.text()).toContain(durationText)
  })
  it('claims no figure before it is known, and no speed where nothing was asked', async () => {
    const wrapper = mount(UsageStatsCards, { props: { stats: null } })
    expect(rooms(wrapper).map(([, value]) => value)).toEqual(Array(9).fill('—'))
    expect(wrapper.find('[tabindex="0"]').exists()).toBe(false)
    // A range without a request is known: nothing was spent, and there is no average to give.
    await wrapper.setProps({ stats: { ...stats, total_requests: 0, total_tokens: 0, total_actual_cost: 0, average_duration_ms: 0 } })
    expect(Object.fromEntries(rooms(wrapper))).toMatchObject({ cost: '¥0.00', requests: '0', tokens: '0', duration: '—' })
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

    const trigger = wrapper.get('[data-figure="tokens"] [tabindex="0"]')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    await trigger.trigger(event)
    const text = wrapper.text()
    expect(trigger.attributes('aria-describedby')).toBe(wrapper.get('[role="tooltip"]').attributes('id'))
    expect(trigger.text()).toContain('184')
    expect(wrapper.get('[data-figure="cache"] dd').text()).toBe('34')
    // The other half of the tokens is named beside it, so the four add up to the figure.
    expect(text).toMatch(/In\s*100/)
    expect(text).toMatch(/Out\s*50/)
    expect(text).toContain('Cache Creation')
    expect(text).toContain('12')
    expect(text).toContain('Cache Read')
    expect(text).toContain('22')
    await trigger.trigger(event === 'mouseenter' ? 'mouseleave' : 'focusout')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('reads the headline cost short and keeps the exact cost bases in its hint', async () => {
    const wrapper = mount(UsageStatsCards, { props: { stats: { ...stats, total_actual_cost: 847.3272, total_cost: 3804.6516, total_account_cost: 3804.6516 } }, global: { stubs: { Teleport: true } } })
    expect(rooms(wrapper).slice(0, 3)).toEqual([['cost', '¥847.33'], ['account', '¥3,804.65'], ['standard', '¥3,804.65']])
    await wrapper.get('[data-figure="cost"] [tabindex="0"]').trigger('focusin')
    const exact = Object.fromEntries(wrapper.findAll('[role="tooltip"] dl > div').map((line) => [line.get('dt').text(), line.get('dd').text()]))
    expect(exact).toEqual({ 'usage.actualCost': '¥847.3272', Cost: '¥3,804.6516', Standard: '¥3,804.6516' })
    await wrapper.setProps({ leftOut: 'subscriptions' })
    expect(wrapper.findAll('[role="tooltip"] dl > div').at(-1)!.text()).toBe('admin.dashboard.leftOutsubscriptions')
    wrapper.unmount()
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
    expect(wrapper.text()).not.toContain('Cache Creation')
    wrapper.unmount()
  })
})
