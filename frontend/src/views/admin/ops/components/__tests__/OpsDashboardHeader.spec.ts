import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import OpsDashboardHeader from '../OpsDashboardHeader.vue'
import type { OpsDashboardOverview, OpsMetricThresholds } from '@/api/admin/ops'

vi.mock('@/api', () => ({ adminAPI: { groups: { getAll: vi.fn().mockResolvedValue([]) } } }))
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
    expect(slow.text()).toContain('admin.ops.diagnosis.ttftHigh:{"ttft":"6,678"}')
    slow.unmount()
  })

  it('reports a slow gateway with where its time went, and nothing below 300ms', async () => {
    const fast = mountHeader({ ...busy, ttft: { p90_ms: 4000 }, gateway_overhead: { window_minutes: 60, sample_count: 353, p90_ms: 68, upload_p90_ms: 640 } })
    await flushPromises()
    expect(fast.text()).not.toContain('admin.ops.diagnosis.gatewayOverheadHigh')
    fast.unmount()

    const slow = mountHeader({ ...busy, ttft: { p90_ms: 4000 }, gateway_overhead: { window_minutes: 15, sample_count: 40, p90_ms: 420, processing_p90_ms: 380, routing_p90_ms: 40 } })
    await flushPromises()
    expect(slow.text()).toContain('admin.ops.diagnosis.gatewayOverheadHigh:{"ms":"420"}')
    expect(slow.text()).toContain('admin.ops.diagnosis.gatewayOverheadHighAction:{"processing":"380","routing":"40"}')
    slow.unmount()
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
    expect(wrapper.get('[data-testid="ops-health"]').text()).toContain('admin.ops.diagnosis.idleImpact')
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
    const parts = wrapper.findAll('[data-testid="ops-health-parts"] li')
    expect(parts.map((part) => part.attributes('data-row'))).toEqual(['errors', 'ttft', 'storage', 'compute', 'jobs'])
    expect(parts.map((part) => part.get('b').text())).toEqual(['78', '81', '100', '80', '50'])
    expect(parts.map((part) => part.attributes('data-tone'))).toEqual(['warn', 'warn', 'good', 'warn', 'crit'])
    // Weighted 35/35/12/9/9, these parts give the backend's 79.
    const scores = [77.78, 80.67, 100, 79.83, 50]
    expect(Math.round([35, 35, 12, 9, 9].reduce((sum, weight, index) => sum + weight * scores[index]! / 100, 0))).toBe(79)
    expect(parts[4]!.text()).toContain('admin.ops.healthParts.jobsDetail:{"failed":1,"total":2}')
    wrapper.unmount()
  })

  // The owner, 5 December: "we should not just have the blank space underneath the health bar".
  it('shows the breakdown at rest, and a press folds it down to its name', async () => {
    const wrapper = mountHeader({ ...busy, health_score: 97, sla: 0.9996, request_count_sla: 100, ttft: { p99_ms: 8840 } } as OpsDashboardOverview, { sla_percent_min: 99.5, ttft_p99_ms_max: 10000 } as OpsMetricThresholds)
    await flushPromises()
    const fold = wrapper.get('[data-testid="ops-health-how"]')
    const lists = () => ['parts', 'watch'].map((list) => wrapper.findAll(`[data-testid="ops-health-${list}"] li`).length)
    expect(fold.attributes('aria-expanded')).toBe('true')
    expect(lists().every((rows) => rows > 0)).toBe(true)
    await fold.trigger('click')
    expect(fold.attributes('aria-expanded')).toBe('false')
    expect(lists()).toEqual([0, 0])
    expect(wrapper.find('[data-testid="ops-health-legend"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ops-health-breakdown"]').text()).toBe('admin.ops.healthParts.title')
    await fold.trigger('click')
    expect(lists().every((rows) => rows > 0)).toBe(true)
    // On a wall there are no controls.
    await wrapper.setProps({ fullscreen: true })
    expect(wrapper.find('[data-testid="ops-health-how"]').exists()).toBe(false)
    expect(lists().every((rows) => rows > 0)).toBe(true)
    wrapper.unmount()
  })

  it('puts what is wrong before what the score is made of', async () => {
    const wrapper = mountHeader({ ...busy, error_rate: 0.0688 } as OpsDashboardOverview)
    await flushPromises()
    const order = wrapper.findAll('[data-testid="ops-health"], [data-testid="ops-diagnosis"], [data-testid="ops-health-breakdown"], [data-testid="ops-metrics"]')
    expect(order.map((section) => section.attributes('data-testid'))).toEqual(['ops-health', 'ops-diagnosis', 'ops-health-breakdown', 'ops-metrics'])
    wrapper.unmount()
  })

  it('says idle traffic has no breakdown instead of showing empty parts', async () => {
    const wrapper = mountHeader({ ...overview, qps: { current: 0, peak: 0, avg: 0 }, error_rate: 0, health_score: 100 } as OpsDashboardOverview)
    await flushPromises()
    expect(wrapper.find('[data-testid="ops-health-parts"]').exists()).toBe(false)
    // Nothing to open: the state already says there was no traffic.
    expect(wrapper.find('[data-testid="ops-health-how"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="ops-health-reason"]').text()).toBe('admin.ops.diagnosis.idleImpact')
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
    const watch = wrapper.findAll('[data-testid="ops-health-watch"] li')
    expect(watch.length).toBeGreaterThanOrEqual(3)
    // Ranked by the share of the way to the limit: TTFT 88%, memory 57%, CPU 39% …
    expect(watch.slice(0, 3).map((item) => item.attributes('data-row'))).toEqual(['ttft', 'memory', 'cpu'])
    expect(watch[0]!.get('.ag-meter').attributes('data-tone')).toBe('warn')
    expect(watch[0]!.get('b').text()).toBe('88%')
    expect(watch[0]!.get('[role="meter"]').attributes('aria-valuetext')).toBe('admin.ops.healthWatch.used:{"share":"88%"}')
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
    const rows = () => wrapper.findAll('[data-testid="ops-findings"] > li')
    expect(rows()).toHaveLength(4)
    // The rest wait behind their number, and each says what to do.
    const more = wrapper.get('[data-testid="ops-findings-more"]')
    expect(more.text()).toBe('admin.ops.healthMeter.more:{"count":2}')
    await more.trigger('click')
    expect(rows()).toHaveLength(6)
    expect(rows()[0]!.text()).toContain('admin.ops.diagnosis.dbDownAction')
    expect(wrapper.find('[data-testid="ops-health-parts"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ops-health-watch"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says under the score what is wrong, most urgent first', async () => {
    const wrapper = mountHeader({ ...busy, upstream_error_rate: 0.031, error_rate: 0.04, health_score: 72 } as OpsDashboardOverview)
    await flushPromises()
    const items = wrapper.findAll('[data-testid="ops-findings"] > li')
    expect(items.map((item) => item.attributes('data-type'))).toEqual(['warning', 'critical'])
    expect(items[0]!.text()).toContain('admin.ops.diagnosis.upstreamHigh:{"rate":"3.10"}')
    expect(items[1]!.text()).toContain('admin.ops.diagnosis.errorHigh:{"rate":"4.00"}')
    expect(wrapper.get('[data-testid="ops-health-reason"]').text()).toBe('admin.ops.healthMeter.findings:{"count":2}')
    wrapper.unmount()
  })

  it('names a low score as the finding only when nothing else explains it, and says nothing when all is well', async () => {
    const low = mountHeader(busy)
    await flushPromises()
    expect(low.get('[data-testid="ops-findings"]').text()).toContain('admin.ops.diagnosis.healthLow:{"score":75}')
    low.unmount()
    const well = mountHeader({ ...busy, health_score: 97 })
    await flushPromises()
    expect(well.find('[data-testid="ops-findings"]').exists()).toBe(false)
    well.unmount()
  })
})

describe('OpsDashboardHeader limits', () => {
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
    const sla = wrapper.get('[data-limit="sla"]')
    // 99.579% on a 99–100% scale, target 99.5% in the middle; within 0.1 point of the target it is a warning.
    expect(sla.get('.ops-reading-value').text()).toBe('99.579%')
    expect(fillOf(sla)).toContain('width: 57.9%')
    expect(sla.get('.ag-meter-tick').attributes('style')).toBe('left: 50%;')
    expect(sla.get('.ag-meter').attributes('data-tone')).toBe('warn')
    expect(sla.get('[data-testid="ops-reading-state"]').text()).toBe('admin.ops.metricGauge.nearTarget')
    expect(sla.get('.ops-reading-note').text()).toContain('99.5%')

    const errors = wrapper.get('[data-limit="errors"]')
    // 0.42% on a 0–2% scale (twice the 1% limit), so the limit tick sits in the middle.
    expect(fillOf(errors)).toContain('width: 21%')
    expect(errors.get('.ag-meter-tick').attributes('style')).toBe('left: 50%;')
    expect(errors.get('.ag-meter').attributes('data-tone')).toBe('good')
    expect(errors.find('[data-testid="ops-reading-state"]').exists()).toBe(false)
    expect(errors.get('.ops-reading-note').text()).toBe('admin.ops.metricGauge.limit:{"value":"1%"}')

    const upstream = wrapper.get('[data-limit="upstream"]')
    expect(fillOf(upstream)).toContain('width: 30%')
    expect(upstream.get('.ag-meter').attributes('data-tone')).toBe('good')
    wrapper.unmount()
  })

  it('leaves a gauge neutral when no threshold is configured', async () => {
    const wrapper = mountHeader(traffic)
    await flushPromises()
    expect(wrapper.get('[data-limit="sla"] .ag-meter').attributes('data-tone')).toBe('neutral')
    expect(wrapper.get('[data-limit="errors"] .ag-meter').attributes('data-tone')).toBe('neutral')
    expect(wrapper.find('[data-limit="sla"] .ag-meter-tick').exists()).toBe(false)
    wrapper.unmount()
  })

  it('puts the TTFT tail against its limit and opens each list from its own room', async () => {
    const wrapper = mountHeader(traffic, thresholds)
    await flushPromises()
    const ttft = wrapper.get('[data-limit="ttft"]')
    expect(ttft.get('.ops-reading-value').text()).toBe('9,840 ms')
    expect(ttft.get('[data-testid="ops-reading-state"]').text()).toBe('admin.ops.metricGauge.nearLimit')
    expect(ttft.get('.ops-reading-note').text()).toContain('10,000 ms')
    for (const key of ['sla', 'errors', 'upstream', 'ttft']) await wrapper.get(`[data-limit="${key}"] button`).trigger('click')
    expect(wrapper.emitted('openErrorDetails')).toEqual([['request'], ['upstream']])
    expect(wrapper.emitted('openRequestDetails')).toEqual([
      [{ title: 'admin.ops.requestDetails.title', kind: 'error' }],
      [{ title: 'admin.ops.ttftLabel', kind: 'success', sort: 'ttft_desc' }]
    ])
    // On a wall nothing opens, and the one way out is on the page.
    await wrapper.setProps({ fullscreen: true })
    expect(wrapper.findAll('[data-limit] button')).toHaveLength(0)
    await wrapper.get('[aria-label="admin.ops.fullscreen.exit"]').trigger('click')
    expect(wrapper.emitted('exitFullscreen')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('OpsDashboardHeader before and without data', () => {
  it('keeps every room with a dash while nothing has arrived, and never calls that idle or healthy', async () => {
    const wrapper = mount(OpsDashboardHeader, {
      props: { overview: null, platform: '', groupId: null, timeRange: '1h', queryMode: 'auto', loading: false, lastUpdated: null },
      global: { stubs: { Select: true, BaseDialog: true, Icon: true } }
    })
    await flushPromises()
    expect(wrapper.get('[data-testid="ops-health-score"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="ops-health-state"]').text()).toBe('admin.ops.healthMeter.unknown')
    expect(wrapper.findAll('[data-limit] .ops-reading-value').map((value) => value.text())).toEqual(['—', '—', '—', '—'])
    expect(wrapper.find('[data-testid="ops-findings"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
