import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserApiKeysModal from '../UserApiKeysModal.vue'
import type { AdminUser } from '@/types'

const { getKeys, getGroups, updateGroup } = vi.hoisted(() => ({
  getKeys: vi.fn(), getGroups: vi.fn(), updateGroup: vi.fn()
}))
vi.mock('@/api/admin', () => ({ adminAPI: {
  users: { getUserApiKeys: getKeys }, groups: { getAll: getGroups },
  apiKeys: { updateApiKeyGroup: updateGroup },
} }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('@/utils/format', () => ({ formatDateOnly: (value: string) => value, formatDateTime: (value: string) => value, formatDateTimeToMinute: (value: string) => value }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => {
  getKeys.mockReset()
  getGroups.mockReset().mockResolvedValue([])
  updateGroup.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
function deferred() {
  let resolve!: (value: unknown) => void
  let reject!: (error: Error) => void
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
const user = (id: number) => ({ id, email: `user${id}@example.com`, username: `user${id}` }) as AdminUser
const keys = (id: number, name: string) => ({ items: [{ id, name, key: 'sk-example-key-value-for-tests', status: 'active', created_at: '2026-09-20', group_id: null }] })
async function open() {
  const wrapper = mount(UserApiKeysModal, {
    props: { show: false, user: user(1) },
    global: { stubs: {
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' },
      GroupBadge: true, GroupOptionItem: true,
      FloatingMenu: { props: ['open'], template: '<div v-if="open"><slot /></div>' },
    } },
  })
  await wrapper.setProps({ show: true })
  return wrapper
}
async function switchUser(wrapper: Awaited<ReturnType<typeof open>>) {
  await wrapper.setProps({ show: false })
  await wrapper.setProps({ show: true, user: user(2) })
}

describe('user API key loading', () => {
  it('does not display the previous user keys when the next load fails', async () => {
    getKeys.mockResolvedValueOnce(keys(1, 'first-user-key')).mockRejectedValueOnce(new Error('unavailable'))
    const wrapper = await open(); await flushPromises()
    expect(wrapper.text()).toContain('first-user-key')
    await switchUser(wrapper); await flushPromises()
    expect(wrapper.text()).toContain('user2@example.com')
    expect(wrapper.text()).not.toContain('first-user-key')
    // The list says so and reads again on demand.
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.users.failedToLoadApiKeys')
    getKeys.mockResolvedValueOnce(keys(2, 'second-user-key'))
    await wrapper.get('[data-testid="empty-retry"]').trigger('click'); await flushPromises()
    expect(getKeys).toHaveBeenLastCalledWith(2)
    expect(wrapper.text()).toContain('second-user-key')
  })

  it('does not replace current keys with a late previous response', async () => {
    const old = deferred()
    getKeys.mockReturnValueOnce(old.promise).mockResolvedValueOnce(keys(2, 'current-user-key'))
    const wrapper = await open()
    await switchUser(wrapper); await flushPromises()
    old.resolve(keys(1, 'old-user-key')); await flushPromises()
    expect(wrapper.text()).toContain('current-user-key')
    expect(wrapper.text()).not.toContain('old-user-key')
  })

  it('keeps the current request loading when an obsolete request fails', async () => {
    const old = deferred(); const current = deferred()
    getKeys.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const wrapper = await open()
    await switchUser(wrapper)
    old.reject(new Error('obsolete')); await flushPromises()
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    current.resolve(keys(2, 'current-user-key')); await flushPromises()
    expect(wrapper.text()).toContain('current-user-key')
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
  })

  it('loads keys when the selected user changes while the dialog is open', async () => {
    getKeys.mockResolvedValueOnce(keys(1, 'first-user-key')).mockResolvedValueOnce(keys(2, 'second-user-key'))
    const wrapper = await open(); await flushPromises()
    await wrapper.setProps({ user: user(2) }); await flushPromises()
    expect(getKeys).toHaveBeenLastCalledWith(2)
    expect(wrapper.text()).toContain('second-user-key')
    expect(wrapper.text()).not.toContain('first-user-key')
  })
})

describe('user API key group controls', () => {
  it('masks the key and reads groups only on demand, once per user', async () => {
    getKeys.mockResolvedValue(keys(1, 'team key'))
    getGroups.mockResolvedValue([{ id: 7, name: 'Standard', platform: 'anthropic' }, { id: 8, name: 'Claw', platform: 'openai' }])
    const wrapper = await open()
    await flushPromises()
    expect(wrapper.get('code').text()).toBe('sk-exa...ests')
    expect(wrapper.text()).not.toContain('example-key')
    expect(getGroups).not.toHaveBeenCalled()
    const toggle = wrapper.get('button[aria-haspopup="menu"]')
    await toggle.trigger('click')
    await flushPromises()
    expect(getGroups).toHaveBeenCalledTimes(1)
    const items = wrapper.findAll('[role=menuitemradio]')
    expect(items).toHaveLength(2)
    expect(items[0].attributes('aria-checked')).toBe('true')
    await items[0].trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(updateGroup).not.toHaveBeenCalled()
    await toggle.trigger('click')
    expect(getGroups).toHaveBeenCalledTimes(1)
    await switchUser(wrapper)
    await flushPromises()
    expect(wrapper.find('[role=menuitemradio]').exists()).toBe(false)
    await wrapper.get('button[aria-haspopup="menu"]').trigger('click')
    expect(getGroups).toHaveBeenCalledTimes(2)
  })

  it('discards a late group update after a user change, even for a reused row ID', async () => {
    const pending = deferred()
    getKeys.mockResolvedValueOnce(keys(1, 'old key')).mockResolvedValueOnce(keys(1, 'new key'))
    getGroups.mockResolvedValue([{ id: 7, name: 'Standard', platform: 'anthropic' }])
    updateGroup.mockReturnValue(pending.promise)
    const wrapper = await open()
    await flushPromises()
    await wrapper.get('button[aria-haspopup="menu"]').trigger('click')
    await flushPromises()
    await wrapper.get('[role=menuitemradio][aria-checked=false]').trigger('click')
    expect(updateGroup).toHaveBeenCalledWith(1, 7)
    await switchUser(wrapper)
    pending.resolve({ api_key: keys(1, 'late response').items[0] })
    await flushPromises()
    expect(wrapper.text()).toContain('new key')
    expect(wrapper.text()).not.toContain('late response')
    expect(wrapper.get('button[aria-haspopup="menu"]').attributes('disabled')).toBeUndefined()
  })
})
