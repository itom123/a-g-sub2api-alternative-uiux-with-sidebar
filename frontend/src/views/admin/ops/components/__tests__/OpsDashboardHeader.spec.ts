import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import OpsDashboardHeader from '../OpsDashboardHeader.vue'
import type { OpsDashboardOverview, OpsMetricThresholds } from '@/api/admin/ops'

vi.mock('@/api', () => ({ adminAPI: { groups: { getAll: vi.fn().mockResolvedValue([]) } } }))
vi.mock('@/api/admin/ops', () => ({ opsAPI: { getRealtimeTrafficSummary: vi.fn().mockResolvedValue({ enabled: true, summary: null }) } }))
vi.mock('@/stores', () => ({ useAdminSettingsStore: () => ({ opsRealtimeMonitoringEnabled: true, setOpsRealtimeMonitoringEnabledLocal: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key })
}))

const overview = { tps: { avg: 242.7 } } as OpsDashboardOverview
function mountHeader(value = overview, thresholds: OpsMetricThresholds | null = null) {
  return mount(OpsDashboardHeader, {
    props: { overview: value, platform: '', groupId: null, timeRange: '1h', queryMode: 'auto', loading: false, lastUpdated: null, thresholds },
    global: { stubs: { Select: true, HelpTooltip: true, BaseDialog: true, Icon: true } }
  })
}

describe('OpsDashboardHeader output TPS', () => {

  it('shows per-request P50, slower-tail percentiles and sample count separately from traffic TPS', async () => {
    const wrapper = mountHeader({ ...overview, output_tps: { p5: 2.35, p10: 3.7, p50: 55, avg: 277.75, sample_count: 4 } })
    await flushPromises()
    const card = wrapper.get('[data-testid="output-tps-card"]')
    expect(card.get('[data-testid="output-tps-p50"]').text()).toBe('55.0')
    expect(card.get('[data-testid="output-tps-p5"]').text()).toBe('2.4')
    expect(card.get('[data-testid="output-tps-p10"]').text()).toBe('3.7')
    expect(card.get('[data-testid="output-tps-avg"]').text()).toBe('277.8')
    expect(card.get('[data-testid="output-tps-samples"]').text()).toContain('4')
    expect(card.text()).toContain('tok/s (P50)')
    expect(card.text()).not.toContain('242.7')
    await wrapper.setProps({ fullscreen: true, overview: { ...overview, output_tps: { p5: 0.01, p10: 0.02, p50: 0.04, avg: 0.05, sample_count: 1 } } })
    expect(card.get('[data-testid="output-tps-p50"]').text()).toBe('0.0')
    expect(card.get('[data-testid="output-tps-samples"]').text()).toContain('1')
    wrapper.unmount()
  })

  it.each([undefined, null, { p5: null, p10: null, p50: null, avg: null, sample_count: 0 }])('shows missing output TPS as unavailable, not zero: %s', async (output_tps) => {
    const wrapper = mountHeader({ ...overview, output_tps })
    await flushPromises()
    for (const metric of ['p5', 'p10', 'p50', 'avg']) {
      expect(wrapper.get(`[data-testid="output-tps-${metric}"]`).text()).toBe('—')
    }
    expect(wrapper.get('[data-testid="output-tps-samples"]').text()).toContain(output_tps == null ? '—' : '0')
    wrapper.unmount()
  })

})

describe('OpsDashboardHeader latency diagnosis', () => {
  // Not idle: diagnosis only lists metric findings when there is traffic.
  const busy = { ...overview, qps: { current: 0.2, peak: 0.3, avg: 0.1 }, error_rate: 0, upstream_error_rate: 0, sla: 1 } as OpsDashboardOverview

  it('flags TTFT on P90 above 5s, not on a long-prompt P99 tail', async () => {
    const calm = mountHeader({ ...busy, ttft: { p50_ms: 1815, p90_ms: 4169, p99_ms: 11977 } })
    await flushPromises()
    expect(calm.text()).not.toContain('admin.ops.diagnosis.ttftHigh')
    calm.unmount()

    const slow = mountHeader({ ...busy, ttft: { p50_ms: 3088, p90_ms: 6678, p99_ms: 11977 } })
    await flushPromises()
    expect(slow.text()).toContain('admin.ops.diagnosis.ttftHigh:{"ttft":"6678"}')
    slow.unmount()
  })

  it('shows gateway overhead on the TTFT card and warns only above 300ms', async () => {
    const fast = mountHeader({
      ...busy,
      ttft: { p90_ms: 4000 },
      gateway_overhead: {
        window_minutes: 60, sample_count: 353, p50_ms: 55, p90_ms: 68, p99_ms: 120, max_ms: 410,
        processing_p90_ms: 41, routing_p90_ms: 33, upload_p50_ms: 120, upload_p90_ms: 640, upload_max_ms: 2900
      }
    })
    await flushPromises()
    expect(fast.get('[data-testid="gateway-overhead-p90"]').text()).toBe('68')
    expect(fast.get('[data-testid="gateway-overhead-scope"]').text()).toContain('{"minutes":60}')
    // A slow client upload is shown on its own line and does not raise the gateway warning.
    expect(fast.get('[data-testid="gateway-upload-p90"]').text()).toBe('640')
    expect(fast.get('[data-testid="gateway-upload-p90"]').classes()).not.toContain('text-yellow-600')
    expect(fast.get('[data-testid="gateway-overhead-p90"]').classes()).not.toContain('text-yellow-600')
    expect(fast.text()).not.toContain('admin.ops.diagnosis.gatewayOverheadHigh')
    fast.unmount()

    const slow = mountHeader({
      ...busy,
      ttft: { p90_ms: 4000 },
      gateway_overhead: { window_minutes: 15, sample_count: 40, p90_ms: 420, processing_p90_ms: 380, routing_p90_ms: 40 }
    })
    await flushPromises()
    expect(slow.get('[data-testid="gateway-overhead-p90"]').classes()).toContain('text-yellow-600')
    expect(slow.text()).toContain('admin.ops.diagnosis.gatewayOverheadHigh:{"ms":"420"}')
    expect(slow.text()).toContain('admin.ops.diagnosis.gatewayOverheadHighAction:{"processing":"380","routing":"40"}')
    expect(slow.find('[data-testid="gateway-upload"]').exists()).toBe(false)
    slow.unmount()
  })

  it('hides gateway overhead when the overview has none (filtered view)', async () => {
    const wrapper = mountHeader({ ...busy, ttft: { p90_ms: 4000 } })
    await flushPromises()
    expect(wrapper.find('[data-testid="gateway-overhead"]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('OpsDashboardHeader health bar', () => {
  const busy = { ...overview, qps: { current: 0.2, peak: 0.3, avg: 0.1 }, error_rate: 0, upstream_error_rate: 0, sla: 1, health_score: 75 } as OpsDashboardOverview

  it('shows the score on a 0–100 bar read across, with ticks where the states change', async () => {
    const wrapper = mountHeader(busy)
    await flushPromises()
    const health = wrapper.get('[data-testid="ops-health"]')
    // No square frame or ring any more: one horizontal meter.
    expect(health.find('svg path[stroke-dasharray]').exists()).toBe(false)
    const meter = health.get('[role="meter"]')
    expect(meter.attributes('aria-valuemin')).toBe('0')
    expect(meter.attributes('aria-valuemax')).toBe('100')
    expect(meter.attributes('aria-valuenow')).toBe('75')
    expect(meter.attributes('aria-valuetext')).toBe('75 / 100 · admin.ops.riskyStatus')
    expect(meter.get('.ag-meter-fill').attributes('style')).toContain('width: 75%')
    expect(meter.findAll('.ag-meter-tick').map((tick) => tick.attributes('style'))).toEqual(['left: 60%;', 'left: 90%;'])
    expect(health.get('[data-testid="ops-health-meter"]').attributes('data-tone')).toBe('warn')
    expect(health.get('[data-testid="ops-health-score"]').text()).toBe('75')
    expect(health.get('[data-testid="ops-health-state"]').text()).toBe('admin.ops.riskyStatus')
    wrapper.unmount()
  })

  it.each([
    [96, 'good', 'admin.ops.healthyStatus'],
    [41, 'crit', 'admin.ops.healthMeter.critical']
  ])('colours a score of %i as %s and names the state', async (score, tone, word) => {
    const wrapper = mountHeader({ ...busy, health_score: score })
    await flushPromises()
    expect(wrapper.get('[data-testid="ops-health-meter"]').attributes('data-tone')).toBe(tone)
    expect(wrapper.get('[data-testid="ops-health-state"]').attributes('data-tone')).toBe(tone)
    expect(wrapper.get('[data-testid="ops-health-state"]').text()).toBe(word)
    wrapper.unmount()
  })

  it('keeps the bar empty while idle instead of claiming full health', async () => {
    const wrapper = mountHeader({ ...overview, qps: { current: 0, peak: 0, avg: 0 }, error_rate: 0, health_score: 100 } as OpsDashboardOverview)
    await flushPromises()
    const meter = wrapper.get('[data-testid="ops-health"] [role="meter"]')
    expect(meter.attributes('aria-valuenow')).toBe('0')
    expect(wrapper.get('[data-testid="ops-health-score"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="ops-health-state"]').text()).toBe('admin.ops.idleStatus')
    expect(wrapper.get('[data-testid="ops-health"]').text()).toContain('admin.ops.diagnosis.idle')
    wrapper.unmount()
  })

  it('colours only the reading, and names each range in ink under the scale', async () => {
    const wrapper = mountHeader(busy)
    await flushPromises()
    const meter = wrapper.get('[data-testid="ops-health-meter"]')
    // The fill is the value and the paper after it is what is left; where a state begins is a tick, never a colour.
    expect(meter.find('.ag-meter-zone').exists()).toBe(false)
    expect(meter.find('.ag-meter-ribbon').exists()).toBe(false)
    expect(meter.findAll('.ag-meter-tick')).toHaveLength(2)
    const ranges = wrapper.findAll('[data-testid="ops-health-legend"] > span')
    expect(ranges.map((range) => range.text())).toEqual(['admin.ops.healthMeter.critical 0–59', 'admin.ops.riskyStatus 60–89', 'admin.ops.healthyStatus 90–100'])
    expect(ranges.map((range) => range.attributes('data-current'))).toEqual([undefined, 'true', undefined])
    wrapper.unmount()
  })

  it('breaks the score down under the bar with the backend formula, and the parts add up to the score', async () => {
    const wrapper = mountHeader({
      ...busy,
      error_rate: 0.03,
      ttft: { p90_ms: 7900 },
      system_metrics: { cpu_usage_percent: 83.4, memory_usage_percent: 88.5, db_ok: true, redis_ok: true },
      job_heartbeats: [
        { job_name: 'cleanup', last_success_at: '2026-11-01T03:00:00Z', last_error_at: '2026-11-01T11:30:00Z' },
        { job_name: 'rollup', last_success_at: '2026-11-01T11:58:00Z' }
      ],
      health_score: 79
    } as unknown as OpsDashboardOverview)
    await flushPromises()
    const parts = wrapper.findAll('[data-testid="ops-health-parts"] .ag-health-part')
    expect(parts.map((part) => part.attributes('data-part'))).toEqual(['errors', 'ttft', 'storage', 'compute', 'jobs'])
    expect(parts.map((part) => part.get('.ag-health-part-score').text())).toEqual(['78', '81', '100', '80', '50'])
    expect(parts.map((part) => part.attributes('data-tone'))).toEqual(['warn', 'warn', 'good', 'warn', 'crit'])
    // Weighted 35/35/12/9/9, these parts give the backend's 79.
    const scores = [77.78, 80.67, 100, 79.83, 50]
    expect(Math.round([35, 35, 12, 9, 9].reduce((sum, weight, index) => sum + weight * scores[index]! / 100, 0))).toBe(79)
    expect(parts[4]!.text()).toContain('admin.ops.healthParts.jobsDetail:{"failed":1,"total":2}')
    wrapper.unmount()
  })

  it('says idle traffic has no breakdown instead of showing empty parts', async () => {
    const wrapper = mountHeader({ ...overview, qps: { current: 0, peak: 0, avg: 0 }, error_rate: 0, health_score: 100 } as OpsDashboardOverview)
    await flushPromises()
    expect(wrapper.find('[data-testid="ops-health-parts"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ops-health-parts-idle"]').text()).toBe('admin.ops.healthParts.idle')
    wrapper.unmount()
  })

  it('lists what is closest to its limit when there is little to fix', async () => {
    const thresholds = { sla_percent_min: 99.5, ttft_p99_ms_max: 10000, request_error_rate_percent_max: 1, upstream_error_rate_percent_max: 3 } as OpsMetricThresholds
    const wrapper = mountHeader({
      ...busy,
      request_count_sla: 100,
      sla: 0.9996,
      error_rate: 0.0011,
      upstream_error_rate: 0.004,
      ttft: { p99_ms: 8840 },
      system_metrics: { cpu_usage_percent: 31.2, memory_usage_percent: 48.1 },
      health_score: 97
    } as unknown as OpsDashboardOverview, thresholds)
    await flushPromises()
    const watch = wrapper.findAll('[data-testid="ops-health-watch"] .ag-health-watch-item')
    expect(watch.length).toBeGreaterThanOrEqual(3)
    // Ranked by the share of the way to the limit: TTFT 88%, memory 57%, CPU 39% …
    expect(watch.slice(0, 3).map((item) => item.attributes('data-watch'))).toEqual(['ttft', 'memory', 'cpu'])
    expect(watch[0]!.get('.ag-meter').attributes('data-tone')).toBe('warn')
    expect(watch[0]!.text()).toContain('admin.ops.healthWatch.used:{"share":"88%"}')
    wrapper.unmount()
  })

  it('shows up to four findings, and no watch list while three or more need attention', async () => {
    const wrapper = mountHeader({
      ...busy,
      error_rate: 0.0688,
      upstream_error_rate: 0.061,
      system_metrics: { cpu_usage_percent: 96.3, memory_usage_percent: 97.4, db_ok: false, redis_ok: false },
      health_score: 41
    } as unknown as OpsDashboardOverview, { sla_percent_min: 99.5, ttft_p99_ms_max: 10000, request_error_rate_percent_max: 1, upstream_error_rate_percent_max: 3 } as OpsMetricThresholds)
    await flushPromises()
    expect(wrapper.findAll('.ag-health-item')).toHaveLength(4)
    expect(wrapper.find('[data-testid="ops-health-watch"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('lists the first findings beside the bar', async () => {
    const wrapper = mountHeader({ ...busy, upstream_error_rate: 0.031, health_score: 72 } as OpsDashboardOverview)
    await flushPromises()
    const items = wrapper.findAll('.ag-health-item')
    expect(items[0].attributes('data-type')).toBe('warning')
    expect(items[0].text()).toContain('admin.ops.diagnosis.upstreamHigh:{"rate":"3.10"}')
    expect(items.at(-1)?.text()).toContain('admin.ops.diagnosis.healthLow:{"score":72}')
    expect(wrapper.get('.ag-health-findings').text()).toContain('admin.ops.healthMeter.findings:{"count":2}')
    wrapper.unmount()
  })
})

describe('OpsDashboardHeader gauges and ladders', () => {
  const thresholds: OpsMetricThresholds = { sla_percent_min: 99.5, ttft_p99_ms_max: 10000, request_error_rate_percent_max: 1, upstream_error_rate_percent_max: 3 }
  const traffic = {
    ...overview,
    qps: { current: 5, peak: 9, avg: 5 },
    sla: 0.99579, request_count_sla: 1000, success_count: 996, error_rate: 0.0042, upstream_error_rate: 0.018,
    duration: { p50_ms: 200, p90_ms: 400, p95_ms: 500, p99_ms: 1000, avg_ms: 260, max_ms: 9000 },
    ttft: { p50_ms: 1190, p90_ms: 3560, p95_ms: 4870, p99_ms: 9840, avg_ms: 1780, max_ms: 41200 }
  } as OpsDashboardOverview

  const fillOf = (card: ReturnType<ReturnType<typeof mountHeader>['get']>) => card.get('.ag-meter-fill').attributes('style')

  it('puts SLA and the error rates on gauges with the configured threshold as a tick', async () => {
    const wrapper = mountHeader(traffic, thresholds)
    await flushPromises()
    const sla = wrapper.get('[data-ops-card="sla"]')
    // 99.579% on a 99–100% scale, target 99.5% in the middle; within 0.1 point of the target it is a warning.
    expect(sla.get('[data-testid="ops-sla-value"]').text()).toBe('99.579%')
    expect(fillOf(sla)).toContain('width: 57.9%')
    expect(sla.get('.ag-meter-tick').attributes('style')).toBe('left: 50%;')
    expect(sla.get('.ag-meter').attributes('data-tone')).toBe('warn')
    expect(sla.get('.ag-ops-state').text()).toBe('admin.ops.metricGauge.nearTarget')
    expect(sla.get('.ag-meter-scale').text()).toContain('admin.ops.metricGauge.target:{"value":"99.5%"}')

    const errors = wrapper.get('[data-ops-card="errors"]')
    // 0.42% on a 0–2% scale (twice the 1% limit), so the limit tick sits in the middle.
    expect(fillOf(errors)).toContain('width: 21%')
    expect(errors.get('.ag-meter-tick').attributes('style')).toBe('left: 50%;')
    expect(errors.get('.ag-meter').attributes('data-tone')).toBe('good')
    expect(errors.find('.ag-ops-state').exists()).toBe(false)

    const upstream = wrapper.get('[data-ops-card="upstream"]')
    expect(fillOf(upstream)).toContain('width: 30%')
    expect(upstream.get('.ag-meter').attributes('data-tone')).toBe('good')
    wrapper.unmount()
  })

  it('leaves a gauge neutral when no threshold is configured', async () => {
    const wrapper = mountHeader(traffic)
    await flushPromises()
    expect(wrapper.get('[data-ops-card="sla"] .ag-meter').attributes('data-tone')).toBe('neutral')
    expect(wrapper.get('[data-ops-card="errors"] .ag-meter').attributes('data-tone')).toBe('neutral')
    expect(wrapper.find('[data-ops-card="sla"] .ag-meter-tick').exists()).toBe(false)
    wrapper.unmount()
  })

  it('draws the percentiles as a ladder on one scale and marks TTFT rows near the limit', async () => {
    const wrapper = mountHeader(traffic, thresholds)
    await flushPromises()
    const duration = wrapper.get('[data-ops-card="duration"]')
    expect(duration.findAll('.ag-ladder-label').map((label) => label.text())).toEqual(['P50', 'P90', 'P95', 'P99'])
    expect(duration.findAll('.ag-meter-fill').map((fill) => fill.attributes('style'))).toEqual(['width: 20%;', 'width: 40%;', 'width: 50%;', 'width: 100%;'])
    expect(duration.findAll('.ag-ladder-value').map((value) => value.text())).toEqual(['200', '400', '500', '1,000'])
    expect(duration.get('.ag-ops-note').text()).toContain('admin.ops.max 9,000 ms')

    const ttft = wrapper.get('[data-ops-card="ttft"]')
    // The 10s limit is within reach of the 9.84s tail: the scale runs a tenth past it, so the tick sits inside the bar.
    expect(ttft.findAll('.ag-ladder-row .ag-meter').map((meter) => meter.attributes('data-tone'))).toEqual(['neutral', 'neutral', 'neutral', 'warn'])
    expect(ttft.findAll('.ag-ladder-row .ag-meter-tick').map((tick) => tick.attributes('style'))).toEqual(Array(4).fill('left: 90.9%;'))
    expect(ttft.get('.ag-ops-figure .ag-ops-state').text()).toBe('admin.ops.metricGauge.nearLimit')
    wrapper.unmount()
  })
})

describe('OpsDashboardHeader system rows', () => {
  it('shows each system reading as a bar with its warning and alert ticks', async () => {
    const wrapper = mountHeader({
      ...overview,
      qps: { current: 1, peak: 1, avg: 1 },
      system_metrics: {
        id: 1, created_at: '2026-11-01T12:00:00Z', window_minutes: 1,
        cpu_usage_percent: 63.4, memory_usage_percent: 91, memory_used_mb: 7450, memory_total_mb: 8192,
        db_ok: false, redis_ok: true, redis_conn_total: 14, redis_conn_idle: 9, redis_pool_size: 50, goroutine_count: 1240
      },
      job_heartbeats: [
        { job_name: 'a', last_success_at: '2026-11-01T11:00:00Z', updated_at: '2026-11-01T11:00:00Z' },
        { job_name: 'b', last_success_at: '2026-11-01T10:00:00Z', last_error_at: '2026-11-01T11:00:00Z', updated_at: '2026-11-01T11:00:00Z' }
      ]
    } as OpsDashboardOverview)
    await flushPromises()
    const row = (key: string) => wrapper.get(`[data-system="${key}"]`)
    expect(row('cpu').get('.ag-meter').attributes('data-tone')).toBe('good')
    expect(row('cpu').findAll('.ag-meter-tick').map((tick) => tick.attributes('style'))).toEqual(['left: 80%;', 'left: 95%;'])
    expect(row('memory').get('.ag-meter').attributes('data-tone')).toBe('warn')
    expect(row('db').get('.ag-system-value').text()).toBe('admin.ops.systemDown')
    expect(row('db').get('.ag-meter').attributes('data-tone')).toBe('crit')
    expect(row('redis').get('.ag-system-value').text()).toBe('28%')
    expect(row('goroutines').get('.ag-system-value').text()).toBe('1,240')
    expect(row('jobs').get('.ag-system-value').text()).toBe('1 / 2')
    expect(row('jobs').get('.ag-meter').attributes('data-tone')).toBe('warn')
    wrapper.unmount()
  })
})
