import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import OpsErrorDistributionChart from '../OpsErrorDistributionChart.vue'
import OpsErrorTrendChart from '../OpsErrorTrendChart.vue'
import OpsSwitchRateTrendChart from '../OpsSwitchRateTrendChart.vue'
import OpsThroughputTrendChart from '../OpsThroughputTrendChart.vue'
import OpsTrafficSources from '../OpsTrafficSources.vue'

vi.mock('chart.js', () => ({
  Chart: { register: vi.fn(), defaults: { set: vi.fn(), plugins: { tooltip: {} } }, instances: {} },
  CategoryScale: {},
  Filler: {},
  Legend: {},
  LineElement: {},
  LinearScale: {},
  PointElement: {},
  Title: {},
  Tooltip: {},
}))

vi.mock('vue-chartjs', async () => {
  const { defineComponent } = await import('vue')

  return {
    Line: defineComponent({
      name: 'LineChartStub',
      props: {
        data: { type: Object, required: true },
        options: { type: Object, default: () => ({}) },
      },
      template: '<div class="line-stub" />',
    }),
  }
})

vi.mock('../../utils/opsFormatters', () => ({
  formatHistoryLabel: (date: string | undefined) => date ?? '',
  sumNumbers: (values: Array<number | null | undefined>) =>
    values.reduce<number>((total, value) => total + (typeof value === 'number' && Number.isFinite(value) ? value : 0), 0),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()

  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

const EmptyStateStub = defineComponent({
  name: 'EmptyState',
  props: {
    title: { type: String, default: '' },
    description: { type: String, default: '' },
  },
  template: '<div class="empty-state-stub" />',
})

const globalStubs = {
  stubs: {
    EmptyState: EmptyStateStub,
  },
}

describe('Ops SLA-scoped error charts', () => {
  it('错误分布图按 SLA 错误数统计，不把业务限制错误算进请求错误分布', () => {
    const wrapper = mount(OpsErrorDistributionChart, {
      props: {
        loading: false,
        data: {
          total: 10,
          items: [
            { status_code: 400, total: 7, sla: 2, business_limited: 5 },
            { status_code: 503, total: 3, sla: 0, business_limited: 3 },
          ],
        },
      },
      global: globalStubs,
    })

    const rows = wrapper.findAll('[data-row]')
    expect(rows.map((row) => row.attributes('data-row'))).toEqual(['client'])
    expect(rows[0]!.get('strong').text()).toBe('admin.ops.client')
    expect(rows[0]!.get('b').text()).toBe('2')
    expect(rows[0]!.text()).toContain('100%')
  })

  it('错误分布图在只有业务限制错误时显示为空态', () => {
    const wrapper = mount(OpsErrorDistributionChart, {
      props: {
        loading: false,
        data: {
          total: 4,
          items: [{ status_code: 500, total: 4, sla: 0, business_limited: 4 }],
        },
      },
      global: globalStubs,
    })

    expect(wrapper.find('[data-row]').exists()).toBe(false)
    expect(wrapper.getComponent(EmptyStateStub).props('title')).toBe('admin.ops.charts.emptyError')
  })

  // The owner, 5 December: "The display when there is no data in the operational monitor or any other screen [is] too empty."
  it.each([
    ['traffic sources', OpsTrafficSources, { byPlatform: [], topGroups: [] }, 'rows', 'admin.ops.charts.emptyRequest'],
    ['error classes', OpsErrorDistributionChart, { data: null }, 'rows', 'admin.ops.charts.emptyError'],
    ['error trend', OpsErrorTrendChart, { points: [], timeRange: '1h' }, 'plot', 'admin.ops.charts.emptyError'],
    ['throughput', OpsThroughputTrendChart, { points: [], timeRange: '1h' }, 'plot', 'admin.ops.charts.emptyRequest'],
    ['account switches', OpsSwitchRateTrendChart, { points: [], timeRange: '5h' }, 'plot', 'admin.ops.charts.emptyRequest'],
  ])('draws the shape of what belongs there while there is nothing: %s', async (_, component, props, shape, words) => {
    const wrapper = mount(component as typeof OpsErrorTrendChart, { props: { loading: false, ...props } as never, global: globalStubs })
    const empty = wrapper.getComponent(EmptyStateStub)
    expect(empty.attributes()).toMatchObject({ shape, compact: '' })
    expect(empty.props('title')).toBe(words)
    // An answer that did not come is not the same as nothing: a dash, in the same shape.
    await wrapper.setProps({ failed: true })
    expect(wrapper.getComponent(EmptyStateStub).props('title')).toBe('—')
    wrapper.unmount()
  })

  it('错误趋势图的请求错误详情按钮只按 SLA 错误启用', () => {
    const wrapper = mount(OpsErrorTrendChart, {
      props: {
        loading: false,
        timeRange: '1h',
        points: [
          {
            bucket_start: '2026-05-18T00:00:00Z',
            error_count_total: 5,
            business_limited_count: 5,
            error_count_sla: 0,
            upstream_error_count_excl_429_529: 0,
            upstream_429_count: 0,
            upstream_529_count: 0,
          },
        ],
      },
      global: globalStubs,
    })

    const requestErrorsButton = wrapper.findAll('button')[0]
    expect(requestErrorsButton.attributes('disabled')).toBeDefined()
  })
})
