import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import UsageProgressBar from '../UsageProgressBar.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: Record<string, unknown>) => params?.time ? `${key}:${params.time}` : params?.percent ? `${key}:${params.percent}` : key,
      locale: { value: 'en' }
    })
  }
})

describe('UsageProgressBar', () => {
  it.each([
    [0.021136, '0.02%'],
    [1.983255, '1.98%'],
    [0.000001, '<0.01%'],
    [0, '0%'],
    [100, '100%'],
  ])('preserves quota utilization %s with precisePercent', (utilization, expected) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: 'Claude', utilization, color: 'amber', precisePercent: true }
    })
    expect(wrapper.text()).toContain(expected)
    wrapper.unmount()
  })

  // Owner, 6 December: the detailed meters were all ink; an admin must see at a glance which accounts need attention.
  it.each([
    [18, false, 'good'], [74, false, 'good'], [75, false, 'warn'], [89, false, 'warn'], [90, false, 'crit'], [130, false, 'crit'],
    [80, true, 'good'], [50, true, 'warn'], [21, true, 'warn'], [20, true, 'crit'],
  ] as const)('judges a detailed %s%% window (remaining: %s) as %s, with the signal mark only past healthy', (utilization, remainingCapacity, tone) => {
    const wrapper = mount(UsageProgressBar, { props: { label: '5h', utilization, color: 'indigo', detailed: true, remainingCapacity } })
    expect(wrapper.get('.ag-usage-meter').attributes('data-tone')).toBe(tone)
    expect(wrapper.get('.ag-usage-window-reading').attributes('data-tone')).toBe(tone)
    const marks = { good: [], warn: ['badge badge-warning'], crit: ['badge badge-danger'] }
    expect(wrapper.findAll('.ag-usage-window-reading > .badge').map(mark => mark.classes().join(' '))).toEqual(marks[tone])
    wrapper.unmount()
  })

  it('gives an unreported window no tone and no bar', () => {
    const wrapper = mount(UsageProgressBar, { props: { label: '5h', utilization: 0, utilizationUnknown: true, color: 'indigo', detailed: true } })
    expect(wrapper.find('.ag-usage-meter').exists()).toBe(false)
    expect(wrapper.get('.ag-usage-window-reading').attributes('data-tone')).toBeUndefined()
    wrapper.unmount()
  })

  it('keeps default percentage rounding for other usage bars', () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization: 0.021136, color: 'amber' }
    })
    expect(wrapper.text()).toContain('0%')
    wrapper.unmount()
  })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-17T00:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([0, 85])('does not present an expired Claude weekly value of %s as current usage', (utilization) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '7d F', utilization, resetsAt: '2026-03-16T02:00:00Z', color: 'amber', detailed: true, expireAtReset: true },
    })
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    expect(wrapper.get('.ag-usage-window-heading').text()).toContain('usage.resetPending')
    expect(wrapper.text()).toContain(`admin.accounts.usageWindow.lastReported:${utilization}%`)
    expect(wrapper.text()).not.toContain('usage.resetNow')
    wrapper.unmount()
  })

  it('expires at the window boundary and resumes only when a new sample arrives', async () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '7d F', utilization: 85, resetsAt: '2026-03-17T00:01:00Z', color: 'amber', detailed: true, expireAtReset: true },
    })
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('85')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    await wrapper.setProps({ utilization: 0, resetsAt: '2026-03-24T00:01:00Z' })
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
    expect(wrapper.text()).not.toContain('usage.resetPending')
    wrapper.unmount()
  })

  it.each([0, 0.85, 4, 85, 120])('keeps API percentage %s unchanged in the meter', (utilization) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '7d', utilization, resetsAt: null, color: 'emerald', detailed: true, expireAtReset: true },
    })
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe(String(Math.min(utilization, 100)))
    // Without a reset time the line has a dash, and its hint says that the provider reported none.
    expect(wrapper.get('.ag-usage-recovery').text()).toBe('admin.accounts.usageWindow.automaticRecovery —')
    expect(wrapper.getComponent(HelpTooltip).props('content')).toContain('admin.accounts.usageWindow.recoveryTime:admin.accounts.usageWindow.notReported')
    expect(wrapper.text()).not.toContain('usage.resetPending')
    wrapper.unmount()
  })

  it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY])('does not fabricate zero for missing or invalid usage (%s)', (utilization) => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '7d', utilization: utilization as number, color: 'emerald', detailed: true, expireAtReset: true },
    })
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    expect(wrapper.get('.ag-usage-window-heading').text()).toContain('admin.accounts.usageWindow.notReported')
    wrapper.unmount()
  })

  it('showNowWhenIdle=true 且利用率为 0 但有未来 resetsAt 时显示倒计时', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 0,
        resetsAt: '2026-03-17T02:30:00Z',
        showNowWhenIdle: true,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
  })

  it('showNowWhenIdle=true 但利用率大于 0 时显示倒计时', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '7d',
        utilization: 12,
        resetsAt: '2026-03-17T02:30:00Z',
        showNowWhenIdle: true,
        color: 'emerald'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
    expect(wrapper.text()).not.toContain('usage.resetPending')
  })

  it('showNowWhenIdle=false 时保持原有倒计时行为', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '1d',
        utilization: 0,
        resetsAt: '2026-03-17T02:30:00Z',
        showNowWhenIdle: false,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    expect(wrapper.text()).not.toContain('usage.resetNow')
  })

  it('refreshes an active window countdown when a background tab becomes visible', async () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 12,
        resetsAt: '2026-03-17T02:30:00Z',
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('2h 30m')
    // Background tabs can throttle the periodic timer while time advances.
    vi.setSystemTime(new Date('2026-03-17T01:00:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('1h 30m')
    wrapper.unmount()
  })

  it('resetsAt 已过期且利用率大于 0 时显示「待刷新」', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 53,
        // 早于 fake system time 2026-03-17T00:00:00Z
        resetsAt: '2026-03-16T22:00:00Z',
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('usage.resetPending')
    expect(wrapper.text()).not.toContain('usage.resetNow')
  })

  it('resetsAt 已过期且利用率为 0 时仍显示「现在」', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 0,
        resetsAt: '2026-03-16T22:00:00Z',
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('usage.resetNow')
    expect(wrapper.text()).not.toContain('usage.resetPending')
  })

  it('剩余容量模式在 100% 时显示满格绿色', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: 'Req',
        utilization: 100,
        remainingCapacity: true,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('100%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 100%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-green-500')
  })

  it('剩余容量模式在低量和耗尽时缩短并变红', async () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: 'Req',
        utilization: 15,
        remainingCapacity: true,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('15%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 15%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-red-500')

    await wrapper.setProps({ utilization: 0 })

    expect(wrapper.text()).toContain('0%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 0%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-red-500')
  })

  it('默认利用率模式仍把超限显示为满格红色', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: '5h',
        utilization: 120,
        color: 'indigo'
      }
    })

    expect(wrapper.text()).toContain('120%')
    expect(wrapper.get('.h-1\\.5 > div').attributes('style')).toContain('width: 100%')
    expect(wrapper.get('.h-1\\.5 > div').classes()).toContain('bg-red-500')
  })

  it('默认利用率模式按 75/90 阈值提前预警分级', () => {
    const mountAt = (utilization: number) =>
      mount(UsageProgressBar, {
        props: { label: '5h', utilization, color: 'indigo' }
      })

    // 条形配色：74 绿 / 75 与 89 黄 / 90 红
    expect(mountAt(74).get('.h-1\\.5 > div').classes()).toContain('bg-green-500')
    expect(mountAt(75).get('.h-1\\.5 > div').classes()).toContain('bg-amber-500')
    expect(mountAt(89).get('.h-1\\.5 > div').classes()).toContain('bg-amber-500')
    expect(mountAt(90).get('.h-1\\.5 > div').classes()).toContain('bg-red-500')

    // 百分比文本同步分级
    expect(mountAt(74).get('.h-1\\.5 + span').classes()).toContain('text-gray-600')
    expect(mountAt(75).get('.h-1\\.5 + span').classes()).toContain('text-amber-600')
    expect(mountAt(89).get('.h-1\\.5 + span').classes()).toContain('text-amber-600')
    expect(mountAt(90).get('.h-1\\.5 + span').classes()).toContain('text-red-600')
  })

  it('labelWidth 默认 fixed：标签保持最小宽度且不换行，百分比列不变', () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization: 30, color: 'indigo' }
    })

    const label = wrapper.get('.gap-1 > span')
    expect(label.classes()).toContain('min-w-[32px]')
    expect(label.classes()).toContain('whitespace-nowrap')
    expect(label.classes()).toContain('text-center')
    expect(label.classes()).not.toContain('max-w-[72px]')

    const percent = wrapper.get('.h-1\\.5 + span')
    expect(percent.classes()).toContain('w-[32px]')
    expect(percent.classes()).toContain('text-right')
  })

  it('labelWidth=auto 时标签限宽截断左对齐，百分比列保持不变', () => {
    const wrapper = mount(UsageProgressBar, {
      props: {
        label: 'Pro/7 天',
        utilization: 30,
        color: 'purple',
        labelWidth: 'auto'
      }
    })

    const label = wrapper.get('.gap-1 > span')
    expect(label.text()).toBe('Pro/7 天')
    expect(label.classes()).toContain('max-w-[72px]')
    expect(label.classes()).toContain('truncate')
    expect(label.classes()).toContain('text-left')
    expect(label.classes()).not.toContain('w-[32px]')
    expect(label.classes()).not.toContain('text-center')

    const percent = wrapper.get('.h-1\\.5 + span')
    expect(percent.classes()).toContain('w-[32px]')
    expect(percent.classes()).toContain('text-right')
  })

  it('detailed windows label usage and costs without offering a reset action', () => {
    const wrapper = mount(UsageProgressBar, {
      props: { label: '5h', utilization: 45, color: 'indigo', detailed: true, resetsAt: '2026-03-17T02:30:00Z', windowStats: { requests: 12, tokens: 2300, cost: 1.25, user_cost: 0.75 } }
    })
    expect(wrapper.get('strong').text()).toContain('admin.accounts.usageWindow.fiveHours')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('45')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-label')).toContain('admin.accounts.usageWindow.used')
    expect(wrapper.get('dl').text()).toContain('usage.accountBilled')
    expect(wrapper.get('dl').text()).toContain('¥1.25')
    expect(wrapper.get('dl').text()).toContain('usage.userBilled')
    expect(wrapper.findAll('button')).toHaveLength(0)
    wrapper.unmount()
  })

  it('detailed remaining capacity is named explicitly and clamps the accessible meter', () => {
    const wrapper = mount(UsageProgressBar, { props: { label: '7d', utilization: 120, color: 'indigo', detailed: true, remainingCapacity: true } })
    const meter = wrapper.get('[role="progressbar"]')
    expect(meter.attributes('aria-valuenow')).toBe('100')
    expect(meter.attributes('aria-label')).toContain('admin.accounts.usageWindow.remaining')
    expect(wrapper.get('.ag-usage-recovery').text()).toContain('—')
    wrapper.unmount()
  })

})
