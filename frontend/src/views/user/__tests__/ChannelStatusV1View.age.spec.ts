import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChannelStatusV1View from '../ChannelStatusV1View.vue'

const { list } = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('@/api/channelMonitor', () => ({ list, status: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { channel_monitor_enabled: true }, showError: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key }),
}))
enableAutoUnmount(afterEach)

const MINUTE = 60_000
const checks = (ago: number) => Array.from({ length: 5 }, (_, index) => ({ status: 'operational', latency_ms: 700, ping_latency_ms: 40, checked_at: new Date(Date.now() - (ago + index) * MINUTE).toISOString() }))
const channel = (id: number, status: string, timeline: unknown[]) => ({ id, name: `channel-${id}`, primary_model: 'model', primary_status: status, timeline })
const mountView = () => shallowMount(ChannelStatusV1View, {
  global: { stubs: {
    AppLayout: { template: '<div><slot /></div>' },
    MonitorHero: { props: ['overallStatus', 'empty'], template: '<h2>{{ empty ? "unknown" : overallStatus }}</h2>' },
    MonitorCardGrid: { props: ['items', 'now'], emits: ['cardClick'], template: '<button @click="$emit(\'cardClick\', items[0])" />' },
    MonitorDetailDialog: { props: ['stale'], template: '<output>{{ stale }}</output>' },
  } },
})
beforeEach(() => { vi.useFakeTimers(); list.mockReset(); localStorage.clear(); localStorage.setItem('channel-status-auto-refresh', JSON.stringify({ enabled: false, interval_seconds: 60 })) })
afterEach(() => { vi.useRealTimers(); localStorage.clear() })

describe('an answer grows old while the page stands open', () => {
  it('stops calling the channels operational, in the title and in the dialog, though nothing is read again', async () => {
    list.mockResolvedValue({ items: [channel(1, 'operational', checks(1))] })
    const wrapper = mountView(); await flushPromises()
    await wrapper.get('button').trigger('click')
    expect(wrapper.get('h2').text()).toBe('operational')
    expect(wrapper.get('output').text()).toBe('false')
    await vi.advanceTimersByTimeAsync(20 * MINUTE)
    expect(list).toHaveBeenCalledTimes(1)
    expect(wrapper.get('h2').text()).toBe('unknown')
    expect(wrapper.get('output').text()).toBe('true')
  })
  it('says nothing about the present when the list could not be read again', async () => {
    list.mockResolvedValueOnce({ items: [channel(1, 'operational', checks(1))] }).mockRejectedValue(new Error('offline'))
    localStorage.setItem('channel-status-auto-refresh', JSON.stringify({ enabled: true, interval_seconds: 30 }))
    const wrapper = mountView(); await flushPromises()
    await wrapper.get('button').trigger('click')
    expect(wrapper.get('output').text()).toBe('false')
    await vi.advanceTimersByTimeAsync(31_000); await flushPromises()
    expect(list).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[role="alert"]').text()).toBe('channelStatus.staleNote')
    expect(wrapper.get('h2').text()).toBe('unknown')
    expect(wrapper.get('output').text()).toBe('true')
  })
  it('tells a channel that was not checked lately from one with a fault', async () => {
    list.mockResolvedValue({ items: [channel(1, 'operational', checks(1)), channel(2, 'operational', checks(200))] })
    const quiet = mountView(); await flushPromises()
    expect(quiet.get('h2').text()).toBe('partial')
    list.mockResolvedValue({ items: [channel(1, 'failed', checks(1)), channel(2, 'operational', checks(200))] })
    const faulty = mountView(); await flushPromises()
    expect(faulty.get('h2').text()).toBe('degraded')
  })
})
