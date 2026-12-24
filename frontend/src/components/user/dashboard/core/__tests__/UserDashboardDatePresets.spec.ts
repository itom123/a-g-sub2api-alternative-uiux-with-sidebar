import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import UserDashboardDatePresets from '../UserDashboardDatePresets.vue'
import { choice } from '../../__tests__/choices'
import type { DashboardRange } from '../../insights/types'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))
const range = (over: Partial<DashboardRange> = {}): DashboardRange => ({ startDate: '2026-11-01', endDate: '2026-11-01', timezone: 'Asia/Shanghai', preset: 'today', ...over })
describe('UserDashboardDatePresets', () => {
  it('exposes all six presets plus custom as one named choice', () => {
    const w = mount(UserDashboardDatePresets, { props: { range: range() } })
    const presets = choice(w, 'date-presets')
    expect(presets.offers()).toEqual(['today', '7d', 'thisWeek', 'lastWeek', 'thisMonth', '30d', 'custom'])
    expect(presets.name()).toBe('accountInsights.range.label')
    expect(presets.chosen()).toBe('today')
    expect(presets.attributes('data-value')).toBe('today')
    expect(w.get('#account-range-preset').attributes('aria-haspopup')).toBe('listbox')
  })
  it('emits preset and custom date changes with timezone', async () => {
    const w = mount(UserDashboardDatePresets, { props: { range: range() } })
    await choice(w, 'date-presets').choose('thisWeek')
    expect(w.emitted('update:range')?.[0][0]).toMatchObject({ preset: 'thisWeek', timezone: 'Asia/Shanghai' })
    await choice(w, 'date-presets').choose('today')
    expect(w.emitted('update:range')).toHaveLength(1)
    const custom = mount(UserDashboardDatePresets, { props: { part: 'detail', range: range({ preset: 'custom', startDate: '2026-11-01', endDate: '2026-11-01' }) } })
    const dates = custom.findAll('input[type=date]')
    expect(dates).toHaveLength(2)
    await dates[0].setValue('2026-10-01')
    await dates[1].setValue('2026-10-31')
    expect(custom.emitted('update:range')?.map(([value]) => value)).toEqual([
      expect.objectContaining({ preset: 'custom', startDate: '2026-10-01', timezone: 'Asia/Shanghai' }),
      expect.objectContaining({ preset: 'custom', endDate: '2026-10-31', timezone: 'Asia/Shanghai' }),
    ])
    expect(custom.find('[role=alert]').exists()).toBe(false)
  })
  it('shows its dates only for a custom range', () => {
    expect(mount(UserDashboardDatePresets, { props: { part: 'detail', range: range() } }).find('input').exists()).toBe(false)
  })
  it.each([{ startDate: '2026-11-02', endDate: '2026-11-01' }, { startDate: '2026-10-01', endDate: '2026-11-01' }])('shows invalid custom range for %o', (dates) => {
    const w = mount(UserDashboardDatePresets, { props: { part: 'detail', range: range({ preset: 'custom', ...dates }) } })
    const alert = w.get('[role=alert]')
    expect(alert.text()).toContain('accountInsights.range.invalid')
    for (const field of w.findAll('input[type=date]')) {
      expect(field.attributes('aria-invalid')).toBe('true')
      expect(field.attributes('aria-describedby')).toBe(alert.attributes('id'))
    }
  })
})
