import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { desktopCallback, desktopRequest } from '@/api/desktop'
import DesktopAuthorizeView from '../DesktopAuthorizeView.vue'
import en from '@/i18n/locales/en/desktop'
import zh from '@/i18n/locales/zh/desktop'

it('explains shared assignments and device-specific removal in each consent flow', () => {
  for (const text of [en.terms, en.walletTerms]) {
    expect(text).toMatch(/shared/i)
    expect(text).toMatch(/sign out/i)
    expect(text).toContain('30 days')
  }
  for (const text of [zh.terms, zh.walletTerms]) {
    expect(text).toContain('共用')
    expect(text).toContain('退出登录')
    expect(text).toContain('30 天')
  }
})

const { post, getAvailable, query, account } = vi.hoisted(() => ({
  post: vi.fn(), getAvailable: vi.fn(), query: {} as Record<string, unknown>,
  account: { user: null as null | { id: number; email?: string; username?: string } }
}))
vi.mock('@/components/layout', () => ({ AuthLayout: { props: ['title'], template: '<main><h1>{{ title }}</h1><slot /></main>' } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query }) }))
vi.mock('@/api/client', () => ({ apiClient: { post } }))
vi.mock('@/api/groups', () => ({ getAvailable }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => account }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const valid = {
  client_id: 'ag-desktop', response_type: 'code', state: 'z'.repeat(43),
  redirect_uri: 'http://127.0.0.1:32101/ag/callback',
  code_challenge: 'x'.repeat(43), code_challenge_method: 'S256'
}
const render = () => mount(DesktopAuthorizeView, { global: { stubs: { Select: true } } })
beforeEach(() => {
  vi.resetAllMocks()
  post.mockResolvedValue({ data: { status: 'available' } })
  delete query.wallets
  delete query.images
  Object.assign(query, valid)
  account.user = { id: 45, email: 'person@example.test' }
})

describe('desktop consent', () => {
  it.each(['http://localhost:4321/ag/callback', 'http://127.0.0.1:65536/ag/callback',
    'http://127.0.0.1:4321/ag/callback?test', 'https://example.com', 'http://127.0.0.1:80/ag/callback',
    'http://127.0.0.1:4321/ag/callback#next', 'http://127.0.0.1:4321@other.test/ag/callback'])('rejects %s', uri => {
    expect(desktopRequest({ ...valid, redirect_uri: uri })).toBeNull()
  })
  it('rejects ambiguous query parameters and weak PKCE before loading account data', async () => {
    expect(desktopRequest({ ...valid, code_challenge_method: 'plain' })).toBeNull()
    query.state = [valid.state, valid.state]
    const wrapper = render()
    await flushPromises()
    expect(wrapper.text()).toContain('desktop.invalid')
    expect(getAvailable).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('ignores inactive or unsupported groups and never silently approves one', async () => {
    getAvailable.mockResolvedValue([{ id: 7, platform: 'openai', status: 'inactive' }, { id: 8, platform: 'unknown', status: 'active' }])
    const wrapper = render()
    await flushPromises()
    expect(wrapper.text()).toContain('desktop.empty')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it.each([null, { id: 0, email: 'person@example.test' }, { id: 45, email: ' ' }])('requires an identified account before loading groups (%j)', async user => {
    account.user = user
    const wrapper = render()
    await flushPromises()
    expect(wrapper.text()).toContain('desktop.accountChanged')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
    expect(getAvailable).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('binds approval to the displayed account and stops if the JWT belongs to another account', async () => {
    account.user = { id: 45, username: 'displayed-account' }
    getAvailable.mockResolvedValue([{ id: 19, platform: 'openai', status: 'active', name: 'Test' }])
    post.mockResolvedValueOnce({ data: { status: 'available' } })
      .mockRejectedValueOnce({ status: 409, reason: 'DESKTOP_ACCOUNT_CHANGED' })
    const wrapper = render()
    await flushPromises()
    expect(wrapper.text()).toContain('displayed-account')
    await wrapper.get('[data-testid=allow-device]').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenCalledWith('/desktop/authorize', expect.objectContaining({ expected_user_id: 45, group_id: 19 }))
    expect(wrapper.text()).toContain('desktop.accountChanged')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
  it('keeps an empty group unapproved and checks another selection without a new sign-in', async () => {
    getAvailable.mockResolvedValue([
      { id: 19, platform: 'anthropic', status: 'active', name: 'First' },
      { id: 20, platform: 'openai', status: 'active', name: 'Second' }
    ])
    post.mockResolvedValueOnce({ data: { status: 'empty' } })
    const wrapper = render()
    await flushPromises()
    expect(post).toHaveBeenCalledWith('/desktop/catalog',
      { expected_user_id: 45, group_id: 19 }, { signal: expect.any(AbortSignal) })
    expect(wrapper.text()).toContain('desktop.noModels')
    const allow = wrapper.get('[data-testid=allow-device]')
    expect(allow.attributes('disabled')).toBeDefined()
    await allow.trigger('click')
    expect(post).toHaveBeenCalledTimes(1)
    wrapper.getComponent({ name: 'Select' }).vm.$emit('update:modelValue', 20)
    await flushPromises()
    expect(wrapper.text()).toContain('desktop.available')
    expect(allow.attributes('disabled')).toBeUndefined()
    expect(post).toHaveBeenLastCalledWith('/desktop/catalog',
      { expected_user_id: 45, group_id: 20 }, { signal: expect.any(AbortSignal) })
    expect(post).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('ignores a stale result after switching to a group without models', async () => {
    getAvailable.mockResolvedValue([
      { id: 1, platform: 'openai', status: 'active', name: 'First' },
      { id: 2, platform: 'composite', status: 'active', name: 'Second' }
    ])
    let resolveFirst!: (result: unknown) => void
    post.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve }))
      .mockResolvedValueOnce({ data: { status: 'empty' } })
    const wrapper = render()
    await flushPromises()
    const first = post.mock.calls[0][2].signal
    expect(wrapper.text()).toContain('desktop.checking')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
    wrapper.getComponent({ name: 'Select' }).vm.$emit('update:modelValue', 2)
    await flushPromises()
    expect(first.aborted).toBe(true)
    resolveFirst({ data: { status: 'available' } })
    await flushPromises()
    expect(wrapper.text()).toContain('desktop.noModels')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('keeps an invalid or failed check closed, offers a retry and defers pinned discovery', async () => {
    getAvailable.mockResolvedValue([{ id: 19, platform: 'openai', status: 'active', name: 'Pinned' }])
    post.mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce({ data: { status: 'unknown' } })
      .mockResolvedValueOnce({ data: { status: 'after_grant' } })
    const wrapper = render()
    await flushPromises()
    for (let i = 0; i < 2; i++) {
      expect(wrapper.text()).toContain('desktop.checkFailed')
      expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
      await wrapper.get('#desktop-catalog button').trigger('click')
      await flushPromises()
    }
    expect(wrapper.text()).toContain('desktop.afterGrant')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeUndefined()
    expect(post.mock.calls.every(call => call[0] === '/desktop/catalog')).toBe(true)
    wrapper.unmount()
  })

  it('stops when the account changes during the group check', async () => {
    getAvailable.mockResolvedValue([{ id: 19, platform: 'openai', status: 'active', name: 'Test' }])
    post.mockRejectedValueOnce({ status: 409, reason: 'DESKTOP_ACCOUNT_CHANGED' })
    const wrapper = render()
    await flushPromises()
    expect(wrapper.text()).toContain('desktop.accountChanged')
    expect(wrapper.get('[data-testid=allow-device]').attributes('disabled')).toBeDefined()
    expect(post).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('shows the multi-wallet scope only on request and sends only the approved IDs', async () => {
    query.wallets = '1'
    getAvailable.mockResolvedValue([19, 20, 21].map(id => ({ id, platform: 'openai', status: 'active', name: 'Wallet ' + id })))
    post.mockResolvedValueOnce({ data: { status: 'available' } }).mockRejectedValueOnce({ status: 503 })
    const wrapper = render()
    await flushPromises()
    const choices = wrapper.findAll('[data-testid=desktop-wallets] input')
    expect(choices).toHaveLength(2)
    expect((choices[0].element as HTMLInputElement).checked).toBe(true)
    await choices[0].setValue(false)
    await wrapper.get('[data-testid=allow-device]').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenCalledWith('/desktop/authorize', expect.objectContaining({ expected_user_id: 45, group_id: 19, wallet_ids: [21] }))
    wrapper.unmount()
  })

  it('only offers eligible image groups and forgets permission when a group is removed', async () => {
    query.wallets = '1'
    query.images = '1'
    getAvailable.mockResolvedValue([
      { id: 19, name: 'Studio', status: 'active', platform: 'composite', allow_image_generation: true },
      { id: 20, name: 'Text', status: 'active', platform: 'anthropic', allow_image_generation: true },
      { id: 21, name: 'Art', status: 'active', platform: 'openai', allow_image_generation: true },
      { id: 22, name: 'Chat', status: 'active', platform: 'openai', allow_image_generation: false }
    ])
    post.mockResolvedValueOnce({ data: { status: 'available' } }).mockRejectedValueOnce({ status: 503 })
    const wrapper = render()
    await flushPromises()
    const choices = () => wrapper.findAll('[data-testid=desktop-images] input')
    expect(choices()).toHaveLength(2)
    expect(choices().every(el => !(el.element as HTMLInputElement).checked)).toBe(true)
    await choices()[0].setValue(true)
    await choices()[1].setValue(true)
    const art = wrapper.findAll('[data-testid=desktop-wallets] input')[1]
    await art.setValue(false)
    expect(choices()).toHaveLength(1)
    await art.setValue(true)
    expect((choices()[1].element as HTMLInputElement).checked).toBe(false)
    await wrapper.get('[data-testid=allow-device]').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenCalledWith('/desktop/authorize', expect.objectContaining({ image_group_ids: [19], wallet_ids: [20, 21, 22] }))
    wrapper.unmount()
  })

  it('keeps older clients chat-only and refuses a scope outside the approved groups', async () => {
    getAvailable.mockResolvedValue([{ id: 19, name: 'Art', platform: 'openai', status: 'active', allow_image_generation: true }])
    const wrapper = render()
    await flushPromises()
    expect(wrapper.find('[data-testid=desktop-images]').exists()).toBe(false)
    wrapper.unmount()
    expect(desktopRequest({ ...valid, images: ['1', '1'] })).toBeNull()
    const req = desktopRequest({ ...valid, images: '1' })!
    for (const imageGroupIds of [[19, 19], [0], [21]]) {
      await expect(desktopCallback(req, { userId: 45, groupId: 19, imageGroupIds })).rejects.toThrow()
    }
    await expect(desktopCallback(desktopRequest(valid)!, { userId: 45, groupId: 19, imageGroupIds: [19] })).rejects.toThrow()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('supports authorising just one wallet and rejects invalid scopes before consent', async () => {
    expect(desktopRequest({ ...valid, wallets: ['1', '1'] })).toBeNull()
    const req = desktopRequest({ ...valid, wallets: '1' })!
    for (const walletIds of [[19], [0], [-8], [20, 20], Array.from({ length: 64 }, (_, i) => i + 50)]) {
      await expect(desktopCallback(req, { userId: 45, groupId: 19, walletIds })).rejects.toThrow()
    }
    await expect(desktopCallback(desktopRequest(valid)!, { userId: 45, groupId: 19, walletIds: [20] })).rejects.toThrow()
    expect(post).not.toHaveBeenCalled()
    query.wallets = '1'
    getAvailable.mockResolvedValue([19, 20].map(id => ({ id, platform: 'anthropic', status: 'active', name: 'Wallet ' + id })))
    post.mockResolvedValueOnce({ data: { status: 'available' } }).mockRejectedValueOnce({ status: 503 })
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-testid=desktop-wallets] button').trigger('click')
    await wrapper.get('[data-testid=allow-device]').trigger('click')
    await flushPromises()
    expect(post.mock.calls[1][1]).not.toHaveProperty('wallet_ids')
    expect(post.mock.calls[1][1].group_id).toBe(19)
    wrapper.unmount()
  })

  it('returns only state and an opaque code to the same loopback port', async () => {
    post.mockResolvedValue({ data: { code: 'c'.repeat(43), redirect_uri: 'https://elsewhere.test' } })
    const q = desktopRequest(valid)!
    const url = new URL(await desktopCallback(q, { userId: 45, groupId: 19 }))
    expect(post).toHaveBeenCalledWith('/desktop/authorize', {
      expected_user_id: 45, group_id: 19, code_challenge: valid.code_challenge, code_challenge_method: 'S256', redirect_uri: valid.redirect_uri
    })
    expect(url.origin + url.pathname).toBe(valid.redirect_uri)
    expect([...url.searchParams.keys()]).toEqual(['state', 'code'])
    expect(url.searchParams.get('state')).toBe(valid.state)
    expect(await desktopCallback(q)).toContain('error=access_denied')
    expect(post).toHaveBeenCalledTimes(1)
  })
})
