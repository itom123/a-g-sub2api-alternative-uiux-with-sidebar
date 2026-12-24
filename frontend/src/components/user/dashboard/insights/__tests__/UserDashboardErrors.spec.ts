import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DataTable from '@/components/common/DataTable.vue'
import UserDashboardErrors from '../UserDashboardErrors.vue'
import type { DashboardErrorRow } from '../types'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))
const item: DashboardErrorRow = { id: 4, created_at: '2026-10-31T12:00:00Z', model: 'model-a', inbound_endpoint: '/v1/messages', status_code: 429, category: 'rate_limit', platform: 'anthropic', message: 'safe message', key_name: 'my-key' }
const render = (props: Record<string, unknown> = {}) => mount(UserDashboardErrors, { props: { items: [item], loading: false, unavailable: false, ...props }, global: { stubs: { LoadingSpinner: true } } })
/** The list as a wide screen shows it, or as the cards of a phone. */
const screen = (wide: boolean) => vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: wide, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })))

describe('UserDashboardErrors', () => {
  it('renders safe error fields and emits detail selection', async () => {
    screen(true)
    const wrapper = render()
    const row = wrapper.get('tbody tr[data-row-id], tbody tr:not([aria-hidden="true"])')
    for (const text of ['model-a', '/v1/messages', 'my-key', '429', 'safe message', 'usage.errors.categories.rate_limit']) expect(row.text()).toContain(text)
    await row.trigger('click')
    expect(wrapper.emitted('select-error')).toEqual([[4]])
    expect(wrapper.text()).not.toMatch(/error_body|secret|user_id/i)
    vi.unstubAllGlobals()
  })

  it('distinguishes loading, unavailable, and no-error states', async () => {
    const wrapper = render({ items: [], loading: true })
    expect(wrapper.findComponent({ name: 'LoadingSpinner' }).exists()).toBe(true)
    await wrapper.setProps({ loading: false, unavailable: true })
    expect(wrapper.text()).toContain('accountInsights.errors.unavailable')
    await wrapper.setProps({ unavailable: false })
    expect(wrapper.text()).toContain('accountInsights.errors.noErrors')
  })

  it('gives a phone cards with a place for every field, and a wide screen one line a name', async () => {
    screen(false)
    const cards = render()
    expect(cards.find('table').exists()).toBe(false)
    const card = cards.get('.data-card')
    for (const text of ['model-a', '429', 'safe message', 'my-key']) expect(card.text()).toContain(text)
    await card.trigger('click')
    expect(cards.emitted('select-error')).toEqual([[4]])
    // Seven fields, each with its role on the card; the endpoint waits behind "more".
    const columns = cards.getComponent(DataTable).props('columns') as Array<{ key: string; mobileRole?: string }>
    expect(columns.map((column) => column.key)).toEqual(['model', 'inbound_endpoint', 'key_name', 'category', 'status_code', 'message', 'created_at'])
    expect(columns.every((column) => column.mobileRole)).toBe(true)

    screen(true)
    const wide = render()
    expect(wide.find('.data-card').exists()).toBe(false)
    // A name cut by its column says itself whole in its hint.
    expect(wide.get('.account-error-line[title="/v1/messages"]').exists()).toBe(true)
    expect(wide.get('.account-error-words').attributes('title')).toBe('safe message')
    vi.unstubAllGlobals()
  })
})
