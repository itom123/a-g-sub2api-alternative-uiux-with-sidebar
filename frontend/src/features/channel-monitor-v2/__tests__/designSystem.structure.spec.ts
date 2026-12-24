/**
 * Structure contracts: channel-monitor-v2 + studio shells must use project
 * design-system utility classes rather than isolated flat RGB skins.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')

function read(rel: string) {
  return readFileSync(resolve(root, rel), 'utf8')
}

describe('channel-monitor-v2 design system structure', () => {
  it('user status is one AG frame: shared toolbar, tabs that are the key, cells, and its explanation folded', () => {
    const wrapper = read('views/user/ChannelStatusV2View.vue')
    expect(wrapper).toContain('AvailabilityView')
    const src = read('features/model-availability/AvailabilityView.vue')
    expect(src).toContain('<AppLayout>')
    expect(src).toContain('ag-set')
    // The page header says the title; the frame does not repeat it.
    expect(src).not.toMatch(/<h1[\s>]/)
    expect(src).not.toContain('page-title')
    expect(src).toContain('<RecordToolbar>')
    expect(src).toContain('btn btn-secondary')
    // Walls inside the frame are soft (--ag-wall); ink is for words and marks.
    expect(src).toContain('var(--ag-wall)')
    expect(src).toContain('var(--ag-ink)')
    expect(src).toContain('var(--ag-crit-ink)')
    expect(src).toContain('--ag-rule-soft-share')
    // The shared tabs carry the roles, the keys and the counts; a count of none is said too.
    expect(src).toContain('<ViewTabs')
    expect(src).toContain('show-zero')
    expect(src).toContain('role="tabpanel"')
    expect(src).toContain('<StatusCells')
    // What the states mean waits behind its name, closed at first.
    expect(src).toContain(':aria-expanded="explained"')
    expect(src).toContain('const explained = ref(false)')
    expect(src).toContain('data-state=')
    expect(src).not.toContain('position: sticky')
    expect(src).not.toContain('sticky top-0')
    expect(src).not.toContain('rounded-3xl')
    // Phone density is verified in browser cases; retain the no-fixed-width guard.
    expect(src).not.toMatch(/min-width:\s*980px/)
    expect(src).not.toMatch(/min-w-\[980px\]/)
  })

  it('RelayPulseMatrix uses card chrome, matrix scroll, and hover tooltips (no click modal)', () => {
    const src = read('features/channel-monitor-v2/RelayPulseMatrix.vue')
    expect(src).toContain('class="card')
    expect(src).toContain('card-header')
    expect(src).toContain('card-body')
    expect(src).toContain('matrix-scroll')
    expect(src).toMatch(/max-h-\[min\(42vh/)
    expect(src).toContain('overflow-auto')
    expect(src).toContain('pulse-tooltip')
    expect(src).toContain('rounded-3xl')
    expect(src).toContain('ring-1 ring-gray-900/5')
    expect(src).not.toContain('modal-overlay')
    expect(src).not.toContain('modal-content')
  })

  it('MetricCell uses stat-card utility', () => {
    const src = read('features/channel-monitor-v2/MetricCell.vue')
    expect(src).toContain('stat-card')
    expect(src).toContain('stat-label')
    expect(src).toContain('stat-value')
    expect(src).toContain('rounded-3xl')
  })

  it('MonitorTrendChart is a plot room: title card, one key, and one height waiting, empty or drawn', () => {
    const src = read('features/channel-monitor-v2/MonitorTrendChart.vue')
    expect(src).toContain('ag-plot-room')
    expect(src).toContain('<TitleCard')
    expect(src).toContain('<ChartKey')
    expect(src).toContain('EmptyState')
    expect(src).toContain('.monitor-trend-state { min-height: 454px; }')
    // The way back to the whole range exists only once the range was narrowed.
    expect(src).toContain('v-if="zoomed"')
    expect(src).not.toContain('rounded-3xl')
  })

  it('FilterMultiSelect uses rounded-xl input chrome and dropdown utility', () => {
    const src = read('features/channel-monitor-v2/FilterMultiSelect.vue')
    expect(src).toContain('rounded-xl')
    expect(src).toContain('dropdown')
    expect(src).toContain('dropdown-item')
  })

  it('MonitorSettingsPanel is made of shared sections with one floor in sight, without duplicating the dialog heading', () => {
    const src = read('features/channel-monitor-v2/MonitorSettingsPanel.vue')
    expect(src).not.toContain('<h2')
    expect(src).toContain('btn btn-primary')
    expect(src).toContain('<SetSection')
    expect(src).toContain('<SettingRow')
    expect(src).toContain('tab-active')
    // One scroll, the dialog's own: no list inside scrolls by itself, and the save button stays on the lower wall.
    expect(src).not.toMatch(/max-h-\[/)
    expect(src).toMatch(/\.monitor-settings-floor[^{]*\{ position: sticky/)
  })

  it('admin ChannelMonitorView opens V2 directly without a duplicate title or legacy switch', () => {
    const src = read('views/admin/ChannelMonitorView.vue')
    expect(src).toContain('AppLayout')
    expect(src).toContain('AdminChannelOverview')
    expect(src).not.toContain('page-title')
    expect(src).not.toContain('tablist')
    expect(src).not.toContain('isChannelMonitorV1Mode')
    expect(src).not.toContain('adminAPI')
  })
})
