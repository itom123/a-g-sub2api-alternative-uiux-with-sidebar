import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import OpsThroughputTrendChart from '../OpsThroughputTrendChart.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key,
    }),
  }
})

vi.mock('vue-chartjs', () => ({
  Line: {
    props: ['data', 'options'],
    template: '<div class="line-chart" />',
  },
}))

describe('OpsThroughputTrendChart', () => {
  const mountChart = (props: Record<string, unknown> = {}) => mount(OpsThroughputTrendChart, {
    props: { points: [], loading: false, timeRange: '1h', ...props },
    global: { stubs: { EmptyState: true, ChartKey: true } },
  })

  it('gives each control its own room of the title card, so nothing wraps on narrow screens', () => {
    const header = mountChart().get('[data-testid="throughput-chart-header"]')
    expect(header.classes()).toContain('ag-title-card')
    expect(header.findAll('.ag-title-side').map((side) => side.findAll('button').map((button) => button.text()))).toEqual([
      ['admin.ops.requestDetails.details'],
      // No zoom plugin is installed, so there is no zoom to reset and no button that would do nothing.
      ['admin.ops.charts.downloadChart'],
    ])
    expect(mountChart({ fullscreen: true }).findAll('button')).toHaveLength(0)
  })

  it('does not call an unreadable range an empty one', () => {
    expect(mountChart().findComponent({ name: 'EmptyState' }).exists()).toBe(true)
    const failed = mountChart({ failed: true })
    // The shape of a plot, and a dash in place of words that claim there was nothing.
    expect(failed.getComponent({ name: 'EmptyState' }).props('title')).toBe('—')
  })
})
