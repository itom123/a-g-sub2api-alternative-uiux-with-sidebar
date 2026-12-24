import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import Select from '@/components/common/Select.vue'
import UserDashboardRefreshControl from '../UserDashboardRefreshControl.vue'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))
const intervals = (w: ReturnType<typeof mount>) => w.getComponent(Select)
const offers = (w: ReturnType<typeof mount>) => (intervals(w).props('options') as Array<{ value: number }>).map((option) => option.value)
describe('UserDashboardRefreshControl', () => {
  it('renders all five refresh choices and the selected value', () => {
    const w = mount(UserDashboardRefreshControl, { props: { seconds: 30, countdown: 30 } })
    expect(offers(w)).toEqual([0, 30, 60, 300, 900])
    expect(intervals(w).attributes('data-value')).toBe('30')
    expect(intervals(w).props('modelValue')).toBe(30)
    expect(intervals(w).props('ariaLabel')).toBe('accountInsights.refreshInterval.label')
    expect(w.get('#account-refresh-interval').attributes('aria-haspopup')).toBe('listbox')
    expect(intervals(w).attributes('title')).toBe('accountInsights.refreshInterval.nextRefresh:{"seconds":30}')
  })
  it('emits the selected interval and shows the hidden pause state', async () => {
    const w = mount(UserDashboardRefreshControl, { props: { seconds: 30, countdown: 20, hidden: true } })
    intervals(w).vm.$emit('update:modelValue', 300)
    expect(w.emitted('update:seconds')).toEqual([[300]])
    // Choosing what is already chosen asks for nothing.
    intervals(w).vm.$emit('update:modelValue', 30)
    expect(w.emitted('update:seconds')).toHaveLength(1)
    expect(intervals(w).attributes('title')).toBe('accountInsights.refreshInterval.pausedHidden')
  })
  it('offers only what the page refreshes at, and counts nothing the page does not count', () => {
    const w = mount(UserDashboardRefreshControl, { props: { seconds: 30, offers: [0, 30] } })
    expect(offers(w)).toEqual([0, 30])
    expect(intervals(w).attributes('title')).toBeUndefined()
  })
})
