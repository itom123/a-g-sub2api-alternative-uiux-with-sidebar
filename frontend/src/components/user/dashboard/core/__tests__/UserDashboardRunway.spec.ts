import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserDashboardRunway from '../UserDashboardRunway.vue'
import { currencyRate } from '@/utils/currency'

vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))

const now = new Date('2026-12-05T12:00:00Z')
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
// Tops up $7 and spends about $7 on each day of use: a full wallet lasts a day.
const habit = {
  balanceUsd: 5.25, todayUsd: 0, rangeUsd: 35, rangeDays: 7, rolling30Usd: 60, userId: 9,
  topUps: [{ amountUsd: 7, at: ago(60 * 20) }], daily: [{ date: '2026-12-04', usd: 7 }, { date: '2026-12-03', usd: 7 }],
  requests30d: 720, activeDays30d: 30, requests60m: 0, lastCallAt: null,
}

describe('UserDashboardRunway', () => {
  beforeEach(() => { localStorage.clear(); currencyRate.value = null; vi.useFakeTimers(); vi.setSystemTime(now) })
  afterEach(() => { vi.useRealTimers() })

  it('measures the balance against the user\'s own wallet and pace, not a 90-day bar', async () => {
    const w = mount(UserDashboardRunway, { props: habit })
    // $5.25 at $7 a day of use lasts 18 hours, three quarters of the usual 24-hour wallet.
    expect(w.get('[data-testid="runway-days"]').text()).toContain('accountInsights.runway.span.hours:{"count":18}')
    expect(w.get('[data-testid="runway-days"]').text()).toMatch(/accountInsights\.runway\.until/)
    const meter = w.get('[data-testid="runway-meter"]')
    expect(meter.attributes('data-tone')).toBe('good')
    expect(meter.get('.ag-meter-fill').attributes('style')).toBe('width: 75%;')
    // What a full bar means waits with the rest of the estimate, behind "how this is estimated".
    expect(meter.text()).not.toContain('accountInsights.runway.fullAt')
    const how = w.get('[data-testid="runway-how"]')
    ;(how.element as HTMLDetailsElement).open = true
    await how.trigger('toggle')
    expect(meter.text()).toContain('accountInsights.runway.fullAt:{"span":"accountInsights.runway.short.hours:{\\"count\\":24}"}')
    expect(w.get('[data-testid="runway-note"]').text()).toContain('accountInsights.runway.paceBases.habit')
    expect(w.get('[data-testid="runway-note"]').text()).toContain('accountInsights.runway.usualWallet')
  })

  it('warns when little of the usual wallet is left, whatever the absolute days', () => {
    const low = mount(UserDashboardRunway, { props: { ...habit, balanceUsd: 0.7 } })
    expect(low.get('[data-testid="runway-meter"]').attributes('data-tone')).toBe('crit')
    const empty = mount(UserDashboardRunway, { props: { ...habit, balanceUsd: 0 } })
    expect(empty.get('[data-testid="runway-days"]').text()).toBe('accountInsights.runway.empty')
  })

  it('keeps the manual bases and remembers the choice', async () => {
    const w = mount(UserDashboardRunway, { props: habit })
    expect(w.get('[aria-pressed="true"]').attributes('data-basis')).toBe('auto')
    await w.get('[data-basis="rolling30"]').trigger('click')
    // $60 over 30 days is $2 a day: $5.25 lasts 63 hours, about 2.6 days.
    expect(w.get('[data-testid="runway-days"]').text()).toContain('accountInsights.runway.span.days:{"count":2.6}')
    expect(localStorage.getItem('account-insights:runway-basis-v2')).toBe('rolling30')
    expect(mount(UserDashboardRunway, { props: habit }).get('[aria-pressed="true"]').attributes('data-basis')).toBe('rolling30')
  })

  it('breathes faster while spending fast and rests when nothing is called', () => {
    const idle = mount(UserDashboardRunway, { props: { ...habit, lastCallAt: ago(30) } })
    expect(idle.get('[data-testid="runway-pulse"]').attributes('data-speed')).toBe('halted')
    expect(idle.get('[data-testid="runway-pulse"]').attributes('aria-label')).toBe('accountInsights.runway.pulse.halted')
    const busy = mount(UserDashboardRunway, { props: { ...habit, lastCallAt: ago(1), requests60m: 4 } })
    expect(busy.get('[data-testid="runway-pulse"]').attributes('data-speed')).toBe('surge')
    expect(busy.get('[data-testid="runway-pulse"]').attributes('style')).toContain('--ag-pulse-duration: 1.2s')
  })

  it('says so when there is no spend to divide by', () => {
    const idle = mount(UserDashboardRunway, { props: { ...habit, daily: [], rolling30Usd: 0, todayUsd: 0, activeDays30d: 0 } })
    expect(idle.get('[data-testid="runway-days"]').text()).toBe('accountInsights.runway.noData')
    expect(idle.find('[data-testid="runway-meter"]').exists()).toBe(false)
  })
})
