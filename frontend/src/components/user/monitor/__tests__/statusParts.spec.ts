import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MonitorHero from '../MonitorHero.vue'
import StatusCells from '../StatusCells.vue'
import { monitorState } from '../statusCells'

vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key }),
}))
afterEach(() => { document.body.innerHTML = '' })

describe('status strip', () => {
  const cells = [{ state: 'ok' as const, lines: ['18:00', 'Up'] }, { state: 'bad' as const, lines: ['18:03', 'Down'] }, { state: 'none' as const, lines: [] }]
  it('is one picture with a sentence, and says a cell only while it is pointed at', async () => {
    const wrapper = mount(StatusCells, { props: { cells, label: 'Up, 1 of 2' }, attachTo: document.body })
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Up, 1 of 2')
    expect(wrapper.findAll('.status-cell').map(cell => cell.attributes('data-state'))).toEqual(['ok', 'bad', 'none'])
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    await wrapper.findAll('.status-cell')[1]!.trigger('pointerover')
    await nextTick()
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('18:03Down')
    await wrapper.findAll('.status-cell')[2]!.trigger('pointerover')
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    wrapper.unmount()
  })
  it('never draws an unchecked channel as well', () => {
    expect(['operational', 'degraded', 'failed', 'error', '', null].map(status => monitorState(status as never))).toEqual(['ok', 'warn', 'bad', 'bad', 'none', 'none'])
  })
})

describe('the title card of the channel status', () => {
  const card = (props: object) => mount(MonitorHero, { props: { overallStatus: 'operational', intervalSeconds: 60, window: '7d', loading: false, ...props }, global: { stubs: { Select: true, RefreshButton: true, Icon: true } } }).get('h2')
  it('calls nothing healthy before a channel was read', () => {
    expect(card({ empty: true }).text()).toBe('monitorCommon.notChecked')
    expect(card({ empty: true }).find('[data-state="none"]').exists()).toBe(true)
    expect(card({}).text()).toBe('channelStatus.overall.operational')
    expect(card({ overallStatus: 'degraded' }).find('.status-mark[data-state="warn"]').exists()).toBe(true)
  })
})
