import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import UserDashboardRefreshControl from '../UserDashboardRefreshControl.vue'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))
describe('UserDashboardRefreshControl', () => {
  it('renders all five refresh choices and the selected value', () => {
    const w = mount(UserDashboardRefreshControl, { props: { seconds: 30, countdown: 30 } })
    expect(w.findAll('#account-refresh-interval button').map(x => x.attributes('data-seconds'))).toEqual(['0', '30', '60', '300', '900'])
    expect(w.get('#account-refresh-interval').attributes('data-value')).toBe('30')
    expect(w.get('[aria-pressed="true"]').attributes('data-seconds')).toBe('30')
  })
  it('emits the selected interval and shows the hidden pause state', async () => {
    const w = mount(UserDashboardRefreshControl, { props: { seconds: 30, countdown: 20, hidden: true } })
    await w.get('[data-seconds="300"]').trigger('click')
    expect(w.emitted('update:seconds')?.[0]).toEqual([300])
    expect(w.text()).toContain('accountInsights.refreshInterval.pausedHidden')
  })
})
