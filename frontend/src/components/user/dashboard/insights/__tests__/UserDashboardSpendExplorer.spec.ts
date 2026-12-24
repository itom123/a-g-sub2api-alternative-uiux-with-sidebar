import { mount, type DOMWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UserDashboardSpendExplorer from '../UserDashboardSpendExplorer.vue'
import { currencyRate } from '@/utils/currency'
import { choice } from '../../__tests__/choices'
import type { DashboardKeyUsageRow } from '../types'

vi.mock('vue-i18n', async () => ({ ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'), useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))

const key = (id: number, name: string, cost: number, requests: number, tokens: number, deleted = false): DashboardKeyUsageRow => ({
  apiKeyId: id, keyName: name, status: 'active', selectedRangeCostUsd: cost, lifetimeCostUsd: cost, todayCostUsd: 0, requests,
  inputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, outputTokens: 0, totalTokens: tokens, favouriteModel: null, lastUsedAt: null, deleted,
})
const models = [
  { model: 'model-a', requests: 30, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 3000, cost: 10, actual_cost: 7.5 },
  { model: 'model-b', requests: 10, input_tokens: 0, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 9000, cost: 3, actual_cost: 2.5 },
]
const rangeStats = { total_actual_cost: 10, total_cost: 13 } as never
/** The exact lines behind a row's figure; they open on hover, focus and touch alike. */
async function behind(row: DOMWrapper<Element>) {
  await row.get('.account-explorer-value [tabindex="0"]').trigger('focusin')
  const lines = [...document.body.querySelectorAll('[role="tooltip"] dl > div')].map((line) => [line.querySelector('dt')!.textContent!.replace('accountInsights.explorer.', ''), line.querySelector('dd')!.textContent])
  await row.get('.account-explorer-value [tabindex="0"]').trigger('focusout')
  return Object.fromEntries(lines)
}

describe('UserDashboardSpendExplorer', () => {
  beforeEach(() => { currencyRate.value = null })

  it('ranks keys by spend with their share and cost per call, and a key opens its details', async () => {
    const w = mount(UserDashboardSpendExplorer, { props: { keys: [key(1, 'Small', 2, 4, 100), key(2, 'Big', 8, 16, 200)], models, rangeStats } })
    const rows = w.findAll('.account-explorer-row')
    expect(rows.map((row) => row.attributes('data-row'))).toEqual(['key-2', 'key-1'])
    expect(rows[0]!.get('.account-explorer-share').text()).toBe('80%')
    expect(rows[0]!.get('.account-explorer-bar > i').attributes('style')).toBe('width: 80%;')
    expect(rows[0]!.get('.account-explorer-value').text()).toBe('$8.00')
    expect(await behind(rows[0]!)).toEqual({ 'measures.requests': '16', 'measures.tokens': '200', perCall: '$0.50' })
    await rows[0]!.get('button.account-explorer-name').trigger('click')
    expect(w.emitted('select-key')?.[0]).toEqual([2])
    // The standard price and what was saved; what was paid is the range's figure above the list, and is not said twice.
    expect(w.get('[data-testid="explorer-totals"]').text()).not.toContain('$10.00')
    expect(w.get('[data-testid="explorer-totals"]').text()).toContain('$13.00')
    expect(w.get('[data-testid="explorer-totals"]').text()).toContain('$3.00')
    // A rate above the standard price saves nothing, and the standard price is still said; at the same price both would repeat.
    await w.setProps({ rangeStats: { total_actual_cost: 13, total_cost: 10 } as never })
    expect(w.get('[data-testid="explorer-totals"]').text()).toBe('accountInsights.explorer.standard$10.00')
    await w.setProps({ rangeStats: { total_actual_cost: 10, total_cost: 10 } as never })
    expect(w.find('[data-testid="explorer-totals"]').exists()).toBe(false)
  })

  it('keeps the cost of one call readable below a cent', async () => {
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    const w = mount(UserDashboardSpendExplorer, { props: { keys: [key(1, 'Tiny', 0.1, 1000, 100)], models: [], rangeStats } })
    expect((await behind(w.get('.account-explorer-row'))).perCall).toBe('¥0.0007')
  })

  it('pivots to models and re-ranks by the chosen measure, with what each saved', async () => {
    const w = mount(UserDashboardSpendExplorer, { props: { keys: [], models, rangeStats } })
    const dimension = choice(w, 'explorer-dimension')
    expect([dimension.offers(), dimension.chosen(), dimension.name()]).toEqual([['keys', 'models', 'groups'], 'keys', 'accountInsights.explorer.dimension'])
    await dimension.choose('models')
    let rows = w.findAll('.account-explorer-row')
    expect(rows.map((row) => row.attributes('data-row'))).toEqual(['model-model-a', 'model-model-b'])
    expect(await behind(rows[0]!)).toEqual({ 'measures.requests': '30', 'measures.tokens': '3,000', perCall: '$0.25', standard: '$10.00', saved: '$2.50' })
    expect(rows[0]!.find('button').exists()).toBe(false)
    expect(choice(w, 'explorer-measure').offers()).toContain('tokens')
    await choice(w, 'explorer-measure').choose('tokens')
    rows = w.findAll('.account-explorer-row')
    expect(rows.map((row) => row.attributes('data-row'))).toEqual(['model-model-b', 'model-model-a'])
    expect(rows[0]!.get('.account-explorer-share').text()).toBe('75%')
    // The figure on the row is the chosen one; the others wait behind it.
    expect(await behind(rows[0]!)).toMatchObject({ 'measures.cost': '$2.50', 'measures.requests': '10' })
  })

  it('folds everything past eight into one row, and shows the empty state with nothing to rank', () => {
    const many = Array.from({ length: 11 }, (_, index) => key(index + 1, `Key ${index + 1}`, 11 - index, 1, 1))
    const w = mount(UserDashboardSpendExplorer, { props: { keys: many, rangeStats } })
    const rows = w.findAll('.account-explorer-row')
    expect(rows).toHaveLength(9)
    expect(rows.at(-1)!.attributes('data-other')).toBe('true')
    expect(rows.at(-1)!.text()).toContain('accountInsights.explorer.other:{"count":3}')
    const empty = mount(UserDashboardSpendExplorer, { props: { keys: [], rangeStats } })
    expect(empty.find('.account-explorer-row').exists()).toBe(false)
    expect(empty.text()).toContain('accountInsights.explorer.empty')
  })
})
