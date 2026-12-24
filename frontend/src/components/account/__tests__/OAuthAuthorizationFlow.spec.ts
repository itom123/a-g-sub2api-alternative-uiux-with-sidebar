import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OAuthAuthorizationFlow from '../OAuthAuthorizationFlow.vue'

const { copyToClipboard, getCapabilities } = vi.hoisted(() => ({ copyToClipboard: vi.fn(), getCapabilities: vi.fn() }))

vi.mock('@/composables/useClipboard', async () => {
  const { ref } = await import('vue')
  return { useClipboard: () => ({ copied: ref(false), copyToClipboard }) }
})
vi.mock('@/api/admin', () => ({ adminAPI: { grok: { getCapabilities } } }))
vi.mock('vue-i18n', async () => ({
  ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
  // A placeholder of two lines: what to paste, and that several may be pasted.
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key} ${JSON.stringify(params)}` : /(refreshToken|ssoCookie)Placeholder$/.test(key) ? `${key}\nseveral` : key })
}))

const everyWay = {
  showCookieOption: true, showRefreshTokenOption: true, showMobileRefreshTokenOption: true, showCodexSessionImportOption: true,
  showAgentIdentityOption: true, showCodexPatOption: true, showSsoOption: true
}
const mountFlow = (props: Record<string, unknown> = {}) => mount(OAuthAuthorizationFlow, {
  props: { addMethod: 'oauth', platform: 'openai', showCookieOption: false, ...props } as any,
  global: { stubs: { Icon: true }, mocks: { $t: (key: string) => key } }
})
type Flow = ReturnType<typeof mountFlow>
const ways = (flow: Flow) => flow.findAll<HTMLInputElement>('input[type="radio"]').map(radio => radio.element.value)
const choose = (flow: Flow, way: string) => flow.get(`input[type="radio"][value="${way}"]`).setValue(true)

describe('OAuthAuthorizationFlow', () => {
  beforeEach(() => {
    copyToClipboard.mockReset()
    getCapabilities.mockReset().mockResolvedValue({ password_auth_enabled: true })
  })

  it.each([
    ['cookie', 'cookie-auth', '  secret-a\nsecret-b '],
    ['refresh_token', 'validate-refresh-token', 'secret-a\nsecret-b'],
    ['mobile_refresh_token', 'validate-mobile-refresh-token', 'secret-a\nsecret-b'],
    ['sso_cookie', 'import-sso', 'secret-a\nsecret-b'],
    ['codex_session', 'import-codex-session', 'secret-a\nsecret-b'],
    ['agent_identity', 'import-codex-session', 'secret-a\nsecret-b'],
    ['codex_pat', 'import-codex-pat', 'secret-a\nsecret-b']
  ])('%s asks for one secret and hands it over once with %s', async (way, event, sent) => {
    const flow = mountFlow(everyWay)
    await choose(flow, way)
    expect(flow.emitted('update:inputMethod')).toEqual([[way]])

    const submit = flow.get('.btn-primary')
    expect(submit.attributes('disabled')).toBeDefined()
    await flow.get('textarea').setValue('  secret-a\nsecret-b ')
    expect(submit.attributes('disabled')).toBeUndefined()
    await submit.trigger('click')

    expect(flow.emitted(event)).toEqual([[sent]])
    await flow.setProps({ loading: true })
    expect(flow.get('.btn-primary').attributes('disabled')).toBeDefined()
  })

  it.each(['refresh_token', 'sso_cookie'])('asks an account that signs in again for one %s, not for several', async (way) => {
    const several = mountFlow(everyWay)
    await choose(several, way)
    const one = mountFlow({ ...everyWay, single: true })
    await choose(one, way)
    expect(several.get('textarea').attributes('placeholder')!.split('\n')).toHaveLength(2)
    expect(one.get('textarea').attributes('placeholder')).toBe(several.get('textarea').attributes('placeholder')!.split('\n')[0])
    expect(several.find('.input-hint').exists()).toBe(true)
    expect(one.find('.input-hint').exists()).toBe(false)
  })

  it('offers the Grok password only while the server allows it, and sends it untouched', async () => {
    const flow = mountFlow({ platform: 'grok', showEmailPasswordOption: true })
    expect(ways(flow)).toEqual([])
    await flushPromises()
    expect(ways(flow)).toEqual(['manual', 'email_password'])

    await choose(flow, 'email_password')
    await flow.get('textarea').setValue(' a@example.test----pw-1 ')
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('authorize-password')).toEqual([[' a@example.test----pw-1 ']])

    getCapabilities.mockResolvedValue({ password_auth_enabled: false })
    await flow.setProps({ showEmailPasswordOption: false })
    await flushPromises()
    expect((flow.vm as any).inputMethod).toBe('manual')
  })

  it('keeps one order of ways and draws no choice where there is only one', () => {
    expect(ways(mountFlow(everyWay))).toEqual([
      'manual', 'cookie', 'refresh_token', 'sso_cookie', 'mobile_refresh_token', 'codex_session', 'agent_identity', 'codex_pat'
    ])
    expect(ways(mountFlow())).toEqual([])
  })

  it('makes, copies and renews the link; a new link empties the old code', async () => {
    const flow = mountFlow()
    await flow.get('.btn-primary').trigger('click')
    expect(flow.emitted('generate-url')).toHaveLength(1)

    await flow.setProps({ authUrl: 'https://auth.example.test/authorize?state=s1' })
    const link = flow.get<HTMLInputElement>('input[readonly]')
    expect(link.element.value).toBe('https://auth.example.test/authorize?state=s1')
    expect(link.attributes('aria-label')).toBe('admin.accounts.authorizationUrl')

    const [copy, renew] = flow.findAll('button')
    await copy.trigger('click')
    expect(copyToClipboard).toHaveBeenCalledWith('https://auth.example.test/authorize?state=s1', 'common.copied')
    await flow.get('textarea').setValue('old-code')
    await renew.trigger('click')
    expect(flow.emitted('generate-url')).toHaveLength(2)
    expect((flow.vm as any).authCode).toBe('')
  })

  it.each(['openai', 'gemini', 'antigravity', 'grok'])('reads code and state out of a pasted %s callback address', async (platform) => {
    const flow = mountFlow({ platform })
    await flow.get('textarea').setValue('http://localhost:1455/auth/callback?code=the-code&state=the-state')
    expect((flow.vm as any).authCode).toBe('the-code')
    expect((flow.vm as any).oauthState).toBe('the-state')
  })

  it('leaves a Claude code as it was pasted', async () => {
    const flow = mountFlow({ platform: 'anthropic' })
    await flow.get('textarea').setValue('http://localhost/callback?code=x&state=y')
    expect((flow.vm as any).authCode).toBe('http://localhost/callback?code=x&state=y')
  })

  it('asks for a project only where Gemini needs one, and forgets everything on reset', async () => {
    expect(mountFlow({ platform: 'gemini', showProjectId: false }).find('input[type="text"]').exists()).toBe(false)
    const flow = mountFlow({ platform: 'gemini', showRefreshTokenOption: true })
    await flow.get('input[type="text"]').setValue('my-project')
    await flow.get('textarea').setValue('code-only')
    expect((flow.vm as any).projectId).toBe('my-project')
    ;(flow.vm as any).reset()
    expect((flow.vm as any).projectId).toBe('')
    expect((flow.vm as any).authCode).toBe('')
  })

  it('says why a sign-in failed, where it failed', async () => {
    const flow = mountFlow({ showRefreshTokenOption: true, error: '#1: refused\n#2: refused' })
    expect(flow.text()).toContain('#1: refused')
    await choose(flow, 'refresh_token')
    expect(flow.text()).toContain('#2: refused')
  })
})
