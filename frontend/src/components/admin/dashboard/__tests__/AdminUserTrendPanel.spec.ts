import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import AdminUserTrendPanel from '../AdminUserTrendPanel.vue'

vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('vue-chartjs', () => ({ Line: { name: 'Line', props: ['data', 'options'], template: '<i />' } }))

const date = '2026-12-23 08:00'
const user = (user_id: number, tokens: number) => ({ date, user_id, username: `user-${user_id}`, email: '', requests: 1, tokens, cost: 0, actual_cost: 0 })

function panel() {
  const wrapper = mount(AdminUserTrendPanel, {
    props: { points: [user(1, 300), user(2, 200), user(3, 100)], labels: [date], metric: 'tokens', dataMetric: 'tokens' },
    global: { stubs: { TitleCard: true } },
  })
  const line = () => wrapper.findComponent({ name: 'Line' })
  return {
    wrapper,
    row: (index: number) => wrapper.findAll('button.ag-user-trend-row')[index]!,
    widths: () => (line().props('data') as any).datasets.map((set: { borderWidth: number }) => set.borderWidth),
    faded: () => (line().props('data') as any).datasets.map((set: { borderColor: string; pointBackgroundColor: string }) => set.borderColor !== set.pointBackgroundColor),
    hidden: () => (line().props('data') as any).datasets.map((set: { hidden: boolean }) => set.hidden),
  }
}

describe('AdminUserTrendPanel', () => {
  it('brings the user under the pointer forward and lets the others step back', async () => {
    const { row, widths, faded } = panel()
    expect(faded()).toEqual([false, false, false])
    await row(1).trigger('pointerenter')
    expect(faded()).toEqual([true, false, true])
    expect(widths()).toEqual([2, 3, 2])
    await row(1).trigger('pointerleave')
    expect(faded()).toEqual([false, false, false])
  })

  it('leaves the other lines at full strength while the pointer rests on a user who is switched off', async () => {
    const { wrapper, row, faded, hidden } = panel()
    await row(0).trigger('pointerenter')
    await row(0).trigger('click')
    expect(hidden()).toEqual([true, false, false])
    expect(faded()).toEqual([false, false, false])
    expect(row(0).attributes('aria-pressed')).toBe('false')
    await wrapper.get('.ag-user-trend-reset').trigger('click')
    expect(hidden()).toEqual([false, false, false])
    expect(faded()).toEqual([false, true, true])
  })
})
