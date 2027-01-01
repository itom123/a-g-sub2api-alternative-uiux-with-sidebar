import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { Account } from '@/types'

const listAccounts = vi.fn()
const listAudit = vi.fn()
vi.mock('@/api/admin', () => ({ adminAPI: { accounts: { list: (...args: unknown[]) => listAccounts(...args) } } }))
vi.mock('@/api/admin/audit', () => ({ list: (...args: unknown[]) => listAudit(...args) }))
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/format', () => ({ formatDateOnly: (date: Date) => date.toISOString().slice(0, 10) }))

import { laterUntil, loginNotices } from '../accountLogin'
import LoginReminder from '../LoginReminder.vue'

const NOW = Date.parse('2027-01-01T17:00:00Z')
const DAY = 86_400_000
const ENDED = 'Token refresh failed (non-retryable): token refresh failed: status 400, body: {"error": "invalid_grant"}'

const account = (over: Partial<Account> = {}) => ({
  id: 18, name: 'Claude A', platform: 'anthropic', type: 'oauth', status: 'active', error_message: null,
  created_at: '2026-11-03T00:04:00Z', parent_account_id: null, ...over,
}) as Account

describe('loginNotices', () => {
  it('lists an account whose login was rejected', () => {
    const notices = loginNotices([account({ status: 'error', error_message: ENDED })], new Map(), NOW)
    expect(notices).toMatchObject([{ state: 'ended' }])
  })

  it('leaves other errors, keys and shadow accounts alone', () => {
    expect(loginNotices([
      account({ status: 'error', error_message: 'Access forbidden (403): organization disabled' }),
      account({ status: 'error', error_message: ENDED, type: 'apikey' }),
      account({ status: 'error', error_message: ENDED, parent_account_id: 2 }),
    ], new Map(), NOW)).toEqual([])
  })

  it('warns from day 26 after the last re-authorization, not after adding', () => {
    const at = (days: number) => loginNotices([account()], new Map([[18, NOW - days * DAY]]), NOW)
    expect(at(25.9)).toEqual([])
    expect(at(26)).toMatchObject([{ state: 'ending', endsAt: new Date(NOW + 3 * DAY) }])
    expect(at(35)).toEqual([])
  })

  it('counts from the day an account was added when it was never re-authorized', () => {
    const added = account({ created_at: new Date(NOW - 27 * DAY).toISOString() })
    expect(loginNotices([added], new Map(), NOW)).toMatchObject([{ state: 'ending' }])
    expect(loginNotices([{ ...added, platform: 'openai' }], new Map(), NOW)).toEqual([])
    expect(loginNotices([{ ...added, type: 'setup-token' }], new Map(), NOW)).toEqual([])
  })

  it('asks again within the hour while an account is stopped', () => {
    const notices = loginNotices([account({ status: 'error', error_message: ENDED })], new Map(), NOW)
    expect(laterUntil(notices, NOW)).toBe(NOW + 3_600_000)
  })
})

describe('LoginReminder', () => {
  const stubs = {
    BaseDialog: { props: ['show'], emits: ['close'], template: '<div v-if="show" data-test="popout"><slot /><slot name="footer" /></div>' },
    ReAuthAccountModal: { name: 'ReAuthAccountModal', props: ['show', 'account'], emits: ['close', 'reauthorized'], template: '<div />' },
    Icon: true,
  }
  const open = async () => {
    const wrapper = mount(LoginReminder, { global: { stubs } })
    await flushPromises()
    return wrapper
  }

  beforeEach(() => {
    localStorage.clear()
    listAccounts.mockResolvedValue({ items: [account({ status: 'error', error_message: ENDED })] })
    listAudit.mockResolvedValue({ items: [] })
  })
  afterEach(() => vi.clearAllMocks())

  it('pops up, opens the sign-in for that account and leaves once signed in', async () => {
    const wrapper = await open()
    expect(wrapper.find('[data-test="popout"]').text()).toContain('Claude A')

    await wrapper.find('li button').trigger('click')
    const modal = wrapper.findComponent({ name: 'ReAuthAccountModal' })
    expect(modal.props()).toMatchObject({ show: true, account: { id: 18 } })
    expect(wrapper.find('[data-test="popout"]').exists()).toBe(false)

    modal.vm.$emit('reauthorized', account())
    await flushPromises()
    expect(wrapper.find('[data-test="popout"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('stays away after "Later" until the list changes', async () => {
    const first = await open()
    await first.findAll('button').at(-1)!.trigger('click')
    first.unmount()

    const second = await open()
    expect(second.find('[data-test="popout"]').exists()).toBe(false)
    second.unmount()

    listAccounts.mockResolvedValue({ items: [
      account({ status: 'error', error_message: ENDED }),
      account({ id: 7, name: 'Claude B', status: 'error', error_message: ENDED }),
    ] })
    const third = await open()
    expect(third.find('[data-test="popout"]').exists()).toBe(true)
    third.unmount()
  })

  it('still warns when the audit log cannot be read', async () => {
    listAudit.mockRejectedValue(new Error('down'))
    const wrapper = await open()
    expect(wrapper.find('[data-test="popout"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
