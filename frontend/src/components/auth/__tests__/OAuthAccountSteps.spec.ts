import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import OAuthAccountSteps from '../OAuthAccountSteps.vue'
import { oauthStep } from '../oauthStep'
import { joinHan, sentences } from '../sentences'

vi.mock('vue-i18n', () => ({
  createI18n: () => ({ global: { t: (key: string) => key } }),
  useI18n: () => ({ t: (key: string, params?: Record<string, string>) => (params?.providerName ? `${key} ${params.providerName}` : key) }),
}))

const idle = { processing: false, invitation: false, profile: false, choose: false, create: false, bind: false, totp: false }

function render(props: Record<string, unknown>) {
  return mount(OAuthAccountSteps, {
    props: { provider: 'oidc', providerName: 'Campus', submitting: false, step: 'wait', ...props } as never,
    global: {
      stubs: {
        AuthLayout: { props: ['title'], template: '<main><h1>{{ title }}</h1><slot /></main>' },
        RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        LoadingSpinner: true,
        Icon: true,
      },
    },
  })
}

describe('external sign-in steps', () => {
  it('knows one step at a time and ends in a way back when nothing is asked and nothing runs', () => {
    expect(oauthStep({ ...idle, processing: true })).toBe('wait')
    expect(oauthStep({ ...idle, invitation: true, processing: true })).toBe('invitation')
    expect(oauthStep({ ...idle, bind: true })).toBe('bind')
    expect(oauthStep(idle)).toBe('failed')
  })

  it('says why the sign-in stopped and leads back to the login page', () => {
    const wrapper = render({ step: 'failed', error: 'The code has expired. Sign in again.' })
    expect(wrapper.get('h1').text()).toBe('auth.oauthFlow.failedTitle Campus')
    expect(wrapper.findAll('[role="alert"] > span').map((line) => line.text())).toEqual(['The code has expired.', 'Sign in again.'])
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/login')
  })

  it.each(['wait', 'invitation', 'profile', 'choose', 'bind', 'totp', 'failed'])('keeps a floor with a way back in the step %s', (step) => {
    const wrapper = render({ step, displayName: 'Lin' })
    expect(wrapper.findAll('.ag-floor')).toHaveLength(1)
    expect(wrapper.get('.ag-floor a').attributes('href')).toBe('/login')
  })

  it('offers both ways on as doors of one row', async () => {
    const wrapper = render({ step: 'choose', pendingEmail: 'a@example.invalid' })
    await wrapper.get('[data-testid="oidc-choice-bind-existing"]').trigger('click')
    await wrapper.get('[data-testid="oidc-choice-create-account"]').trigger('click')
    expect(wrapper.emitted('bindMode')).toHaveLength(1)
    expect(wrapper.emitted('createMode')).toHaveLength(1)
  })

  it('puts the existing account beside the invitation code only where the provider allows it', async () => {
    expect(render({ step: 'invitation' }).find('[data-testid="existing-account-submit"]').exists()).toBe(false)
    const wrapper = render({ step: 'invitation', existing: 'sign-in' })
    await wrapper.get('[data-testid="existing-account-submit"]').trigger('click')
    expect(wrapper.emitted('useExisting')).toHaveLength(1)
    expect(wrapper.find('[data-testid="existing-account-email"]').exists()).toBe(true)
    // What signing in will do is read before it is done, not on a hover.
    expect(wrapper.findAll('.ag-auth-line .ag-sentence').map((line) => line.text())).toEqual(['auth.oidc.invitationRequired Campus', 'auth.oauthFlow.signInThenBindDescription Campus'])
    expect(render({ step: 'invitation', existing: 'signed-in' }).find('[data-testid="existing-account-email"]').exists()).toBe(false)
  })
})

describe('lines on the axis', () => {
  it('breaks between sentences, never inside one', () => {
    expect(sentences('链接已过期。请重新请求。')).toEqual(['链接已过期。', '请重新请求。'])
    expect(sentences('Updated on 2026-12-20. Please read v1.2 first.')).toEqual(['Updated on 2026-12-20.', 'Please read v1.2 first.'])
  })

  it('closes the gap around a Chinese name and keeps it around a Latin one', () => {
    expect(joinHan('正在完成 微信 登录')).toBe('正在完成微信登录')
    expect(joinHan('正在完成 GitHub 登录')).toBe('正在完成 GitHub 登录')
  })
})
