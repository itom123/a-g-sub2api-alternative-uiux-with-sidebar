import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ResetPasswordView from '../ResetPasswordView.vue'

const { query, reset, showError } = vi.hoisted(() => ({ query: {} as Record<string, string>, reset: vi.fn(), showError: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query }) }))
vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError }) }))
vi.mock('@/api/auth', () => ({ resetPassword: (...args: unknown[]) => reset(...args) }))

const render = () =>
  mount(ResetPasswordView, {
    global: {
      stubs: {
        AuthLayout: { props: ['title'], template: '<main><h1>{{ title }}</h1><slot /></main>' },
        RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        Icon: true,
      },
    },
  })

async function submit(wrapper: ReturnType<typeof render>) {
  await wrapper.get('#password').setValue('new-secret')
  await wrapper.get('#confirmPassword').setValue('new-secret')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('ResetPasswordView', () => {
  beforeEach(() => {
    reset.mockReset()
    showError.mockReset()
    Object.assign(query, { email: 'reader@example.com', token: 'token-1' })
  })

  it('sends the two values of the link and names the account for the password manager', async () => {
    reset.mockResolvedValue({})
    const wrapper = render()
    expect(wrapper.get<HTMLInputElement>('input[autocomplete="username"]').element.value).toBe('reader@example.com')
    await submit(wrapper)
    expect(reset).toHaveBeenCalledWith({ email: 'reader@example.com', token: 'token-1', new_password: 'new-secret' })
    expect(wrapper.get('h1').text()).toBe('auth.passwordResetSuccess')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/login')
  })

  it.each([
    ['opens with half its values', { token: '' }],
    ['was used in the meantime', {}],
  ])('offers a new link when the old one %s', async (_name, change) => {
    Object.assign(query, change)
    // The API client rejects with the reason beside the numeric code.
    reset.mockRejectedValue({ status: 400, code: 400, reason: 'INVALID_RESET_TOKEN', message: 'invalid or expired password reset token' })
    const wrapper = render()
    if (query.token) await submit(wrapper)
    expect(wrapper.get('h1').text()).toBe('auth.invalidResetLink')
    expect(wrapper.get('[role="alert"]').text()).toBe('auth.invalidResetLinkHint')
    expect(wrapper.get('a.btn-primary').attributes('href')).toBe('/forgot-password')
    expect(showError).not.toHaveBeenCalled()
  })

  it('keeps the form and says any other reason in a toast', async () => {
    reset.mockRejectedValue({ status: 500, code: 500, message: 'mail server unavailable' })
    const wrapper = render()
    await submit(wrapper)
    expect(showError).toHaveBeenCalledWith('mail server unavailable')
    expect(wrapper.find('form').exists()).toBe(true)
  })
})
