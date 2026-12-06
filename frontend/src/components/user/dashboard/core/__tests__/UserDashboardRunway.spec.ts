import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserDashboardRunway from '../UserDashboardRunway.vue'
import { currencyRate } from '@/utils/currency'

vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))

const props = { balanceUsd: 100, todayUsd: 10, rangeUsd: 35, rangeDays: 7, rolling30Usd: 60 }

describe('UserDashboardRunway', () => {
  beforeEach(() => { localStorage.clear(); currencyRate.value = null; vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-05T12:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  it('divides the balance by the selected range\'s daily spend, with a date and a bar out of 90 days', () => {
    const w = mount(UserDashboardRunway, { props })
    // 35 over 7 days is 5 a day: 100 lasts 20 days.
    expect(w.get('[data-testid="runway-days"]').text()).toContain('accountInsights.runway.about:{"count":20}')
    expect(w.get('[data-testid="runway-days"]').text()).toContain('accountInsights.runway.until:{"date":"2026-12-25"}')
    const meter = w.get('[data-testid="runway-meter"]')
    expect(meter.attributes('data-tone')).toBe('warn')
    expect(meter.get('.ag-meter-fill').attributes('style')).toBe('width: 22.2%;')
    expect(w.get('.account-runway-note').text()).toContain('accountInsights.runway.pace')
  })

  it('switches the pace, colours a short runway as an alert and remembers the choice', async () => {
    const w = mount(UserDashboardRunway, { props })
    await w.get('[data-basis="today"]').trigger('click')
    // 10 a day: 10 days.
    expect(w.get('[data-testid="runway-days"]').text()).toContain('accountInsights.runway.about:{"count":10}')
    expect(w.get('[data-testid="runway-meter"]').attributes('data-tone')).toBe('warn')
    expect(localStorage.getItem('account-insights:runway-basis')).toBe('today')
    await w.get('[data-basis="rolling30"]').trigger('click')
    // 60 over 30 days is 2 a day: 50 days, in good.
    expect(w.get('[data-testid="runway-days"]').text()).toContain('accountInsights.runway.about:{"count":50}')
    expect(w.get('[data-testid="runway-meter"]').attributes('data-tone')).toBe('good')
    // A new visit opens on the pace chosen last.
    expect(mount(UserDashboardRunway, { props }).get('[aria-pressed="true"]').attributes('data-basis')).toBe('rolling30')
    const short = mount(UserDashboardRunway, { props: { ...props, balanceUsd: 20, todayUsd: 10 } })
    await short.get('[data-basis="today"]').trigger('click')
    expect(short.get('[data-testid="runway-meter"]').attributes('data-tone')).toBe('crit')
  })

  it('says so when there is no spend to divide by, or nothing left', () => {
    const idle = mount(UserDashboardRunway, { props: { ...props, rangeUsd: 0 } })
    expect(idle.get('[data-testid="runway-days"]').text()).toBe('accountInsights.runway.noSpend')
    expect(idle.find('[data-testid="runway-meter"]').exists()).toBe(false)
    const empty = mount(UserDashboardRunway, { props: { ...props, balanceUsd: 0 } })
    expect(empty.get('[data-testid="runway-days"]').text()).toBe('accountInsights.runway.empty')
    expect(empty.get('[data-testid="runway-meter"]').attributes('data-tone')).toBe('crit')
  })
})
