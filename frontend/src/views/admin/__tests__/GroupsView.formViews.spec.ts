import { defineComponent } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminGroup } from '@/types'
import GroupsView from '@/views/admin/GroupsView.vue'
import { currencyRate } from '@/utils/currency'

// What the four views of the group form must keep: every stored price can be saved again, and no setting hides.
const api = vi.hoisted(() => ({ list: vi.fn(), getAll: vi.fn(), create: vi.fn(), update: vi.fn() }))
vi.mock('@/api/admin', () => ({
  adminAPI: {
    groups: { ...api, getModelAllowlistCandidates: vi.fn().mockResolvedValue([]), getUsageSummary: vi.fn().mockResolvedValue([]), getCapacitySummary: vi.fn().mockResolvedValue([]), getLiveCapability: vi.fn().mockResolvedValue({ supported: false }) },
    subscriptions: { getUsageSummary: vi.fn().mockResolvedValue([]) },
    accounts: { list: vi.fn(), getById: vi.fn() }
  }
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isSimpleMode: false }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))
enableAutoUnmount(afterEach)

const group = (over: Partial<AdminGroup>) => ({
  id: 42, name: 'Primary', description: null, platform: 'openai', rate_multiplier: 1, rpm_limit: 0, is_exclusive: false, status: 'active', subscription_type: 'standard',
  daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null, allow_image_generation: false, image_rate_independent: false, image_rate_multiplier: 1,
  image_price_1k: null, image_price_2k: null, image_price_4k: null, image_price_8k: null, video_price_480p: null, video_price_720p: null, video_price_1080p: null,
  claude_code_only: false, fallback_group_id: null, fallback_group_id_on_invalid_request: null, model_routing: null, model_routing_enabled: false, supported_model_scopes: [], account_count: 0, sort_order: 0, ...over
}) as unknown as AdminGroup

const slots = defineComponent({ template: '<section><slot name="filters" /><slot name="table" /><slot /></section>' })
async function mountView(rows: AdminGroup[] = []) {
  api.list.mockResolvedValue({ items: rows, total: rows.length, page: 1, page_size: 20, pages: 1 })
  const wrapper = mount(GroupsView, {
    global: {
      stubs: {
        AppLayout: slots, TablePageLayout: slots, Pagination: true, ConfirmDialog: true, EmptyState: true, Select: true, Icon: true, PlatformIcon: true,
        DataTable: defineComponent({ props: ['data'], template: '<div><div v-for="row in data" :key="row.id"><slot name="cell-actions" :row="row" /></div></div>' }),
        BaseDialog: defineComponent({ props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' }),
        GroupRateMultipliersModal: true, GroupRPMOverridesModal: true, VueDraggable: true
      }
    }
  })
  await flushPromises()
  return wrapper
}
type View = Awaited<ReturnType<typeof mountView>>
async function edit(over: Partial<AdminGroup>) {
  const wrapper = await mountView([group(over)])
  await wrapper.get('[data-testid="group-edit"]').trigger('click')
  await flushPromises()
  return wrapper
}
const button = (wrapper: View, text: string) => wrapper.findAll('button').find(item => item.text() === text)!
const field = (wrapper: View, id: string) => wrapper.get<HTMLInputElement>(`[id$="-form-${id}"]`)

describe('the group form in views', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    api.getAll.mockResolvedValue([])
    api.create.mockResolvedValue({})
    api.update.mockResolvedValue({})
    // No round number: a dollar price is a long decimal in yuan.
    currencyRate.value = { cnyPerUsd: 7.1234, source: 'fixture', rateDate: '2026-12-20', updatedAt: '', nextRefreshAt: '' }
  })
  afterEach(() => { currencyRate.value = null })

  it.each([
    ['openai', { allow_image_generation: true, image_price_1k: 0.131, image_price_4k: 0.263, image_price_8k: 0.51234, web_search_price_per_call: 0.011 }],
    ['grok', { allow_image_generation: true, image_price_2k: 0.02, video_price_480p: 0.051, video_price_1080p: 0.253, video_model_prices: { 'grok-imagine-video': { '720p': 0.0725 } }, search_price_per_1k: 5.1, audio_tts_price_per_million_chars: 15.2 }]
  ])('lets a stored %s price be saved at any exchange rate and sends the same dollars', async (platform, prices) => {
    const probe = Object.assign(document.createElement('input'), { type: 'number', step: '0.001', value: String(0.131 * 7.1234) })
    expect(probe.validity.stepMismatch).toBe(true)

    const wrapper = await edit({ platform, ...prices } as Partial<AdminGroup>)
    const form = wrapper.get<HTMLFormElement>('#edit-group-form')
    expect(form.findAll('input').filter(input => !input.element.checkValidity()).map(input => input.attributes('id'))).toEqual([])
    await form.trigger('submit')
    await flushPromises()
    expect(api.update).toHaveBeenCalledWith(42, expect.objectContaining(prices))
  })

  it('keeps the independent image multiplier in reach while image generation is off', async () => {
    const wrapper = await edit({ image_rate_independent: true, image_rate_multiplier: 1.4 })
    expect(wrapper.get('[id$="-switch-edit-allow-image"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.find('[id$="-form-image-price-1k"]').exists()).toBe(false)
    expect(field(wrapper, 'image-rate-multiplier').element.value).toBe('1.4')
    await field(wrapper, 'image-rate-multiplier').setValue('1.6')
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    expect(api.update).toHaveBeenCalledWith(42, expect.objectContaining({ allow_image_generation: false, image_rate_independent: true, image_rate_multiplier: 1.6 }))
  })

  it('says in yuan what the one dollar price costs, and sends the dollars', async () => {
    const wrapper = await edit({ allow_image_generation: true })
    const room = () => field(wrapper, 'image-price-8k').element.closest('.field-room')!
    expect(room().textContent).toBe('8K ($)')
    await field(wrapper, 'image-price-8k').setValue('0.5')
    expect(room().textContent).toBe('8K ($)= ¥3.5617')
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    expect(api.update).toHaveBeenCalledWith(42, expect.objectContaining({ image_price_8k: 0.5 }))
  })

  it('asks an Antigravity group for a model family only while none is chosen', async () => {
    const wrapper = await edit({ platform: 'antigravity', supported_model_scopes: [] })
    const warned = () => wrapper.findAll('[role="status"]').some(line => line.text() === '▲ admin.groups.supportedScopes.hint')
    expect(warned()).toBe(true)
    await wrapper.get('[role="group"][aria-label="admin.groups.supportedScopes.title"] input').setValue(true)
    expect(warned()).toBe(false)
  })

  it('starts a new group without the routing switch of an abandoned one', async () => {
    const wrapper = await mountView()
    const routing = () => wrapper.get('[id$="-switch-create-form-model-routing-enabled"]')
    await button(wrapper, 'admin.groups.createGroup').trigger('click')
    await routing().trigger('click')
    expect(routing().attributes('aria-checked')).toBe('true')
    await button(wrapper, 'common.cancel').trigger('click')
    await button(wrapper, 'admin.groups.createGroup').trigger('click')
    expect(routing().attributes('aria-checked')).toBe('false')
  })
})
