import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { desktopCallback, desktopRequest } from '@/api/desktop'
import DesktopAuthorizeView from '../DesktopAuthorizeView.vue'

const { post, getAvailable, query, account } = vi.hoisted(() => ({
  post: vi.fn(), getAvailable: vi.fn(), query: {} as Record<string, unknown>,
  account: { user: null as null | { id: number; email?: string; username?: string } }
}))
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
const render = () => mount(DesktopAuthorizeView, { global: { stubs: { AgGlitchMark: true, Select: true } } })
beforeEach(() => {
  vi.resetAllMocks()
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
    post.mockRejectedValue({ status: 409, reason: 'DESKTOP_ACCOUNT_CHANGED' })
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
