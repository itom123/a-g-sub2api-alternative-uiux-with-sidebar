import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UserDashboardActiveNow from '../UserDashboardActiveNow.vue'
import { choice } from '../../__tests__/choices'
import type { ActiveNowWindow } from '../types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: { count?: number }) => params?.count === undefined ? key : `${params.count} ${key.split('.').at(-1)}` }) }))
vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))

const windows: ActiveNowWindow[] = (['60m', '12h', '24h'] as const).map((id) => ({ id, requests: 4, tokens: 400, rpm: 2, tpm: 200, modelShares: [{ model: 'model-a', requests: 4, share: 1 }], lastCallAt: '2026-10-31T12:59:00Z' }))

describe('UserDashboardActiveNow', () => {
  it('shows all windows, RPM/TPM, model share, and last-call age', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-31T13:00:00Z'))
    const wrapper = mount(UserDashboardActiveNow, { props: { windows, selectedWindow: '60m', loading: false }, global: { stubs: { LoadingSpinner: true } } })
    const window = choice(wrapper, 'account-active-window')
    expect(window.offers()).toEqual(['60m', '12h', '24h'])
    expect(window.chosen()).toBe('60m')
    expect(window.name()).toBe('accountInsights.active.window')
    expect(wrapper.get('[data-metric="rpm"] dd').text()).toBe('2')
    expect(wrapper.get('[data-metric="tpm"] dd').text()).toBe('200')
    expect(wrapper.text()).toContain('accountInsights.active.rpm')
    expect(wrapper.text()).toContain('accountInsights.active.tpm')
    expect(wrapper.text()).toContain('model-a')
    // In the page's language, not "1m" in both.
    expect(wrapper.get('[data-metric="lastCall"] dd').text()).toBe('1 minutes')
    vi.setSystemTime(new Date('2026-10-31T15:30:00Z'))
    const later = mount(UserDashboardActiveNow, { props: { windows, selectedWindow: '60m', loading: false }, global: { stubs: { LoadingSpinner: true } } })
    expect(later.get('[data-metric="lastCall"] dd').text()).toBe('2 hours')
    vi.useRealTimers()
  })

  it('preserves precision for sub-one RPM values', () => {
    const lowRpmWindows = windows.map((window) => ({ ...window, requests: window.id === '60m' ? 4 : 0, rpm: window.id === '60m' ? 4 / 60 : 0, tpm: window.id === '60m' ? 400 / 60 : 0 }))
    const wrapper = mount(UserDashboardActiveNow, { props: { windows: lowRpmWindows, selectedWindow: '60m', loading: false }, global: { stubs: { LoadingSpinner: true } } })
    expect(wrapper.text()).toContain('0.07')
  })

  it('emits window changes and reports real unavailable data without a scan ceiling notice', async () => {
    const wrapper = mount(UserDashboardActiveNow, { props: { windows, selectedWindow: '12h', loading: false, unavailable: true }, global: { stubs: { LoadingSpinner: true } } })
    await choice(wrapper, 'account-active-window').choose('24h')
    expect(wrapper.emitted('update:selectedWindow')).toEqual([[ '24h' ]])
    expect(wrapper.text()).toContain('accountInsights.common.dataUnavailable')
    expect(wrapper.text()).not.toContain('capped')
  })
})
