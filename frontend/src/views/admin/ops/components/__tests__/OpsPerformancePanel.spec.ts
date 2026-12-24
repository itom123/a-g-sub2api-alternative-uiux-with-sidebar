import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import OpsPerformancePanel from '../OpsPerformancePanel.vue'
import type { OpsDashboardOverview, OpsMetricThresholds } from '@/api/admin/ops'

vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key })
}))

const overview = { tps: { avg: 242.7 } } as OpsDashboardOverview
const mountPanel = (value = overview, thresholds: OpsMetricThresholds | null = null) => mount(OpsPerformancePanel, {
  props: { overview: value, thresholds, latencyData: null, loadingLatency: false },
  global: { stubs: { BaseDialog: { props: ['show'], template: '<div v-if="show" class="dialog"><slot /></div>' }, OpsLatencyChart: true, Icon: true } }
})

describe('OpsPerformancePanel output speed', () => {
  it('shows per-request P50, slower-tail percentiles and sample count separately from traffic TPS', async () => {
    const wrapper = mountPanel({ ...overview, output_tps: { p5: 2.35, p10: 3.7, p50: 55, avg: 277.75, sample_count: 4 } })
    const card = wrapper.get('[data-testid="output-tps-card"]')
    expect(card.get('[data-testid="output-tps-p50"]').text()).toBe('55.0 tok/s')
    expect(card.get('[data-testid="output-tps-p5"]').text()).toBe('2.4 tok/s')
    expect(card.get('[data-testid="output-tps-p10"]').text()).toBe('3.7 tok/s')
    expect(card.get('[data-testid="output-tps-avg"]').text()).toBe('277.8 tok/s')
    expect(card.get('[data-testid="output-tps-samples"]').text()).toContain('4')
    expect(card.text()).not.toContain('242.7')
    await wrapper.setProps({ fullscreen: true, overview: { ...overview, output_tps: { p5: 0.01, p10: 0.02, p50: 0.04, avg: 0.05, sample_count: 1 } } })
    expect(card.get('[data-testid="output-tps-p50"]').text()).toBe('0.0 tok/s')
    expect(card.get('[data-testid="output-tps-samples"]').text()).toContain('1')
  })

  it.each([undefined, null, { p5: null, p10: null, p50: null, avg: null, sample_count: 0 }])('shows missing output TPS as unavailable, not zero: %s', (output_tps) => {
    const wrapper = mountPanel({ ...overview, output_tps })
    for (const metric of ['p5', 'p10', 'p50', 'avg']) {
      expect(wrapper.get(`[data-testid="output-tps-${metric}"]`).text()).toBe('—')
    }
    expect(wrapper.get('[data-testid="output-tps-samples"]').text()).toContain(output_tps == null ? '—' : '0')
  })
})

describe('OpsPerformancePanel gateway time', () => {
  it('shows the gateway overhead and warns only above 300ms', () => {
    const fast = mountPanel({
      ...overview,
      gateway_overhead: {
        window_minutes: 60, sample_count: 353, p50_ms: 55, p90_ms: 68, p99_ms: 120, max_ms: 410,
        processing_p90_ms: 41, routing_p90_ms: 33, upload_p50_ms: 120, upload_p90_ms: 640, upload_max_ms: 2900
      }
    })
    expect(fast.get('[data-testid="gateway-overhead-p90"]').text()).toBe('68 ms')
    expect(fast.get('[data-testid="gateway-overhead-scope"]').text()).toContain('{"minutes":60}')
    expect(fast.get('[data-testid="gateway-overhead"]').attributes('data-tone')).toBe('good')
    // A slow client upload is shown in its own room and never raises a warning.
    expect(fast.get('[data-testid="gateway-upload-p90"]').text()).toBe('640 ms')
    expect(fast.get('[data-testid="gateway-upload"]').attributes('data-tone')).toBe('neutral')
    expect(fast.get('[data-testid="gateway-upload"]').find('[data-testid="ops-reading-state"]').exists()).toBe(false)

    const slow = mountPanel({ ...overview, gateway_overhead: { window_minutes: 15, sample_count: 40, p90_ms: 420, processing_p90_ms: 380, routing_p90_ms: 40 } })
    expect(slow.get('[data-testid="gateway-overhead"]').attributes('data-tone')).toBe('warn')
    expect(slow.get('[data-testid="gateway-overhead"] [data-testid="ops-reading-state"]').text()).toBe('common.warning')
    expect(slow.find('[data-testid="gateway-upload"]').exists()).toBe(false)
  })

  it('leaves the gateway out when the overview has none (filtered view), and every row of rooms stays full', () => {
    expect(mountPanel().find('[data-testid="gateway-overhead"]').exists()).toBe(false)
    const rows = (value: OpsDashboardOverview) => mountPanel(value).findAll('[data-testid="ops-system"]').map((row) => row.findAll('.ops-reading').length)
    const gateway = { window_minutes: 60, sample_count: 1, p90_ms: 10 }
    expect(rows(overview)).toEqual([6])
    expect(rows({ ...overview, gateway_overhead: gateway })).toEqual([4, 3])
    expect(rows({ ...overview, gateway_overhead: { ...gateway, upload_p90_ms: 5 } })).toEqual([8])
    // A quiet hour has no uploads to measure: the room stays and says so.
    expect(rows({ ...overview, gateway_overhead: { ...gateway, upload_p90_ms: null } })).toEqual([8])
    expect(mountPanel({ ...overview, gateway_overhead: { ...gateway, upload_p90_ms: null } }).get('[data-testid="gateway-upload-p90"]').text()).toBe('—')
  })
})

describe('OpsPerformancePanel ladders', () => {
  const thresholds: OpsMetricThresholds = { sla_percent_min: 99.5, ttft_p99_ms_max: 10000, request_error_rate_percent_max: 1, upstream_error_rate_percent_max: 3 }
  const traffic = {
    ...overview,
    duration: { p50_ms: 200, p90_ms: 400, p95_ms: 500, p99_ms: 1000, avg_ms: 260, max_ms: 9000 },
    ttft: { p50_ms: 1190, p90_ms: 3560, p95_ms: 4870, p99_ms: 9840, avg_ms: 1780, max_ms: 41200 }
  } as OpsDashboardOverview

  it('draws the percentiles as a ladder on one scale and marks TTFT rows near the limit', () => {
    const wrapper = mountPanel(traffic, thresholds)
    const duration = wrapper.get('[data-ops-card="duration"]')
    expect(duration.findAll('.ops-bars-line > strong').map((label) => label.text())).toEqual(['P50', 'P90', 'P95', 'P99'])
    expect(duration.findAll('.ag-meter-fill').map((fill) => fill.attributes('style'))).toEqual(['width: 20%;', 'width: 40%;', 'width: 50%;', 'width: 100%;'])
    expect(duration.findAll('.ops-bars-line > b').map((value) => value.text())).toEqual(['200 ms', '400 ms', '500 ms', '1,000 ms'])
    expect(duration.get('.ops-foot').text()).toBe('admin.ops.avg 260 ms · admin.ops.max 9,000 ms')

    const ttft = wrapper.get('[data-ops-card="ttft"]')
    // The 10s limit is within reach of the 9.84s tail: the scale runs a tenth past it, so the tick sits inside the bar.
    expect(ttft.findAll('.ag-meter').map((meter) => meter.attributes('data-tone'))).toEqual(['neutral', 'neutral', 'neutral', 'warn'])
    expect(ttft.findAll('.ag-meter-tick').map((tick) => tick.attributes('style'))).toEqual(Array(4).fill('left: 90.9%;'))
  })

  it('opens the list behind each ladder with its own sorting, and has no doors on a wall', async () => {
    const wrapper = mountPanel(traffic, thresholds)
    await wrapper.get('[data-ops-card="duration"] button').trigger('click')
    await wrapper.get('[data-ops-card="ttft"] button').trigger('click')
    expect(wrapper.emitted('openRequestDetails')).toEqual([
      [{ title: 'admin.ops.latencyDuration', sort: 'duration_desc' }],
      [{ title: 'admin.ops.ttftLabel', kind: 'success', sort: 'ttft_desc' }]
    ])
    await wrapper.setProps({ fullscreen: true })
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})

describe('OpsPerformancePanel system readings', () => {
  const busy = {
    ...overview,
    system_metrics: {
      id: 1, created_at: '2026-11-01T12:00:00Z', window_minutes: 1,
      cpu_usage_percent: 63.4, memory_usage_percent: 91, memory_used_mb: 7450, memory_total_mb: 8192,
      db_ok: false, redis_ok: true, redis_conn_total: 14, redis_conn_idle: 9, redis_pool_size: 50, goroutine_count: 1240
    },
    job_heartbeats: [
      { job_name: 'a', last_success_at: '2026-11-01T11:00:00Z', last_result: 'window=2026-11-01T10:00:00Z..2026-11-01T11:00:00Z', updated_at: '2026-11-01T11:00:00Z' },
      { job_name: 'b', last_success_at: '2026-11-01T10:00:00Z', last_error_at: '2026-11-01T11:00:00Z', last_error: 'statement timeout', updated_at: '2026-11-01T11:00:00Z' }
    ]
  } as OpsDashboardOverview

  it('shows each system reading as a bar with its warning and alert ticks', () => {
    const wrapper = mountPanel(busy)
    const room = (key: string) => wrapper.get(`[data-system="${key}"]`)
    const value = (key: string) => room(key).get('.ops-reading-value').text()
    expect(room('cpu').get('.ag-meter').attributes('data-tone')).toBe('good')
    expect(room('cpu').findAll('.ag-meter-tick').map((tick) => tick.attributes('style'))).toEqual(['left: 80%;', 'left: 95%;'])
    expect(room('memory').get('.ag-meter').attributes('data-tone')).toBe('warn')
    // A state never rests on colour alone: it is also said.
    expect(room('memory').get('[data-testid="ops-reading-state"]').text()).toBe('common.warning')
    expect(value('db')).toBe('admin.ops.systemDown')
    expect(room('db').get('.ag-meter').attributes('data-tone')).toBe('crit')
    expect(value('redis')).toBe('28%')
    expect(value('goroutines')).toBe('1,240')
    expect(value('jobs')).toBe('1 / 2')
    expect(room('jobs').get('.ag-meter').attributes('data-tone')).toBe('warn')
  })

  it('opens the jobs with their last error from the jobs room', async () => {
    const wrapper = mountPanel(busy)
    expect(wrapper.find('.dialog').exists()).toBe(false)
    await wrapper.get('[data-system="jobs"] button').trigger('click')
    expect(wrapper.findAll('.dialog [data-job]').map((row) => row.attributes('data-job'))).toEqual(['a', 'b'])
    expect(wrapper.get('.dialog').text()).toContain('statement timeout')
    // The server's words about the last run stand under the job, the error in red.
    expect(wrapper.findAll('.dialog .ops-jobs-words').map((row) => [row.text(), row.attributes('data-tone')])).toEqual([
      ['admin.ops.result: window=2026-11-01T10:00:00Z..2026-11-01T11:00:00Z', undefined], ['statement timeout', 'crit']
    ])
  })
})
