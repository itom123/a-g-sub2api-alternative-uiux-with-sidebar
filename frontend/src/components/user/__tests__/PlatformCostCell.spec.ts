import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { currencyRate } from '@/utils/currency'
import PlatformCostCell from '../PlatformCostCell.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' } })
afterEach(() => { currencyRate.value = null })

const cost = (platform: string, today: number, total: number) => ({ platform, today_actual_cost: today, total_actual_cost: total })
const tooltip = () => document.body.querySelector('[role="tooltip"]')

describe('PlatformCostCell', () => {
  it('reads two decimals, keeps small amounts visible, and holds all four in the title', () => {
    const wrapper = mount(PlatformCostCell, { props: { usage: cost('openai', 0.001, 12.34567) } })
    const [today, total] = wrapper.findAll('.ag-cost-lines > span')
    expect(today!.text()).toBe('admin.users.today ¥0.0070')
    expect(total!.text()).toBe('admin.users.total ¥86.42')
    expect(total!.attributes('title')).toBe('¥86.4197')
  })

  it('shows a dash for a user without a reading and no details for zero usage', () => {
    expect(mount(PlatformCostCell).text()).toBe('—')
    const zero = mount(PlatformCostCell, { props: { usage: cost('', 0, 0), byPlatform: [] } })
    expect(zero.text()).toContain('¥0')
    expect(zero.find('[data-testid="usage-breakdown"]').exists()).toBe(false)
  })

  it('opens the platforms by tap or focus and dismisses them with Escape, blur or a tap elsewhere', async () => {
    const wrapper = mount(PlatformCostCell, {
      props: { usage: cost('', 1, 3), byPlatform: [cost('anthropic', 0.2, 0.5), cost('openai', 0.5, 2)] },
      attachTo: document.body
    })
    const trigger = wrapper.get('[data-testid="usage-breakdown"]')
    expect(tooltip()).toBeNull()
    await trigger.trigger('click')
    await flushPromises()
    const rows = [...tooltip()!.querySelectorAll('tbody tr')].map(row => [...row.children].map(cell => cell.textContent))
    // The dearest platform first; what no platform explains is named, so the shares add up to the reading.
    expect(rows).toEqual([
      ['OpenAI', '¥3.5000', '¥14.0000'],
      ['Claude', '¥1.4000', '¥3.5000'],
      ['admin.users.platformOther', '¥2.1000', '¥3.5000']
    ])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(tooltip()).toBeNull()
    await trigger.trigger('focusin')
    await flushPromises()
    expect(tooltip()).not.toBeNull()
    await trigger.trigger('focusout')
    await flushPromises()
    expect(tooltip()).toBeNull()
    await trigger.trigger('click')
    await flushPromises()
    document.body.click()
    await flushPromises()
    expect(tooltip()).toBeNull()
  })
})
