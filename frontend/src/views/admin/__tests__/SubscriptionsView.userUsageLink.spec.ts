import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'

import SubscriptionsView from '../SubscriptionsView.vue'

const { listSubscriptions, assignSubscription, getAllGroups, listUsers, searchUsageUsers, showError } = vi.hoisted(() => ({
  listSubscriptions: vi.fn(),
  assignSubscription: vi.fn(),
  showError: vi.fn(),
  getAllGroups: vi.fn(),
  listUsers: vi.fn(),
  searchUsageUsers: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    subscriptions: { list: listSubscriptions, assign: assignSubscription },
    groups: { getAll: getAllGroups },
    users: { list: listUsers },
    usage: { searchUsers: searchUsageUsers }
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess: vi.fn()
  })
}))

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, params?: { id?: number }) =>
        key === 'admin.redeem.userPrefix' ? `User #${params?.id}` : key
    })
  }
})

const DataTableStub = {
  props: ['data', 'error'],
  template: `
    <div>
      <div v-for="row in data" :key="row.id">
        <slot name="cell-user" :row="row" />
      </div>
      <p v-if="error" data-test="failed">{{ error }}</p>
      <slot v-else-if="!data.length" name="empty" />
    </div>
  `
}

const RouterLinkStub = defineComponent({
  name: 'RouterLink',
  props: { to: { type: Object, required: true } },
  template: '<a :href="`${to.path}?user_id=${to.query.user_id}`"><slot /></a>'
})

describe('admin subscription users', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9,
        user_id: 42,
        group_id: 3,
        status: 'active',
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: null,
        daily_usage_usd: 0,
        weekly_usage_usd: 0,
        monthly_usage_usd: 0,
        daily_window_start: null,
        weekly_window_start: null,
        monthly_window_start: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        user: { email: 'reader@example.com', username: 'Reader' }
      }],
      total: 1,
      pages: 1
    })
    assignSubscription.mockResolvedValue({})
    getAllGroups.mockResolvedValue([])
    listUsers.mockResolvedValue({
      items: [{ id: 42, email: 'reader@example.com' }],
      total: 1,
      pages: 1
    })
    searchUsageUsers.mockResolvedValue([
      { id: 14, email: 'deleted@example.com', deleted: true }
    ])
  })

  const mountView = () => mount(SubscriptionsView, {
    global: {
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="filters" /><slot name="table" /></div>' },
        DataTable: DataTableStub,
        RouterLink: RouterLinkStub,
        Pagination: true,
        BaseDialog: {
          props: ['show'],
          template: '<div v-if="show"><slot /><slot name="footer" /></div>'
        },
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        GroupBadge: true,
        GroupOptionItem: true,
        Icon: true,
        Teleport: true
      }
    }
  })

  it.each(['filter', 'assign'])('keeps the latest %s result when responses arrive in reverse order', async scope => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      const assign = scope === 'assign'
      if (assign) await wrapper.get('button[aria-label="admin.subscriptions.assignSubscription"]').trigger('click')
      const picker = wrapper.get(`[data-${scope}-user-search]`)
      const input = picker.get('input')
      const api = assign ? listUsers : searchUsageUsers
      const result = (id: number) => {
        const items = [{ id, email: `user${id}@example.com` }]
        return assign ? { items } : items
      }
      let resolveFirst!: (data: unknown) => void
      api.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve }))
      api.mockResolvedValueOnce(result(82))
      await input.setValue('user81')
      await vi.advanceTimersByTimeAsync(300)
      const signal = assign ? api.mock.calls[0][3].signal : api.mock.calls[0][1]
      await input.setValue('user82')
      expect(signal.aborted).toBe(true)
      await vi.advanceTimersByTimeAsync(300)
      resolveFirst(result(81))
      await flushPromises()
      expect(picker.get('[role="option"]').text()).toContain('user82@example.com')
      expect(picker.text()).not.toContain('user81@example.com')
      await input.trigger('keydown', { key: 'Escape' })
      expect(input.attributes('aria-expanded')).toBe('false')
      expect(picker.find('[role="option"]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('searches current users when assigning a subscription', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      await wrapper.get('button[aria-label="admin.subscriptions.assignSubscription"]').trigger('click')
      const search = wrapper.get('[data-assign-user-search] input')
      await search.trigger('focus')
      await search.setValue('  example.com  ')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()

      expect(listUsers).toHaveBeenCalledWith(1, 30, {
        search: 'example.com', sort_by: 'email', sort_order: 'asc'
      }, { signal: expect.any(AbortSignal) })
      expect(searchUsageUsers).not.toHaveBeenCalled()
      const picker = wrapper.get('[data-assign-user-search]')
      expect(picker.text()).toContain('reader@example.com')
      expect(picker.text()).not.toContain('deleted@example.com')
      await picker.get('button[role="option"]').trigger('click')
      expect((search.element as HTMLInputElement).value).toBe('reader@example.com')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it.each(['another', ''])('clears the assignment user immediately when input changes to %j', async (keyword) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      await wrapper.get('button[aria-label="admin.subscriptions.assignSubscription"]').trigger('click')
      const form = wrapper.get('#assign-subscription-form')
      form.getComponent({ name: 'Select' }).vm.$emit('update:modelValue', 3)
      const search = wrapper.get('[data-assign-user-search] input')
      await search.trigger('focus')
      await search.setValue('reader')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await wrapper.get('[data-assign-user-search] button[role="option"]').trigger('click')

      await search.setValue(keyword)
      await form.trigger('submit')
      await flushPromises()

      expect(assignSubscription).not.toHaveBeenCalled()
      expect(showError).toHaveBeenCalledWith('admin.subscriptions.pleaseSelectUser')
      expect(listUsers).toHaveBeenCalledTimes(1)

      listUsers.mockResolvedValue({ items: [{ id: 84, email: 'another@example.com' }] })
      await search.trigger('focus')
      await search.setValue('another')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      await wrapper.get('[data-assign-user-search] button[role="option"]').trigger('click')
      await form.trigger('submit')
      await flushPromises()

      expect(assignSubscription).toHaveBeenCalledTimes(1)
      expect(assignSubscription).toHaveBeenCalledWith({
        user_id: 84, group_id: 3, validity_days: 30
      })
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('keeps deleted users available when filtering subscription history', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountView()
    try {
      await flushPromises()
      const search = wrapper.get('[data-filter-user-search] input')
      await search.trigger('focus')
      await search.setValue('deleted')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()

      expect(searchUsageUsers).toHaveBeenCalledWith('deleted', expect.any(AbortSignal))
      expect(listUsers).not.toHaveBeenCalled()
      const picker = wrapper.get('[data-filter-user-search]')
      expect(picker.text()).toContain('deleted@example.com')
      await picker.get('button[role="option"]').trigger('click')
      expect(listSubscriptions).toHaveBeenLastCalledWith(
        1, expect.any(Number), expect.objectContaining({ user_id: 14 }), expect.any(Object)
      )
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('tells a failed load from a filter without matches', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    listSubscriptions.mockRejectedValueOnce(new Error('offline'))
    const wrapper = mountView()
    await flushPromises()
    const empty = () => wrapper.getComponent({ name: 'EmptyState' })
    // A list that could not be read is the table's own state (`error`), with its retry.
    expect(wrapper.get('[data-test="failed"]').text()).toBe('admin.subscriptions.failedToLoad')
    listSubscriptions.mockResolvedValue({ items: [], total: 0, pages: 0 })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    // The list opens on active subscriptions, so an empty answer speaks about that filter only.
    expect(empty().attributes('title')).toBe('admin.subscriptions.noMatches')
    errorSpy.mockRestore()
  })

  it('renders the user email as a link to that user filtered usage records', async () => {
    const wrapper = mountView()

    await flushPromises()

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.text()).toBe('reader@example.com')
    expect(link.props('to')).toEqual({ path: '/admin/usage', query: { user_id: 42 } })
  })

  it('uses the user ID label for the usage link when username mode has no username', async () => {
    localStorage.setItem('subscription-user-column-mode', 'username')
    listSubscriptions.mockResolvedValue({
      items: [{
        id: 9,
        user_id: 42,
        group_id: 3,
        status: 'active',
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: null,
        daily_usage_usd: 0,
        weekly_usage_usd: 0,
        monthly_usage_usd: 0,
        daily_window_start: null,
        weekly_window_start: null,
        monthly_window_start: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        user: { email: 'reader@example.com' }
      }],
      total: 1,
      pages: 1
    })

    const wrapper = mountView()
    await flushPromises()

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.text()).toBe('User #42')
    expect(link.props('to')).toEqual({ path: '/admin/usage', query: { user_id: 42 } })
  })
})
