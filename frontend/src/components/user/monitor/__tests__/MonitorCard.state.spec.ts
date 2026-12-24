import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { MonitorStatus, UserMonitorView } from '@/api/channelMonitor'
import MonitorCard from '../MonitorCard.vue'
import MonitorCardGrid from '../MonitorCardGrid.vue'
import { checkedLately, lastChecked } from '../statusCells'

vi.mock('@/utils/featureFlags', () => ({ isChannelMonitorQuotaVisible: () => false }))
vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => values ? `${key} ${Object.values(values).join(' ')}` : key }) }))

const MINUTE = 60_000
/** `count` checks, one every `pause` minutes, the newest `ago` minutes ago. */
const checks = (count: number, pause: number, ago: number, status: MonitorStatus = 'operational') => Array.from({ length: count }, (_, index) => ({ status, latency_ms: 700, ping_latency_ms: 40, checked_at: new Date(Date.now() - (ago + index * pause) * MINUTE).toISOString() }))
const channel = (more: Partial<UserMonitorView>): UserMonitorView => ({ id: 1, name: 'main', provider: 'openai', group_name: '', primary_model: 'model', primary_status: 'operational', primary_latency_ms: 700, primary_ping_latency_ms: 40, availability_7d: 99.5, extra_models: [], timeline: checks(60, 1, 0), ...more })
const row = (more: Partial<UserMonitorView>) => mount(MonitorCard, { props: { item: channel(more), window: '7d', availabilityValue: 99.5, countdownSeconds: 0 }, global: { stubs: { MonitorTimeline: true } } })

describe('a channel is called well only for a check made lately', () => {
  it('waits three of its own pauses, and a quarter of an hour at least', () => {
    expect(checkedLately(checks(60, 1, 14), Date.now())).toBe(true)
    expect(checkedLately(checks(60, 1, 16), Date.now())).toBe(false)
    expect(checkedLately(checks(20, 60, 170), Date.now())).toBe(true)
    expect(checkedLately(checks(20, 60, 190), Date.now())).toBe(false)
    // Without any known check the status alone is all there is.
    expect(checkedLately([], Date.now())).toBe(true)
    expect(lastChecked([])).toBe('')
  })
  it('shows a fresh answer with its times', () => {
    const state = row({}).get('.monitor-facts').text()
    expect(state).toContain('monitorCommon.status.operational')
    expect(state).toContain('700 ms')
  })
  it('says when it was last checked instead of an old answer', () => {
    const wrapper = row({ timeline: checks(60, 1, 180) })
    expect(wrapper.get('.monitor-state').attributes('data-state')).toBe('none')
    expect(wrapper.get('.monitor-facts').text()).toMatch(/^monitorCommon\.notChecked · monitorCommon\.lastChecked monitorCommon\.relativeHoursAgo 3$/)
    expect(wrapper.text()).not.toContain('operational')
  })
  it('calls no channel well when the last reading failed, however fresh its last check', () => {
    const props = { items: [channel({}), channel({ id: 2, timeline: [] })], window: '7d' as const, countdownSeconds: 0, loading: false, failed: true, detailCache: {} }
    const [checked, unknown] = mount(MonitorCardGrid, { props, global: { stubs: { MonitorTimeline: true } } }).findAll('.monitor-facts')
    expect(checked!.get('.monitor-state').attributes('data-state')).toBe('none')
    expect(checked!.text()).toMatch(/^monitorCommon\.notChecked · monitorCommon\.lastChecked /)
    // Without a known check there is no time to name.
    expect(unknown!.text()).toBe('monitorCommon.notChecked')
  })
  it('names a channel that was never checked, and gives it no share of good checks', () => {
    const never = channel({ primary_status: '' as MonitorStatus, primary_latency_ms: null, primary_ping_latency_ms: null, availability_7d: 0, timeline: [] })
    const wrapper = mount(MonitorCardGrid, { props: { items: [never], window: '7d', countdownSeconds: 0, loading: false, detailCache: {} }, global: { stubs: { MonitorTimeline: true } } })
    expect(wrapper.get('.monitor-state').text()).toBe('monitorCommon.notChecked')
    expect(wrapper.get('.monitor-availability').text()).toBe('—')
  })
  it('tells a failed reading from a page without channels', async () => {
    const props = { items: [], window: '7d' as const, countdownSeconds: 0, loading: false, detailCache: {} }
    expect(mount(MonitorCardGrid, { props }).text()).toContain('channelStatus.empty.title')
    const failed = mount(MonitorCardGrid, { props: { ...props, failed: true } })
    expect(failed.get('[role="alert"]').text()).toContain('channelStatus.loadError')
    await failed.get('[role="alert"] button').trigger('click')
    expect(failed.emitted('reload')).toHaveLength(1)
  })
})
