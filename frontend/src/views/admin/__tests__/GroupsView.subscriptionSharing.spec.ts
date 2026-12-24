import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminGroup } from '@/types'
import GroupsView from '@/views/admin/GroupsView.vue'

const {
  getAllGroups,
  listGroups,
  duplicateGroup,
  updateGroup,
  getModelAllowlistCandidates,
  getUsageSummary,
  getSubscriptionUsageSummary,
  getCapacitySummary,
  getLiveCapability,
  showSuccess,
  showError
} = vi.hoisted(() => ({
  getAllGroups: vi.fn(),
  listGroups: vi.fn(),
  duplicateGroup: vi.fn(),
  updateGroup: vi.fn(),
  getModelAllowlistCandidates: vi.fn(),
  getUsageSummary: vi.fn(),
  getSubscriptionUsageSummary: vi.fn(),
  getCapacitySummary: vi.fn(),
  getLiveCapability: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn()
}))

const authState = vi.hoisted(() => ({ isSimpleMode: false }))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    groups: {
      list: listGroups,
      duplicate: duplicateGroup,
      getModelAllowlistCandidates,
      getUsageSummary,
      getCapacitySummary,
      getLiveCapability,
      getAll: getAllGroups,
      create: vi.fn(),
      update: updateGroup,
      delete: vi.fn(),
      updateSortOrder: vi.fn()
    },
    subscriptions: {
      getUsageSummary: getSubscriptionUsageSummary
    },
    accounts: {
      list: vi.fn(),
      getById: vi.fn()
    }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showSuccess, showError })
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => authState
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key })
  }
})

const sourceGroup: AdminGroup = {
  id: 42,
  name: 'Primary',
  description: null,
  platform: 'openai',
  rate_multiplier: 1,
  rpm_limit: 0,
  is_exclusive: false,
  status: 'active',
  subscription_type: 'standard',
  daily_limit_usd: null,
  weekly_limit_usd: null,
  monthly_limit_usd: null,
  allow_image_generation: false,
  allow_batch_image_generation: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  batch_image_discount_multiplier: 0.5,
  batch_image_hold_multiplier: 0.6,
  image_price_1k: null,
  image_price_2k: null,
  image_price_4k: null,
  video_rate_independent: false,
  video_rate_multiplier: 1,
  video_price_480p: null,
  video_price_720p: null,
  video_price_1080p: null,
  web_search_price_per_call: null,
  peak_rate_enabled: false,
  peak_start: '',
  peak_end: '',
  peak_rate_multiplier: 1,
  claude_code_only: false,
  fallback_group_id: null,
  fallback_group_id_on_invalid_request: null,
  allow_messages_dispatch: false,
  default_mapped_model: '',
  messages_dispatch_model_config: undefined,
  require_oauth_only: false,
  require_privacy_set: false,
  created_at: '2026-07-16T00:00:00Z',
  updated_at: '2026-07-16T00:00:00Z',
  model_routing: null,
  model_routing_enabled: false,
  mcp_xml_inject: true,
  supported_model_scopes: [],
  account_count: 1,
  active_account_count: 1,
  rate_limited_account_count: 0,
  model_allowlist: undefined,
  sort_order: 10
}

const AppLayoutStub = defineComponent({
  template: '<main><slot /></main>'
})

const TablePageLayoutStub = defineComponent({
  template: '<section><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>'
})

const DataTableStub = defineComponent({
  props: {
    data: { type: Array, default: () => [] },
    columns: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false }
  },
  template: `<div><div v-for="row in data" :key="row.id"><div :data-test="'group-billing-' + row.id"><slot name="cell-billing_type" :row="row" /></div><div :data-test="'group-accounts-' + row.id"><slot name="cell-account_count" :row="row" /></div><div :data-test="'group-visibility-' + row.id"><slot name="cell-is_exclusive" :row="row" :value="row.is_exclusive" /></div><div :data-test="'group-visibility-card-' + row.id"><slot name="cell-is_exclusive" :row="row" :value="row.is_exclusive" mobile /></div><div :data-test="'group-status-' + row.id"><slot name="cell-status" :row="row" :value="row.status" /></div><div :data-test="'group-actions-' + row.id"><slot name="cell-actions" :row="row" /></div></div></div>`
})

const BaseDialogStub = defineComponent({
  props: {
    show: { type: Boolean, default: false }
  },
  template: '<div v-if="show"><slot /><slot name="footer" /></div>'
})

function mountView() {
  return mount(GroupsView, {
    global: {
      stubs: {
        AppLayout: AppLayoutStub,
        TablePageLayout: TablePageLayoutStub,
        DataTable: DataTableStub,
        Pagination: true,
        BaseDialog: BaseDialogStub,
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        PlatformIcon: true,
        Icon: true,
        GroupCapacityBadge: true,
        GroupRateMultipliersModal: true,
        GroupRPMOverridesModal: true,
        VueDraggable: true
      }
    }
  })
}


const planA: AdminGroup = { ...sourceGroup, id: 17, name: '订阅-A', subscription_type: 'subscription' }
const planB: AdminGroup = { ...sourceGroup, id: 18, name: '订阅-B', subscription_type: 'subscription' }

async function openEdit(group: AdminGroup) {
  listGroups.mockResolvedValue({ items: [group], total: 1, page: 1, page_size: 20, pages: 1 })
  updateGroup.mockResolvedValue(group)
  const wrapper = mountView()
  await flushPromises()
  await wrapper.findAll('button').find((button) => button.attributes('aria-label') === 'common.edit')!.trigger('click')
  await flushPromises()
  return wrapper
}

/** The plans a group may draw on: a list of boxes, a chosen one showing its turn. */
function sourceList(wrapper: ReturnType<typeof mountView>) {
  return wrapper.get('#edit-group-form').find('[data-testid="group-source-list-edit"]')
}

describe('GroupsView subscription sharing', () => {
  beforeEach(() => {
    authState.isSimpleMode = false
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const fn of [getAllGroups, listGroups, updateGroup, getModelAllowlistCandidates, getUsageSummary, getSubscriptionUsageSummary, getCapacitySummary, getLiveCapability, showSuccess, showError]) {
      fn.mockReset()
    }
    // Only the full group list (not the current page) feeds the source picker.
    getAllGroups.mockResolvedValue([sourceGroup, planA, planB])
    getModelAllowlistCandidates.mockResolvedValue([])
    getUsageSummary.mockResolvedValue([])
    getSubscriptionUsageSummary.mockResolvedValue([])
    getCapacitySummary.mockResolvedValue([])
    getLiveCapability.mockResolvedValue({ supported: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows accounts as available/total in the state colour, and composite routes as the last action', async () => {
    const rows: AdminGroup[] = [
      { ...sourceGroup, id: 1, account_count: 3, active_account_count: 3, rate_limited_account_count: 0 },
      { ...sourceGroup, id: 2, account_count: 3, active_account_count: 1, rate_limited_account_count: 1 },
      { ...sourceGroup, id: 3, account_count: 3, active_account_count: 0, rate_limited_account_count: 0, is_exclusive: true, status: 'inactive' },
      { ...sourceGroup, id: 4, account_count: 0, active_account_count: 0, rate_limited_account_count: 0, platform: 'composite' },
    ]
    listGroups.mockResolvedValue({ items: rows, total: rows.length, page: 1, page_size: 20, pages: 1 })
    const wrapper = mountView()
    await flushPromises()
    const accounts = (id: number) => wrapper.get(`[data-test="group-accounts-${id}"] [data-testid="group-accounts"]`)
    expect(accounts(1).text()).toBe('3/3')
    expect(accounts(1).attributes('data-tone')).toBe('ok')
    expect(accounts(2).text()).toBe('1/3')
    expect(accounts(2).attributes('data-tone')).toBe('warn')
    expect(accounts(2).attributes('aria-label')).toBe('admin.groups.accountsSummaryLimited')
    expect(accounts(3).attributes('data-tone')).toBe('crit')
    expect(accounts(4).text()).toBe('0/0')
    expect(accounts(4).attributes('data-tone')).toBe('none')
    // Visibility is a padlock (locked for 专属, open for 公开), named, with no box or text; status a signal head, each named (owner, 6 December).
    const visibility = (id: number) => wrapper.get(`[data-test="group-visibility-${id}"] [data-testid="group-visibility"]`)
    expect(visibility(3).attributes('data-exclusive')).toBe('true')
    expect(visibility(3).attributes('title')).toBe('admin.groups.exclusive')
    // The same padlock on a phone card (owner, 6 December: "no need even for the boxes"); its word is for screen readers.
    const onCard = (id: number) => wrapper.get(`[data-test="group-visibility-card-${id}"] [data-testid="group-visibility"]`)
    expect([1, 3].map((id) => onCard(id).get('icon-stub').attributes('name'))).toEqual(['lockOpen', 'lock'])
    expect(onCard(3).get('.sr-only').text()).toBe('admin.groups.exclusive')
    const status = (id: number) => wrapper.get(`[data-test="group-status-${id}"] [data-testid="group-status"]`)
    expect(status(3).attributes('data-status')).toBe('inactive')
    expect(status(3).get('svg.ag-signal').attributes('data-aspect')).toBe('stop')
    expect(status(3).attributes('title')).toBe('admin.accounts.status.inactive')
    expect(status(1).get('svg.ag-signal').attributes('data-aspect')).toBe('go')
    expect(status(1).find('.badge').exists()).toBe(false)
    expect(visibility(1).find('.badge').exists()).toBe(false)
    // Two labelled icon buttons and More; only composite groups add 路由 to the menu.
    const actions = (id: number) => wrapper.get(`[data-test="group-actions-${id}"]`).findAll('button').map((button) => button.attributes('data-testid'))
    const more = async (id: number) => {
      const button = wrapper.get(`[data-test="group-actions-${id}"] [data-testid="row-actions-more"]`)
      await button.trigger('click')
      const items = [...document.body.querySelectorAll('[role="menuitem"]')].map((item) => item.getAttribute('data-testid'))
      await button.trigger('click')
      return items
    }
    expect(actions(1)).toEqual(['group-edit', 'group-rate-multipliers', 'row-actions-more'])
    expect(await more(1)).toEqual(['group-rpm-overrides', 'group-duplicate', 'group-delete'])
    expect(await more(4)).toEqual(['group-composite-routes', 'group-rpm-overrides', 'group-duplicate', 'group-delete'])
    for (const button of wrapper.get('[data-test="group-actions-4"]').findAll('button')) expect(button.attributes('aria-label')).toBeTruthy()
    wrapper.unmount()
  })

  it('edits the ordered subscription sources of a standard group', async () => {
    const wrapper = await openEdit({ ...sourceGroup, subscription_source_group_ids: [17] })
    expect(getAllGroups).toHaveBeenCalled()
    const sources = sourceList(wrapper)
    expect(sources.findAll('label').map((label) => label.text())).toEqual(['订阅-A', '订阅-B'])
    expect(sources.get<HTMLInputElement>('input[value="17"]').element.checked).toBe(true)

    await sources.get('input[value="18"]').setValue(true)
    expect(sourceList(wrapper).findAll('label').map((label) => label.text())).toEqual(['订阅-A1', '订阅-B2'])
    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()

    expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
      subscription_source_any: false,
      subscription_source_group_ids: [17, 18],
    }))
    wrapper.unmount()
  })

  it('hides the source list and submits any-source when the switch is on', async () => {
    const wrapper = await openEdit({ ...sourceGroup, subscription_source_group_ids: [17] })
    expect(sourceList(wrapper).exists()).toBe(true)

    await wrapper.get('[data-testid="group-source-any-edit"]').trigger('click')
    await flushPromises()
    expect(sourceList(wrapper).exists()).toBe(false)

    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    expect(updateGroup).toHaveBeenCalledWith(42, expect.objectContaining({
      subscription_source_any: true,
      subscription_source_group_ids: [],
    }))
    wrapper.unmount()
  })

  it('shows no sharing controls on subscription groups and never submits group overflow', async () => {
    const wrapper = await openEdit({ ...planA, daily_limit_usd: 6, weekly_limit_usd: 10, monthly_limit_usd: 37 })
    expect(wrapper.get('#edit-group-form').text()).not.toContain('admin.groups.subscription.dailyLimit')
    expect(wrapper.get('#edit-group-form').text()).not.toContain('admin.groups.subscription.monthlyLimit')
    expect(wrapper.get('[data-test="group-billing-17"]').text()).not.toContain('admin.groups.limitMonth')
    // The billing trigger mounts the weekly allowance on focus or hover.
    const billing = wrapper.get('[data-test="group-billing-17"] [tabindex="0"]')
    expect(document.body.querySelector('[data-testid="group-subscription-details"]')).toBeNull()
    await billing.trigger('focusin')
    expect(document.body.querySelector('[data-testid="group-subscription-weekly"]')?.textContent).toContain('admin.groups.limitWeek')
    expect(document.body.querySelector('[data-testid="group-subscription-details"]')?.textContent).not.toContain('admin.groups.limitMonth')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(document.body.querySelector('[data-testid="group-subscription-details"]')).toBeNull()
    expect(sourceList(wrapper).exists()).toBe(false)
    expect(wrapper.find('[data-testid="group-source-any-edit"]').exists()).toBe(false)

    await wrapper.get('#edit-group-form').trigger('submit')
    await flushPromises()
    const payload = updateGroup.mock.calls[0][1]
    expect(payload).toMatchObject({ subscription_source_any: false, subscription_source_group_ids: [] })
    expect(payload).toMatchObject({ daily_limit_usd: 6, weekly_limit_usd: 10, monthly_limit_usd: 37 })
    expect(payload).not.toHaveProperty('subscription_overflow_to_balance')
    wrapper.unmount()
  })
})
