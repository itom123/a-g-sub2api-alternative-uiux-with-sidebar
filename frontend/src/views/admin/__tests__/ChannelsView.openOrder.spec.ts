import { defineComponent, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChannelsView from '@/views/admin/ChannelsView.vue'
import { channelRoute, channelRows } from './channelViewFixtures'

const { listChannels, updateChannel, getGroups } = vi.hoisted(() => ({ listChannels: vi.fn(), updateChannel: vi.fn(), getGroups: vi.fn() }))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    channels: { list: listChannels, update: updateChannel },
    groups: { getAll: getGroups },
    settings: { getWebSearchEmulationConfig: vi.fn().mockResolvedValue({ enabled: false }) }
  }
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key, locale: ref('zh-CN') })
}))
enableAutoUnmount(afterEach)

const groups = [{ id: 1, name: 'First group', platform: 'openai', rate_multiplier: 1 }, { id: 2, name: 'Second group', platform: 'anthropic', rate_multiplier: 1 }]
const price = (platform: string, input_price: number) => ({ platform, models: [`${platform}-model`], billing_mode: 'token', input_price, output_price: null, cache_write_price: null, cache_read_price: null, per_request_price: null, intervals: [] })
const channels = [
  { id: 1, name: 'First', description: '', status: 'active', group_ids: [1], model_pricing: [price('openai', 0.000001)], model_mapping: {}, features_config: {}, created_at: '2026-12-01T00:00:00Z' },
  { id: 2, name: 'Second', description: '', status: 'active', group_ids: [2], model_pricing: [price('anthropic', 0.000002)], model_mapping: {}, features_config: {}, created_at: '2026-12-01T00:00:00Z' }
]

function mountView() {
  const slots = defineComponent({ template: '<section><slot name="filters" /><slot name="table" /><slot /></section>' })
  return mount(ChannelsView, {
    global: {
      provide: channelRoute('custom'),
      stubs: {
        StandardPricingCatalog: true, PricingVisibilityPanel: true, AppLayout: slots, TablePageLayout: slots,
        BaseDialog: defineComponent({ props: ['show'], template: '<section v-if="show" role="dialog"><slot /><slot name="footer" /></section>' }),
        DataTable: channelRows, Pagination: true, ConfirmDialog: true, EmptyState: true, Select: true, Icon: true, PlatformIcon: true, PricingEntryCard: true
      }
    }
  })
}

describe('opening two channels one after the other', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listChannels.mockResolvedValue({ items: channels, total: 2 })
    updateChannel.mockResolvedValue({})
  })

  it('keeps the second channel when the answer for the first one comes last', async () => {
    const wrapper = mountView()
    await flushPromises()
    const waiting: Array<() => void> = []
    getGroups.mockImplementation(() => new Promise(resolve => waiting.push(() => resolve(groups))))

    const [firstRow, secondRow] = wrapper.findAll('[data-testid="row-actions"]')
    await firstRow.get('[aria-label="admin.channels.catalog.maintainPrices"]').trigger('click')
    await secondRow.get('[aria-label="common.edit"]').trigger('click')
    expect(waiting).toHaveLength(2)

    waiting[1]()
    await flushPromises()
    expect((wrapper.get('[role="dialog"] input[required]').element as HTMLInputElement).value).toBe('Second')
    waiting[0]()
    await flushPromises()

    // The late answer changes neither the values nor the open view.
    expect(wrapper.get('[role="tab"][data-value="basic"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('[role="dialog"] [role="tab"]').map(tab => tab.attributes('data-value'))).toEqual(['basic', 'anthropic'])
    await wrapper.get('#channel-form').trigger('submit')
    await flushPromises()
    expect(updateChannel).toHaveBeenCalledTimes(1)
    expect(updateChannel.mock.calls[0][0]).toBe(2)
    expect(updateChannel.mock.calls[0][1]).toMatchObject({ name: 'Second', group_ids: [2], model_pricing: [{ platform: 'anthropic', input_price: 0.000002 }] })
  })
})
