import { defineComponent, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChannelsView from '@/views/admin/ChannelsView.vue'
import { channelRoute, channelRows } from './channelViewFixtures'

const { listChannels, updateChannel, showError } = vi.hoisted(() => ({ listChannels: vi.fn(), updateChannel: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/admin', () => ({
  adminAPI: {
    channels: { list: listChannels, update: updateChannel },
    groups: { getAll: vi.fn().mockResolvedValue([{ id: 1, name: 'First group', platform: 'openai', rate_multiplier: 1 }, { id: 2, name: 'Second group', platform: 'anthropic', rate_multiplier: 1 }]) },
    settings: { getWebSearchEmulationConfig: vi.fn().mockResolvedValue({ enabled: false }) }
  }
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key, locale: ref('zh-CN') })
}))
enableAutoUnmount(afterEach)

const price = (platform: string, model: string) => ({ platform, models: [model], billing_mode: 'token', input_price: 0.000001, output_price: null, cache_write_price: null, cache_read_price: null, per_request_price: null, intervals: [] })
const channel = (model_pricing: ReturnType<typeof price>[]) => ({ id: 1, name: 'First', description: '', status: 'active', group_ids: [1, 2], model_pricing, model_mapping: {}, features_config: {}, created_at: '2026-12-01T00:00:00Z' })

async function openEdit(model_pricing: ReturnType<typeof price>[]) {
  listChannels.mockResolvedValue({ items: [channel(model_pricing)], total: 1 })
  const slots = defineComponent({ template: '<section><slot name="filters" /><slot name="table" /><slot /></section>' })
  const wrapper = mount(ChannelsView, {
    global: {
      provide: channelRoute('custom'),
      stubs: {
        StandardPricingCatalog: true, PricingVisibilityPanel: true, AppLayout: slots, TablePageLayout: slots,
        BaseDialog: defineComponent({ props: ['show'], template: '<section v-if="show" role="dialog"><slot /><slot name="footer" /></section>' }),
        DataTable: channelRows, Pagination: true, ConfirmDialog: true, EmptyState: true, Select: true, Icon: true, PlatformIcon: true, PricingEntryCard: true
      }
    }
  })
  await flushPromises()
  await wrapper.get('[aria-label="common.edit"]').trigger('click')
  await flushPromises()
  return wrapper
}
type View = Awaited<ReturnType<typeof openEdit>>
const tab = (wrapper: View, view: string) => wrapper.get(`[role="dialog"] [role="tab"][data-value="${view}"]`)
async function save(wrapper: View) {
  await wrapper.get('#channel-form').trigger('submit')
  await flushPromises()
}

describe('a channel that cannot be saved', () => {
  beforeEach(() => { vi.clearAllMocks(); updateChannel.mockResolvedValue({}) })

  it('opens the platform with the fault and marks its tab until the next try', async () => {
    const wrapper = await openEdit([price('openai', 'fine'), price('anthropic', 'claude-*'), price('anthropic', 'claude-one')])
    await save(wrapper)
    expect(updateChannel).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('admin.channels.modelConflict')
    expect(tab(wrapper, 'anthropic').attributes('aria-selected')).toBe('true')
    // The mark stays while other views are read.
    await tab(wrapper, 'openai').trigger('click')
    expect(tab(wrapper, 'anthropic').find('.badge-danger').exists()).toBe(true)
    expect(tab(wrapper, 'openai').find('.badge-danger').exists()).toBe(false)

    await wrapper.get('[role="dialog"] input[required]').setValue('   ')
    await save(wrapper)
    expect(showError).toHaveBeenLastCalledWith('admin.channels.nameRequired')
    expect(tab(wrapper, 'basic').attributes('aria-selected')).toBe('true')
    expect(tab(wrapper, 'basic').find('.badge-danger').exists()).toBe(true)
    expect(tab(wrapper, 'anthropic').find('.badge-danger').exists()).toBe(false)
    expect(updateChannel).not.toHaveBeenCalled()
  })
})
