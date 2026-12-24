import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UserDashboardConsistency from '../UserDashboardConsistency.vue'
import type { DashboardConsistency } from '../types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const summary: DashboardConsistency = { activeDays30: 5, callsPerActiveDay: 2.5, tokensPerCall: 120, trend7d: 'up', recentCalls: 10, priorCalls: 8 }

describe('UserDashboardConsistency', () => {
  it('shows self-only consistency metrics and trend', async () => {
    const wrapper = mount(UserDashboardConsistency, { props: { summary, loading: false }, global: { stubs: { LoadingSpinner: true } } })
    // These are always thirty days, whatever range the page is set to, so the name says so.
    expect(wrapper.get('h3').text()).toBe('accountInsights.consistency.title · accountInsights.runway.bases.rolling30')
    expect(wrapper.text()).toContain('5')
    expect(wrapper.text()).toContain('3')
    expect(wrapper.text()).toContain('120')
    expect(wrapper.text()).toContain('accountInsights.consistency.up')
    expect(wrapper.get('[data-rhythm="recentCalls"]').text()).toContain('10')
    expect(wrapper.get('[data-rhythm="priorCalls"]').text()).toContain('8')
    expect(wrapper.get('[data-testid="consistency-activeRate"]').text()).toContain('16.7%')
    // Six figures in thirds; with the thirty days' spend and tokens they are eight, in quarters. No row is left part-filled.
    const figures = () => wrapper.findAll('.account-consistency-metrics > div').length
    const columns = () => (wrapper.get('.account-consistency-metrics').element as HTMLElement).style.getPropertyValue('--ag-rooms')
    expect([figures(), columns()]).toEqual([6, '3'])
    await wrapper.setProps({ rolling: { actualCostUsd: 3, totalTokens: 600 } as never })
    expect([figures(), columns()]).toEqual([8, '4'])
    expect(wrapper.get('[data-testid="consistency-tokens"]').text()).toContain('600')
    expect(wrapper.text()).not.toMatch(/team|peer|other user/i)
  })

  it('ends with the last 7 days against the 7 before on one scale', async () => {
    const wrapper = mount(UserDashboardConsistency, { props: { summary, loading: false }, global: { stubs: { LoadingSpinner: true } } })
    const rows = wrapper.findAll('[data-testid="consistency-rhythm"] [data-rhythm]')
    expect(rows.map((row) => row.attributes('data-rhythm'))).toEqual(['recentCalls', 'priorCalls'])
    expect(rows[0].text()).toContain('10')
    expect(rows[1].text()).toContain('8')
    expect(rows[0].get('.ag-usage-meter > span').attributes('style')).toContain('width: 100%')
    expect(rows[1].get('.ag-usage-meter > span').attributes('style')).toContain('width: 80%')
    await wrapper.setProps({ summary: { ...summary, recentCalls: null, priorCalls: 0 } })
    const empty = wrapper.findAll('[data-testid="consistency-rhythm"] .ag-usage-meter > span')
    expect(empty.map((bar) => bar.attributes('style'))).toEqual(['width: 0%;', 'width: 0%;'])
  })

  it('distinguishes loading and no-data states', async () => {
    const wrapper = mount(UserDashboardConsistency, { props: { summary: null, loading: true }, global: { stubs: { LoadingSpinner: true } } })
    expect(wrapper.findComponent({ name: 'LoadingSpinner' }).exists()).toBe(true)
    await wrapper.setProps({ loading: false })
    expect(wrapper.text()).toContain('accountInsights.consistency.noData')
  })
})
