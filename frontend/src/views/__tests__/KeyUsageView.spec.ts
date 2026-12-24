import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import KeyUsageView from '../KeyUsageView.vue'

const { showInfo, showSuccess, showError, fetchPublicSettings } = vi.hoisted(() => ({
  showInfo: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  fetchPublicSettings: vi.fn(),
}))

const messages: Record<string, string> = {
  'keyUsage.title': 'API Key Usage',
  'keyUsage.subtitle': 'Usage status',
  'keyUsage.placeholder': 'sk-test',
  'keyUsage.query': 'Query',
  'keyUsage.querying': 'Querying...',
  'keyUsage.privacyNote': 'Privacy note',
  'keyUsage.dateRange': 'Date Range:',
  'keyUsage.dateRangeToday': 'Today',
  'keyUsage.dateRange7d': '7 Days',
  'keyUsage.dateRange30d': '30 Days',
  'keyUsage.dateRange90d': '90 Days',
  'keyUsage.dateRangeCustom': 'Custom',
  'keyUsage.apply': 'Apply',
  'keyUsage.used': 'Used',
  'keyUsage.detailInfo': 'Detail Information',
  'keyUsage.tokenStats': 'Token Statistics',
  'keyUsage.dailyDetail': 'Daily Detail',
  'keyUsage.date': 'Date',
  'keyUsage.requests': 'Requests',
  'keyUsage.inputTokens': 'Input Tokens',
  'keyUsage.outputTokens': 'Output Tokens',
  'keyUsage.cacheReadTokens': 'Cache Read',
  'keyUsage.cacheWriteTokens': 'Cache Write',
  'keyUsage.cost': 'Cost',
  'keyUsage.quotaMode': 'Key Quota Mode',
  'keyUsage.walletBalance': 'Wallet Balance',
  'keyUsage.totalQuota': 'Total Quota',
  'keyUsage.limit5h': '5-Hour Limit',
  'keyUsage.limitDaily': 'Daily Limit',
  'keyUsage.limit7d': '7-Day Limit',
  'keyUsage.limitWeekly': 'Weekly Limit',
  'keyUsage.limitMonthly': 'Monthly Limit',
  'keyUsage.remainingQuota': 'Remaining Quota',
  'keyUsage.usedQuota': 'Used Quota',
  'keyUsage.subscriptionType': 'Subscription Type',
  'keyUsage.billingType': 'Billing Type',
  'keyUsage.todayRequests': 'Today Requests',
  'keyUsage.todayInputTokens': 'Today Input',
  'keyUsage.todayOutputTokens': 'Today Output',
  'keyUsage.todayTokens': 'Today Tokens',
  'keyUsage.todayCacheCreation': 'Today Cache Creation',
  'keyUsage.todayCacheRead': 'Today Cache Read',
  'keyUsage.todayCost': 'Today Cost',
  'keyUsage.rpmTpm': 'RPM / TPM',
  'keyUsage.totalRequests': 'Total Requests',
  'keyUsage.totalInputTokens': 'Total Input',
  'keyUsage.totalOutputTokens': 'Total Output',
  'keyUsage.totalTokensLabel': 'Total Tokens',
  'keyUsage.totalCacheCreation': 'Total Cache Creation',
  'keyUsage.totalCacheRead': 'Total Cache Read',
  'keyUsage.totalCost': 'Total Cost',
  'keyUsage.avgDuration': 'Avg Duration',
  'keyUsage.querySuccess': 'Query successful',
  'keyUsage.queryFailed': 'Query failed',
  'keyUsage.queryFailedRetry': 'Query failed, please try again later',
  'home.viewDocs': 'Docs',
  'home.switchToLight': 'Light',
  'home.switchToDark': 'Dark',
  'home.footer.allRightsReserved': 'All rights reserved.',
}

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => messages[key] ?? key,
      locale: { value: 'en' },
    }),
  }
})

const appStoreState = vi.hoisted(() => ({
  cachedPublicSettings: null as Record<string, unknown> | null,
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    get cachedPublicSettings() {
      return appStoreState.cachedPublicSettings
    },
    siteName: 'Sub2API',
    siteLogo: '',
    docUrl: '',
    publicSettingsLoaded: true,
    fetchPublicSettings,
    showInfo,
    showSuccess,
    showError,
  }),
}))

// The question stands on the sign-in sheet (AuthLayout); the stub keeps its two slots.
const AuthLayout = { template: '<main><slot name="lead" /><slot /></main>' }

describe('KeyUsageView daily detail', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    showInfo.mockReset()
    showSuccess.mockReset()
    showError.mockReset()
    fetchPublicSettings.mockReset()
    localStorage.clear()

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        mode: 'quota_limited',
        isValid: true,
        status: 'active',
        quota: {
          limit: 10,
          used: 1,
          remaining: 9,
          unit: 'USD',
        },
        usage: {
          today: {
            requests: 1,
            input_tokens: 10,
            output_tokens: 20,
            cache_creation_tokens: 0,
            cache_read_tokens: 0,
            total_tokens: 30,
            actual_cost: 0.01,
          },
          total: {
            requests: 12,
            input_tokens: 100,
            output_tokens: 200,
            cache_creation_tokens: 10,
            cache_read_tokens: 30,
            total_tokens: 340,
            actual_cost: 0.12,
          },
          rpm: 0,
          tpm: 0,
        },
        daily_usage: [
          {
            date: '2026-05-19',
            requests: 12,
            input_tokens: 100,
            output_tokens: 200,
            cache_read_tokens: 30,
            cache_write_tokens: 10,
            total_tokens: 340,
            cost: 0.15,
            actual_cost: 0.12,
          },
        ],
      }),
    }))
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each([
    { phase: 'before the first frame', elapsed: 0 },
    { phase: 'during the start delay', elapsed: 16 },
    { phase: 'during the animation', elapsed: 250 },
    { phase: 'after completion', elapsed: 1200 },
  ])('animates quota usage and stops scheduling frames on unmount $phase', async ({ elapsed }) => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const requestFrame = vi.fn((cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16))
    vi.stubGlobal('requestAnimationFrame', requestFrame)
    const wrapper = mount(KeyUsageView, {
      global: {
        stubs: {
          AuthLayout,
          RouterLink: { template: '<a><slot /></a>' },
          LocaleSwitcher: true, ThemeToggle: true,
          Icon: true,
        },
      },
    })

    await wrapper.find('input').setValue('sk-test-key')
    await wrapper.find('input').trigger('keydown.enter')
    await flushPromises()
    vi.advanceTimersByTime(elapsed)
    await nextTick()
    const percentage = wrapper.text().match(/(\d+)%/)?.[1]
    wrapper.unmount()

    if (elapsed === 250) {
      expect(Number(percentage)).toBeGreaterThan(0)
      expect(Number(percentage)).toBeLessThan(10)
    } else {
      expect(percentage).toBe(elapsed === 1200 ? '10' : '0')
    }
    expect(requestFrame).toHaveBeenCalled()
    requestFrame.mockClear()
    vi.advanceTimersByTime(1200)
    expect(requestFrame).not.toHaveBeenCalled()
  })

  it('renders daily usage detail rows after a successful query', async () => {
    const wrapper = mount(KeyUsageView, {
      global: {
        stubs: {
          AuthLayout,
          RouterLink: { template: '<a><slot /></a>' },
          LocaleSwitcher: true, ThemeToggle: true,
          Icon: true,
        },
      },
    })

    await wrapper.find('input').setValue('sk-test-key')
    await wrapper.find('input').trigger('keydown.enter')
    await flushPromises()
    await nextTick()

    const fetchMock = vi.mocked(fetch)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/v1/usage?'),
      expect.objectContaining({
        headers: { Authorization: 'Bearer sk-test-key' },
      })
    )
    expect(String(fetchMock.mock.calls[0][0])).toContain('days=30')

    const text = wrapper.text()
    expect(text).toContain('Daily Detail')
    expect(text).toContain('Date')
    expect(text).toContain('Cache Read')
    expect(text).toContain('Cache Write')
    expect(text).toContain('2026-05-19')
    expect(text).toContain('12')
    expect(text).toContain('100')
    expect(text).toContain('200')
    expect(text).toContain('30')
    expect(text).toContain('10')
    expect(text).toContain('¥0.12')

    await vi.advanceTimersByTimeAsync(55)
    await nextTick()
    // The meter is the product's bar: it fills to the share that is used, and says it in words beside the figure.
    const meter = wrapper.get('[role="meter"]')
    expect(meter.attributes('aria-valuenow')).toBe('10')
    expect(meter.get('.ag-meter-fill').attributes('style')).toContain('width: 10%')
    expect(wrapper.get('.lookup-meter h2').text()).toBe('Total Quota · Used')
    expect(wrapper.get('.lookup-meter .lookup-amount').text()).toMatch(/^¥.+ \/ ¥.+$/)

    wrapper.unmount()
  })

  function mountLookup() {
    return mount(KeyUsageView, {
      global: { stubs: { AuthLayout, RouterLink: { template: '<a><slot /></a>' }, LocaleSwitcher: true, ThemeToggle: true, Icon: true } },
    })
  }

  it('counts both endpoints of 7-day and 30-day ranges through a clock change', async () => {
    vi.setSystemTime(new Date(2026, 2, 10, 0, 15))
    const view = mountLookup()
    const input = () => view.get('#lookup-key')
    await input().setValue('fixture')
    await input().trigger('keydown.enter')
    await flushPromises()
    const ranges = view.findAll('.lookup-dates button')
    for (const [index, start] of [[1, '2026-03-04'], [2, '2026-02-09']] as const) {
      await ranges[index].trigger('click')
      await flushPromises()
      const query = new URL(String(vi.mocked(fetch).mock.calls.at(-1)![0]), 'https://example.invalid').searchParams
      expect(query.get('start_date')).toBe(start)
      expect(query.get('end_date')).toBe('2026-03-10')
      expect(ranges[index].attributes('aria-pressed')).toBe('true')
    }
    await ranges[3].trigger('click')
    const dates = view.findAll('.lookup-custom input')
    await dates[1].setValue('2026-01-01')
    expect(dates[0].attributes('aria-invalid')).toBe('true')
    expect(view.get('.lookup-custom button').attributes('disabled')).toBeDefined()
    await input().trigger('keydown.enter')
    expect(fetch).toHaveBeenCalledTimes(3)
    await dates[1].setValue('2026-02-10')
    await view.get('.lookup-custom button').trigger('click')
    await flushPromises()
    expect(fetch).toHaveBeenCalledTimes(4)
    view.unmount()
  })

  it('cannot show a previous key response after a change or an unmount', async () => {
    let finish!: (result: Response) => void
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const view = mountLookup()
    const input = () => view.get('#lookup-key')
    await input().setValue('first')
    await input().trigger('keydown.enter')
    const first = vi.mocked(fetch).mock.calls[0][1]?.signal
    await input().setValue('second')
    expect(first?.aborted).toBe(true)
    finish(new Response(JSON.stringify({ planName: 'Old plan', balance: 1 })))
    await flushPromises()
    expect(view.text()).not.toContain('Old plan')
    expect(showSuccess).not.toHaveBeenCalled()
    await input().trigger('keydown.enter')
    await flushPromises()
    expect(view.find('.lookup-results').exists()).toBe(true)
    await input().setValue('third')
    expect(view.find('.lookup-results').exists()).toBe(false)
    expect((input().element as HTMLInputElement).value).toBe('third')
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(() => {}))
    await input().trigger('keydown.enter')
    const last = vi.mocked(fetch).mock.calls.at(-1)![1]?.signal
    view.unmount()
    expect(last?.aborted).toBe(true)
  })

  it('gives the keyboard back to the control that asked, on the report and again on the sheet', async () => {
    const view = mount(KeyUsageView, {
      attachTo: document.body,
      global: { stubs: { AuthLayout, RouterLink: { template: '<a><slot /></a>' }, LocaleSwitcher: true, ThemeToggle: true, Icon: true } },
    })
    const field = () => view.get('#lookup-key').element as HTMLInputElement
    await view.get('#lookup-key').setValue('sk-test-key')
    field().focus()
    await view.get('#lookup-key').trigger('keydown.enter')
    await flushPromises()
    expect(view.find('.lookup-results').exists()).toBe(true)
    expect(document.activeElement).toBe(field())

    // Typing over an answer brings the sheet back with the caret where it was.
    field().value = 'sk-test'
    field().setSelectionRange(3, 3)
    await view.get('#lookup-key').trigger('input')
    await nextTick()
    expect(view.find('.lookup-results').exists()).toBe(false)
    expect(document.activeElement).toBe(field())
    expect(field().selectionStart).toBe(3)

    // A refusal on the report brings the sheet back too: its button asked, so its button has the keyboard.
    const ask = () => view.get('.lookup-submit').element as HTMLButtonElement
    ask().focus()
    await view.get('.lookup-submit').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(ask())
    vi.mocked(fetch).mockRejectedValueOnce(new Error('refused'))
    const range = view.findAll('.lookup-dates button')[1]
    ;(range.element as HTMLButtonElement).focus()
    await range.trigger('click')
    await flushPromises()
    expect(view.get('[role=alert]').text()).toBe('refused')
    expect(document.activeElement).toBe(ask())
    view.unmount()
  })

  it('shows the final reading without scheduling frames when motion is reduced', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((query: string) => ({ matches: query.includes('reduced-motion') })),
    })
    const frame = vi.fn()
    vi.stubGlobal('requestAnimationFrame', frame)
    const view = mountLookup()
    await view.get('#lookup-key').setValue('fixture')
    await view.get('#lookup-key').trigger('keydown.enter')
    await flushPromises()
    expect(view.get('[role=meter]').attributes('aria-valuenow')).toBe('10')
    expect(view.get('[role=meter]').text()).toContain('10%')
    expect(frame).not.toHaveBeenCalled()
    view.unmount()
  })

  it('queries the current local calendar date near midnight', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 6, 13, 0, 30))

    const wrapper = mount(KeyUsageView, {
      global: {
        stubs: {
          AuthLayout,
          RouterLink: { template: '<a><slot /></a>' },
          LocaleSwitcher: true, ThemeToggle: true,
          Icon: true,
        },
      },
    })

    await wrapper.find('input').setValue('sk-test-key')
    await wrapper.find('input').trigger('keydown.enter')
    await flushPromises()

    const requestUrl = String(vi.mocked(fetch).mock.calls[0][0])
    expect(requestUrl).toContain('start_date=2026-07-13')
    expect(requestUrl).toContain('end_date=2026-07-13')

    wrapper.unmount()
  })
})

describe('KeyUsageView subscription feature flag', () => {
  beforeEach(() => {
    localStorage.clear()
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        mode: 'wallet',
        isValid: true,
        status: 'active',
        balance: 5.5,
        usage: {
          today: { requests: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, actual_cost: 0 },
          total: { requests: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, actual_cost: 0 },
          rpm: 0,
          tpm: 0,
        },
        daily_usage: [],
      }),
    }))
  })

  afterEach(() => {
    appStoreState.cachedPublicSettings = null
    vi.unstubAllGlobals()
  })

  async function mountAndQuery() {
    const wrapper = mount(KeyUsageView, {
      global: {
        stubs: {
          AuthLayout,
          RouterLink: { template: '<a><slot /></a>' },
          LocaleSwitcher: true, ThemeToggle: true,
          Icon: true,
        },
      },
    })
    await wrapper.find('input').setValue('sk-test-key')
    await wrapper.find('input').trigger('keydown.enter')
    await flushPromises()
    await nextTick()
    return wrapper
  }

  it('labels the wallet row "Subscription Type" while subscriptions are enabled', async () => {
    const wrapper = await mountAndQuery()

    expect(wrapper.text()).toContain('Subscription Type')
    expect(wrapper.text()).toContain('Wallet Balance')
    wrapper.unmount()
  })

  it('drops the "Subscription" wording from the wallet row when subscriptions are disabled', async () => {
    appStoreState.cachedPublicSettings = { subscription_enabled: false }
    const wrapper = await mountAndQuery()

    expect(wrapper.text()).toContain('Billing Type')
    expect(wrapper.text()).not.toContain('Subscription Type')
    expect(wrapper.text()).toContain('Wallet Balance')
    wrapper.unmount()
  })
  it('shows weekly subscription quota and remaining amount only', async () => {
    const usage = { requests: 0, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 0, actual_cost: 0 }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      mode: 'subscription', isValid: true, status: 'active', planName: 'Weekly plan', remaining: 1,
      subscription: { daily_limit_usd: 10, daily_usage_usd: 9, weekly_limit_usd: 100, weekly_usage_usd: 8, monthly_limit_usd: 200, monthly_usage_usd: 199 },
      usage: { today: usage, total: usage, rpm: 0, tpm: 0 }, daily_usage: [],
    }) }))
    const wrapper = await mountAndQuery()
    expect(wrapper.text()).toContain('Weekly Limit')
    expect(wrapper.text()).not.toContain('Daily Limit')
    expect(wrapper.text()).not.toContain('Monthly Limit')
    expect(wrapper.text()).toContain('92.00')
    wrapper.unmount()
  })

})
