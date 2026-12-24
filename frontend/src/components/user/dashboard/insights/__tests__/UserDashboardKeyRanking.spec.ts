import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import UserDashboardKeyRanking from '../UserDashboardKeyRanking.vue'
import type { DashboardKeyUsageRow } from '../types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))

const rows: DashboardKeyUsageRow[] = [
  { apiKeyId: 2, keyName: 'busy-key', status: 'active', selectedRangeCostUsd: 2, lifetimeCostUsd: 4, todayCostUsd: 1, requests: 10, inputTokens: 1, cacheCreationTokens: 0, cacheReadTokens: 0, outputTokens: 2, totalTokens: 3, favouriteModel: 'model-a', lastUsedAt: '2026-10-31T00:00:00Z', deleted: false },
  { apiKeyId: 1, keyName: 'empty-key', status: 'active', selectedRangeCostUsd: null, lifetimeCostUsd: null, todayCostUsd: null, requests: null, inputTokens: null, cacheCreationTokens: null, cacheReadTokens: null, outputTokens: null, totalTokens: null, favouriteModel: null, lastUsedAt: null, deleted: false },
]

describe('UserDashboardKeyRanking', () => {
  it('renders the already sorted input with missing values last and emits only requested sort changes', async () => {
    const wrapper = mount(UserDashboardKeyRanking, { props: { rows, loading: false, selectedKeyId: null, deleted: false }, global: { stubs: { LoadingSpinner: true } } })
    const rendered = wrapper.findAll('tbody tr')
    expect(rendered[0].text()).toContain('busy-key')
    expect(rendered[1].text()).toContain('empty-key')
    expect(wrapper.text()).not.toContain('sk-')
    expect(wrapper.text()).not.toContain('secret')
    await wrapper.findAll('thead button')[0].trigger('click')
    expect(wrapper.emitted('sort-change')).toEqual([[ 'cost' ]])
    expect(wrapper.emitted('select-key')).toBeUndefined()
  })

  it('emits key selection without exposing secret material', async () => {
    const wrapper = mount(UserDashboardKeyRanking, { props: { rows, loading: false, selectedKeyId: null, unavailable: true }, global: { stubs: { LoadingSpinner: true } } })
    await wrapper.findAll('tbody button')[0].trigger('click')
    expect(wrapper.emitted('select-key')).toEqual([[2]])
    expect(wrapper.text()).toContain('accountInsights.common.dataUnavailable')
  })

  it('counts the keys at its foot, beside the export', async () => {
    const wrapper = mount(UserDashboardKeyRanking, { props: { rows, loading: false, selectedKeyId: null, activeKeys: 1, totalKeys: 2 }, global: { stubs: { LoadingSpinner: true } } })
    expect(wrapper.get('[data-testid="active-keys"]').text()).toBe('1')
    expect(wrapper.get('[data-testid="total-keys"]').text()).toBe('2')
    await wrapper.get('.account-export').trigger('click')
    expect(wrapper.emitted('export-csv')).toHaveLength(1)
  })

  it('uses one shared column structure, and names every cell for the stacked form', () => {
    const wrapper = mount(UserDashboardKeyRanking, { props: { rows, loading: false, selectedKeyId: null, deleted: false }, global: { stubs: { LoadingSpinner: true } } })
    // The table runs from wall to wall (.ag-module-table): the page's card styles would inset it.
    expect(wrapper.get('[data-testid="account-key-ranking"]').classes()).not.toContain('card')
    expect(wrapper.get('table').classes()).toContain('ag-module-table')
    expect(wrapper.findAll('col')).toHaveLength(7)
    expect(wrapper.findAll('thead th')).toHaveLength(7)
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('td').length)).toEqual([7, 7])
    const widths = wrapper.findAll('col').map((col) => parseFloat((col.element as HTMLElement).style.width))
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100)
    const labels = wrapper.findAll('tbody tr:first-child td').map((cell) => cell.attributes('data-label'))
    expect(labels).toEqual(['accountInsights.keys.name', 'accountInsights.keys.rangeCost', 'accountInsights.keys.lifetimeCost', 'accountInsights.keys.calls', 'accountInsights.keys.tokens', 'accountInsights.keys.lastUse', ''])
    expect(wrapper.get('tbody tr button').attributes('aria-label')).toBe('accountInsights.keys.openDetails · busy-key')
    expect(wrapper.find('tbody tr td:first-child').attributes('data-label')).toBe('accountInsights.keys.name')
  })
  it('uses an em dash for missing call and token values', () => {
    const wrapper = mount(UserDashboardKeyRanking, { props: { rows, loading: false, selectedKeyId: null, deleted: false }, global: { stubs: { LoadingSpinner: true } } })
    const emptyRow = wrapper.findAll('tbody tr')[1]
    const cell = (label: string) => emptyRow.get(`[data-label="accountInsights.keys.${label}"]`).text()
    expect([cell('calls'), cell('tokens')]).toEqual(['—', '—'])
    expect(cell('lastUse')).toBe('accountInsights.keys.neverUsed')
  })

  it('groups the digits of calls and tokens and splits the last use into its day and its hour', () => {
    const wrapper = mount(UserDashboardKeyRanking, {
      props: { rows: [{ ...rows[0], requests: 6001, totalTokens: 1234567, lastUsedAt: '2026-10-31T12:34:00' }], loading: false, selectedKeyId: null },
      global: { stubs: { LoadingSpinner: true } },
    })
    const cell = (label: string) => wrapper.get(`tbody [data-label="accountInsights.keys.${label}"]`)
    expect([cell('calls').text(), cell('tokens').text()]).toEqual(['6,001', '1,234,567'])
    const when = cell('lastUse').get('time')
    expect(when.attributes('datetime')).toBe('2026-10-31T12:34:00')
    expect(when.findAll('span').map((part) => part.text())).toEqual(['10/31/2026', '12:34'])
  })

  it('names a state other than active beside the key, and leaves a deleted key without a way in', () => {
    const states = ['active', 'inactive', 'quota_exhausted', 'expired', 'paused_by_plugin']
    const wrapper = mount(UserDashboardKeyRanking, {
      props: {
        rows: [
          ...states.map((status, index) => ({ ...rows[0], apiKeyId: index + 1, keyName: `key-${status}`, status })),
          { ...rows[0], apiKeyId: 9, keyName: 'gone', status: 'deleted', deleted: true },
        ],
        loading: false,
        selectedKeyId: null,
      },
      global: { stubs: { LoadingSpinner: true } },
    })
    const rendered = wrapper.findAll('tbody tr')
    expect(rendered.map((row) => row.find('.badge').exists() ? row.get('.badge').text() : null)).toEqual([
      null, 'keys.status.inactive', 'keys.status.quota_exhausted', 'keys.status.expired', 'paused_by_plugin', 'usage.errors.keyDeleted',
    ])
    // A cut name stays whole in its hint.
    expect(rendered.map((row) => row.get('.account-key-name').attributes('title'))).toEqual([...states.map((status) => `key-${status}`), 'gone'])
    expect(rendered.map((row) => row.find('button').exists())).toEqual([true, true, true, true, true, false])
    expect(rendered[5].get('.badge').attributes('title')).toBe('accountInsights.keys.deleted')
  })
})

it('shows the active direction on desktop and uses the same field on a phone', async () => {
  const wrapper = mount(UserDashboardKeyRanking, {
    props: { rows, loading: false, selectedKeyId: null, sortKey: 'calls', sortOrder: 'asc' },
  })
  expect(wrapper.get('th[aria-sort="ascending"]').text()).toContain('accountInsights.keys.calls')
  expect(wrapper.findAll('th[aria-sort]')).toHaveLength(1)
  expect(wrapper.get<HTMLSelectElement>('select').element.value).toBe('calls')
  // Two lines a key below 1280px: the second shows the figure the list is sorted by.
  expect(wrapper.get('table').attributes('data-sort')).toBe('calls')
  await wrapper.get('.ag-card-sort button').trigger('click')
  await wrapper.get('select').setValue('lastUsedAt')
  expect(wrapper.emitted('sort-change')).toEqual([['calls'], ['lastUsedAt']])
})
