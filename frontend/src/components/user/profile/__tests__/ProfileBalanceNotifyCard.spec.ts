import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ProfileBalanceNotifyCard from '../ProfileBalanceNotifyCard.vue'
import { currencyRate } from '@/utils/currency'

const { sendNotifyEmailCode, verifyNotifyEmail, getProfile, updateProfile, toggleNotifyEmail } = vi.hoisted(() => ({
  sendNotifyEmailCode: vi.fn(),
  verifyNotifyEmail: vi.fn(),
  updateProfile: vi.fn(),
  toggleNotifyEmail: vi.fn(),
  getProfile: vi.fn()
}))

vi.mock('@/api', () => ({
  userAPI: { sendNotifyEmailCode, verifyNotifyEmail, getProfile, updateProfile, toggleNotifyEmail }
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: null }) }))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() })
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

enableAutoUnmount(afterEach)

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

const pendingRows = (wrapper: VueWrapper) => wrapper.findAll('[data-testid="balance-pending-email"]')
const pendingEmails = (wrapper: VueWrapper) => pendingRows(wrapper).map(row => row.get('strong').text())

const button = (wrapper: VueWrapper, text: string) =>
  wrapper.findAll('button').find(item => item.text() === text)!

describe('ProfileBalanceNotifyCard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    sendNotifyEmailCode.mockResolvedValue({})
    getProfile.mockResolvedValue({ balance_notify_extra_emails: [] })
  })

  afterEach(() => {
    currencyRate.value = null
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('keeps the converted default visible when a custom threshold fills the field', async () => {
    currencyRate.value = { cnyPerUsd: 7, rateDate: '', source: 'test', updatedAt: '', nextRefreshAt: '' }
    const wrapper = mount(ProfileBalanceNotifyCard, {
      props: { enabled: true, threshold: 5, extraEmails: [], systemDefaultThreshold: 50, userEmail: '' }
    })
    const input = wrapper.get('input[type="number"]')
    const hint = wrapper.get(`#${input.attributes('aria-describedby')}`)
    expect((input.element as HTMLInputElement).value).toBe('35')
    expect(hint.text()).toContain('¥350.00')
    await wrapper.setProps({ systemDefaultThreshold: 0 })
    expect(hint.text()).not.toContain('¥')
  })

  it('names each address, blocks a second change during save and rolls back a failed switch', async () => {
    const entry = { email: 'delivery-team@example.com', verified: true, disabled: false }
    const wrapper = mount(ProfileBalanceNotifyCard, {
      props: { enabled: true, threshold: null, extraEmails: [entry], systemDefaultThreshold: 5, userEmail: '' }
    })
    const [preference, address] = wrapper.findAll('[role="switch"]')
    expect(address.attributes('aria-label')).toContain(entry.email)
    const pending = deferred()
    toggleNotifyEmail.mockReturnValueOnce(pending.promise.then(() => ({
      balance_notify_extra_emails: [{ ...entry, disabled: true }]
    })))
    await address.trigger('click')
    expect(preference.attributes('disabled')).toBeDefined()
    await preference.trigger('click')
    expect(updateProfile).not.toHaveBeenCalled()
    pending.resolve()
    await flushPromises()
    expect(toggleNotifyEmail).toHaveBeenCalledWith(entry.email, true)
    expect(address.attributes('aria-checked')).toBe('false')
    updateProfile.mockRejectedValueOnce(new Error('Try again'))
    await preference.trigger('click')
    await flushPromises()
    expect(updateProfile).toHaveBeenCalledWith({ balance_notify_enabled: false })
    expect(preference.attributes('aria-checked')).toBe('true')
    expect(preference.attributes('disabled')).toBeUndefined()
  })

  it.each(['remove', 'unmount'])('does not start a pending email timer after %s', async (action) => {
    const request = deferred()
    sendNotifyEmailCode.mockReturnValueOnce(request.promise)
    const wrapper = mount(ProfileBalanceNotifyCard, {
      props: { enabled: true, threshold: null, extraEmails: [], systemDefaultThreshold: 5, userEmail: '' }
    })
    await wrapper.get('input[type="email"]').setValue('new@example.com')
    await button(wrapper, 'common.add').trigger('click')
    await button(wrapper, 'profile.balanceNotify.sendCode').trigger('click')
    if (action === 'remove') await button(wrapper, 'profile.balanceNotify.removeEmail').trigger('click')
    else wrapper.unmount()

    request.resolve()
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start a saved email timer after unmount', async () => {
    const request = deferred()
    sendNotifyEmailCode.mockReturnValueOnce(request.promise)
    const wrapper = mount(ProfileBalanceNotifyCard, {
      props: {
        enabled: true, threshold: null, systemDefaultThreshold: 5, userEmail: '',
        extraEmails: [{ email: 'saved@example.com', disabled: false, verified: false }]
      }
    })
    await button(wrapper, 'profile.balanceNotify.verify').trigger('click')
    wrapper.unmount()
    request.resolve()
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([0, 1])('removes only verified emails when request %i finishes first', async (first) => {
    const emails = ['first@example.com', 'second@example.com', 'third@example.com']
    const requests = [deferred(), deferred()]
    verifyNotifyEmail.mockImplementation((email: string) => requests[emails.indexOf(email)]!.promise)
    const wrapper = mount(ProfileBalanceNotifyCard, {
      props: { enabled: true, threshold: null, extraEmails: [], systemDefaultThreshold: 5, userEmail: '' }
    })

    for (const email of emails) {
      await wrapper.get('input[type="email"]').setValue(email)
      await button(wrapper, 'common.add').trigger('click')
    }
    for (const row of pendingRows(wrapper)) {
      await row.findAll('button').find(item => item.text() === 'profile.balanceNotify.sendCode')!.trigger('click')
    }
    await flushPromises()
    for (const row of pendingRows(wrapper)) {
      await row.get('input').setValue('123456')
    }
    for (const row of pendingRows(wrapper).slice(0, 2)) {
      await row.findAll('button').find(item => item.text() === 'profile.balanceNotify.verify')!.trigger('click')
    }
    expect(verifyNotifyEmail.mock.calls).toEqual(emails.slice(0, 2).map(email => [email, '123456']))

    requests[first]!.resolve()
    await flushPromises()
    expect(pendingEmails(wrapper)).toEqual(emails.filter((_, index) => index !== first))

    requests[1 - first]!.resolve()
    await flushPromises()
    expect(pendingEmails(wrapper)).toEqual([emails[2]])
    expect((pendingRows(wrapper)[0]!.get('input').element as HTMLInputElement).value).toBe('123456')
    expect(getProfile).toHaveBeenCalledTimes(2)
  })
})
