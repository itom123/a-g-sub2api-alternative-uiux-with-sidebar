import { computed, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MonitorMatrixResponse } from '@/api/channelMonitorV2'
import AvailabilityView from '../AvailabilityView.vue'
import { availabilityMessages } from '../messages'

const now = Date.parse('2026-12-10T18:00:00')
const live = { matrix: ref<MonitorMatrixResponse | null>(null), dimensions: ref({ platforms: [], groups: [] as Array<{ id: number; name: string }>, models: [] }), group: ref(''), loading: ref(false), failed: ref(false), now: ref(now), refresh: vi.fn() }
vi.mock('../useAvailability', () => ({ useAvailability: () => live }))
const copy = availabilityMessages.zh
const matrix = (minutesOld: number, items = 1) => {
  const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
  const metrics = { has_observation: true, request_count: 9, success_requests: 9, error_requests: 0 }, health = { overall: 'healthy', error_rate: 'healthy' }
  return { coverage: { data_through: at(minutesOld), aggregation_lag_seconds: 45, bucket_seconds: 60 }, items: Array.from({ length: items }, (_, index) => ({ model: `model-${index}`, platform: 'openai', group_id: 1, group_name: '通用', metrics, health, buckets: [{ bucket_start: at(minutesOld + 1), metrics, health }] })) } as unknown as MonitorMatrixResponse
}
const view = () => mount(AvailabilityView, { global: { plugins: [createI18n({ legacy: false, locale: 'zh', missingWarn: false, messages: { zh: {} } })], stubs: { AppLayout: { template: '<main><slot /></main>' }, RouterLink: { template: '<a><slot /></a>' }, Select: true, StatusCells: { props: ['label'], template: '<i class="strip">{{ label }}</i>' } } } })
let wrapper: ReturnType<typeof view>
beforeEach(() => { live.matrix.value = null; live.loading.value = false; live.failed.value = false; live.group.value = ''; live.dimensions.value.groups = []; live.refresh.mockReset() })
afterEach(() => wrapper.unmount())
const said = computed(() => wrapper.text())

describe('what the status page may say', () => {
  it('says that nothing could be read, and offers another try, without a single count or state', async () => {
    live.failed.value = true
    wrapper = view()
    expect(wrapper.get('[role="alert"]').text()).toContain(copy.loadFailed)
    expect(wrapper.find('[role="tab"]').exists()).toBe(false)
    expect(said.value).not.toContain(copy.empty)
    expect(said.value).not.toContain(copy.available)
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(live.refresh).toHaveBeenCalledOnce()
  })
  it('counts nothing before the first answer', () => {
    live.loading.value = true
    wrapper = view()
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(3)
    expect(wrapper.findAll('.ag-view-tab-count')).toHaveLength(0)
  })
  it('calls the strip the last 90 minutes only while that is true', () => {
    live.matrix.value = matrix(1)
    wrapper = view()
    expect(wrapper.get('.availability-head').text()).toContain(copy.window)
    expect(wrapper.get('.strip').text()).toContain(`${copy.window}：1 段可用`)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
    live.matrix.value = matrix(40)
    wrapper = view()
    expect(wrapper.get('.availability-head').text()).toContain('15:50–17:20')
    expect(wrapper.get('.strip').text()).toContain('15:50–17:20：')
    expect(wrapper.get('[role="alert"]').text()).toBe(copy.staleNote)
    expect(wrapper.get('.availability-row').attributes('data-state')).toBe('stale')
    wrapper.unmount()
    live.matrix.value = matrix(24 * 60)
    wrapper = view()
    // Another day is named with its hour.
    expect(wrapper.get('.availability-through').text()).toMatch(/12.09.*18:00/)
  })
  it('leaves out a model without a request, and says how old an older state is', () => {
    live.matrix.value = matrix(1, 3)
    const [quiet, busy, silent] = live.matrix.value.items
    silent!.buckets = []
    quiet!.buckets = [{ ...busy!.buckets[0]!, bucket_start: new Date(now - 40 * 60_000).toISOString() }]
    wrapper = view()
    const rows = Object.fromEntries(wrapper.findAll('.availability-row').map(row => [row.get('code').text(), row]))
    expect(Object.keys(rows).sort()).toEqual(['model-0', 'model-1'])
    expect(wrapper.text()).not.toContain('待观测')
    expect(rows['model-0']!.attributes('data-state')).toBe('available')
    expect(rows['model-0']!.get('time').text()).toBe(`${copy.observed} 17:20`)
    expect(rows['model-0']!.get('time').classes()).not.toContain('sr-only')
    // A model that answers now needs no such line; readers without the strip still hear it.
    expect(rows['model-1']!.attributes('data-state')).toBe('available')
    expect(rows['model-1']!.get('time').classes()).toContain('sr-only')
  })
  it('clears the group together with the other filters', async () => {
    live.matrix.value = matrix(1, 0)
    live.group.value = '7'
    wrapper = view()
    await wrapper.get('.availability-panel button').trigger('click')
    expect(live.group.value).toBe('')
  })
  it('says that silence is not a fault where nothing is filtered away', () => {
    live.matrix.value = matrix(1, 0)
    wrapper = view()
    expect(wrapper.get('.availability-panel').text()).toContain(copy.emptyHint)
    expect(wrapper.find('.availability-panel button').exists()).toBe(false)
  })
})
