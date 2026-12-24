import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UserDashboardKeyDrilldown from '../UserDashboardKeyDrilldown.vue'

vi.mock('vue-i18n', async (original) => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/currency', async (importOriginal) => ({ ...await importOriginal<typeof import('@/utils/currency')>(), cnyNumber: (value: number) => String(value) }))

const daily = { items: [{ date: '2026-10-31', requests: 3, input_tokens: 10, output_tokens: 20, cache_read_tokens: 2, cache_write_tokens: 1, total_tokens: 33, cost: 2, actual_cost: 1234 }], days: 1, start_date: '2026-10-31', end_date: '2026-10-31' }
const models = [{ model: 'model-a', requests: 3, input_tokens: 10, output_tokens: 20, cache_creation_tokens: 1, cache_read_tokens: 2, total_tokens: 33, cost: 2, actual_cost: 1 }]
const render = (props: Record<string, unknown> = {}) => mount(UserDashboardKeyDrilldown, { props: { keyInfo: { id: 1, name: 'my-key' } as never, daily, models, loading: false, ...props }, global: { stubs: { LoadingSpinner: true } } })
const screen = (wide: boolean) => vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: wide, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })))
afterEach(() => { vi.unstubAllGlobals() })

describe('UserDashboardKeyDrilldown', () => {
  it('renders daily token composition and model split', () => {
    screen(true)
    const wrapper = render()
    expect(wrapper.get('h3').text()).toBe('my-key')
    expect(wrapper.text()).not.toMatch(/secret|sk-/i)
    const table = (id: string) => {
      const rows = wrapper.get(`[data-testid="${id}"]`)
      const heads = rows.findAll('thead th').map((head) => head.text())
      const cells = rows.findAll('tbody td').map((cell) => cell.text())
      return Object.fromEntries(heads.map((head, index) => [head, cells[index]]))
    }
    expect(table('key-daily-usage')).toEqual({
      'accountInsights.charts.date': '2026-10-31', 'accountInsights.charts.requests': '3', 'accountInsights.charts.tokens': '33',
      'accountInsights.drilldown.input': '10', 'accountInsights.drilldown.cacheCreation': '1', 'accountInsights.drilldown.cacheRead': '2',
      'accountInsights.drilldown.output': '20', 'accountInsights.charts.actual': '¥1,234',
    })
    // The kinds of token stand in the order of the chart's key, and both tables name a figure with the same word.
    expect(wrapper.findAll('[data-testid="key-daily-usage"] thead th').slice(3, 7).map((head) => head.text())).toEqual(['input', 'output', 'cacheCreation', 'cacheRead'].map((name) => `accountInsights.drilldown.${name}`))
    expect(table('key-model-split')).toEqual({ 'accountInsights.charts.model': 'model-a', 'accountInsights.charts.requests': '3', 'accountInsights.charts.tokens': '33', 'accountInsights.charts.actual': '¥1' })
  })

  it('says what a narrow ranking has no room for: the whole life, the tokens and the last use', async () => {
    const wrapper = render()
    expect(wrapper.find('[data-testid="key-facts"]').exists()).toBe(false)
    const row = { apiKeyId: 1, keyName: 'my-key', lifetimeCostUsd: 1234, totalTokens: 6001, lastUsedAt: '2026-10-31T12:34:00' }
    await wrapper.setProps({ row: row as never })
    const facts = () => Object.fromEntries(wrapper.findAll('[data-testid="key-facts"] > div').map((fact) => [fact.get('dt').text(), fact.get('dd').text()]))
    expect(facts()).toMatchObject({ 'accountInsights.keys.lifetimeCost': '¥1,234', 'accountInsights.keys.tokens': '6,001' })
    expect(facts()['accountInsights.keys.lastUse']).toMatch(/12:34/)
    await wrapper.setProps({ row: { ...row, lifetimeCostUsd: null, totalTokens: null, lastUsedAt: null } as never })
    expect(Object.values(facts())).toEqual(['—', '—', 'accountInsights.keys.neverUsed'])
  })

  it('gives a phone the same figures as cards', () => {
    screen(false)
    const wrapper = render()
    expect(wrapper.find('table').exists()).toBe(false)
    const day = wrapper.get('[data-testid="key-daily-usage"] .data-card').text()
    for (const text of ['2026-10-31', '¥1,234', 'accountInsights.drilldown.cacheRead', '33']) expect(day).toContain(text)
    expect(wrapper.get('[data-testid="key-model-split"] .data-card').text()).toContain('model-a')
  })

  it('emits close and handles loading, failed and empty detail states', async () => {
    const wrapper = render({ keyInfo: null, daily: null, models: [] })
    expect(wrapper.get('button').text()).toBe('accountInsights.common.close')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.get('[data-testid="key-daily-usage"]').text()).toContain('accountInsights.empty.noUsage')
    expect(wrapper.get('[data-testid="key-model-split"]').text()).toContain('accountInsights.common.noData')
    // One part can fail or load while the other stands.
    await wrapper.setProps({ dailyError: true })
    expect(wrapper.findAll('[role="alert"] h3').map((title) => title.text())).toEqual(['accountInsights.drilldown.unavailable'])
    // What could not be read offers to read it again.
    await wrapper.get('[data-testid="key-daily-usage"] [role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ dailyError: false, modelsLoading: true })
    expect(wrapper.get('[data-testid="key-model-split"]').findComponent({ name: 'LoadingSpinner' }).exists()).toBe(true)
    expect(wrapper.get('[data-testid="key-daily-usage"]').findComponent({ name: 'LoadingSpinner' }).exists()).toBe(false)
    await wrapper.setProps({ loading: true, modelsLoading: false })
    expect(wrapper.findAllComponents({ name: 'LoadingSpinner' })).toHaveLength(2)
  })
})
