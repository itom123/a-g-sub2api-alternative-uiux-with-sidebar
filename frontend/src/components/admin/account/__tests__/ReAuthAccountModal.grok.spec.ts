import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { defineComponent, h, reactive, toRefs } from 'vue'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import ReAuthAccountModal from '../ReAuthAccountModal.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

const source = readFileSync(
  resolve(process.cwd(), 'src/components/admin/account/ReAuthAccountModal.vue'),
  'utf8'
)

describe('the footer of a sign-in', () => {
  it('finishes a pasted secret where it finishes everything else, with one button', async () => {
    const run = vi.fn()
    const flow = reactive({ inputMethod: 'sso_cookie', authCode: '', oauthState: '', projectId: '', sessionKey: '', action: { label: 'x', disabled: true, run } as { label: string; disabled: boolean; run: () => void } | null })
    const props: Record<string, unknown> = {}
    const Flow = defineComponent({
      props: ['floor', 'single'],
      setup(own, { expose }) {
        Object.assign(props, own)
        expose({ ...toRefs(flow), reset: () => {} })
        return () => h('div')
      }
    })
    const wrapper = mount(ReAuthAccountModal, {
      props: { show: true, account: { id: 9, name: 'Grok heavy', platform: 'grok', type: 'oauth', credentials: {}, extra: {} } as any },
      global: {
        plugins: [createPinia()],
        stubs: { OAuthAuthorizationFlow: Flow, BaseDialog: { template: '<div><slot /><footer><slot name="footer" /></footer></div>' }, Icon: true }
      }
    })
    await wrapper.vm.$nextTick()
    expect(props).toEqual({ floor: false, single: '' })
    const buttons = () => wrapper.findAll('footer button')
    expect(buttons().map(button => button.text())).toEqual(['common.cancel', 'admin.accounts.oauth.completeAuth'])
    expect(buttons()[1].attributes('disabled')).toBeDefined()
    flow.action = { label: 'x', disabled: false, run }
    await wrapper.vm.$nextTick()
    await buttons()[1].trigger('click')
    expect(run).toHaveBeenCalledTimes(1)
    // The manual way takes the same place.
    Object.assign(flow, { inputMethod: 'manual', action: null })
    await wrapper.vm.$nextTick()
    expect(buttons()).toHaveLength(2)
  })
})

describe('ReAuthAccountModal Grok re-auth paths', () => {
  it('exposes SSO cookie and refresh-token options; password auth stays hidden', () => {
    expect(source).toContain(':show-sso-option="isGrok"')
    expect(source).toContain(':show-email-password-option="false"')
    expect(source).toContain(':show-refresh-token-option="isOpenAI || isAntigravity || isGrok"')
    expect(source).not.toContain('@authorize-password=')
  })

  it('wires SSO and RT reauth without batch account create', () => {
    expect(source).toContain('@import-sso="handleGrokImportSSO"')
    expect(source).toContain('@validate-refresh-token="handleValidateRefreshToken"')
    expect(source).toContain('await handleGrokValidateRefreshToken(refreshTokenInput)')
    expect(source).toContain('grokOAuth.validateSSOToken')
    expect(source).toContain('grokOAuth.buildCredentials')
    // Re-auth updates the existing account; must not call createFromSSO batch create
    expect(source).not.toContain('createFromSSO')
    expect(source).toContain('applyOAuthCredentials')
  })

  it('hides footer code-exchange button for SSO/RT input methods', () => {
    expect(source).toContain("method === 'sso_cookie'")
    expect(source).toContain("method === 'refresh_token'")
  })

  it('defaults reauth to refresh_token or sso_cookie (not password)', () => {
    expect(source).toContain('grokInitialInputMethod')
    expect(source).toContain(':initial-input-method="grokInitialInputMethod"')
    expect(source).toContain("return 'sso_cookie'")
    expect(source).toContain("return 'refresh_token'")
    expect(source).not.toContain("return 'email_password'")
    expect(source).not.toContain('grokPrefillEmailPassword')
  })
})
