import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Pagination from '@/components/common/Pagination.vue'
import RedeemView from '../RedeemView.vue'

const { redeem, getHistory, refreshUser, fetchActiveSubscriptions, showError, showWarning, showSuccess } = vi.hoisted(() => ({
  redeem: vi.fn(),
  getHistory: vi.fn(),
  refreshUser: vi.fn(),
  fetchActiveSubscriptions: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/api', () => ({
  redeemAPI: { redeem, getHistory },
  authAPI: { getPublicSettings: vi.fn().mockResolvedValue({}) },
}))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { balance: 10, concurrency: 2 }, refreshUser }),
}))
vi.mock('@/stores/subscriptions', () => ({
  useSubscriptionStore: () => ({ fetchActiveSubscriptions }),
}))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showError, showWarning, showSuccess }),
}))
vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return { ...actual, useI18n: () => ({ t: (key: string) => key }) }
})

async function submitCode() {
  const wrapper = mount(RedeemView, {
    global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
  })
  await flushPromises()
  await wrapper.get('input#code').setValue(' REDEEM-CODE ')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  return wrapper
}

describe('RedeemView refresh after redemption', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    redeem.mockResolvedValue({ type: 'balance', value: 20, message: 'Code applied' })
    getHistory.mockResolvedValue({ items: [], total: 0 })
    refreshUser.mockResolvedValue({ balance: 30, concurrency: 2 })
    fetchActiveSubscriptions.mockResolvedValue([])
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(['balance', 'concurrency', 'subscription'])(
    'keeps a successful %s redemption when profile refresh fails', async (type) => {
      redeem.mockResolvedValue({ type, value: 20, message: 'Code applied' })
      refreshUser.mockRejectedValue({ status: 503, message: 'Service unavailable' })
      getHistory.mockResolvedValueOnce({ items: [], total: 0 }).mockResolvedValueOnce({ total: 1, items: [{
        id: 1, code: 'REDEEM-CODE', type, value: 20, used_at: '2026-03-08T00:00:00Z',
      }] })

      const wrapper = await submitCode()

      expect(redeem).toHaveBeenCalledWith('REDEEM-CODE')
      expect(showError).not.toHaveBeenCalled()
      expect(showWarning).toHaveBeenCalledWith('redeem.userRefreshFailed')
      expect(showSuccess).toHaveBeenCalledWith('redeem.codeRedeemSuccess')
      expect(wrapper.text()).toContain('Code applied')
      expect(wrapper.text()).not.toContain('redeem.failedToRedeem')
      expect((wrapper.get('input#code').element as HTMLInputElement).value).toBe('')
      expect((wrapper.get('input#code').element as HTMLInputElement).disabled).toBe(false)
      expect(getHistory).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).toContain('REDEEM-C...')
      if (type === 'subscription') {
        expect(fetchActiveSubscriptions).toHaveBeenCalledWith(true)
      } else {
        expect(fetchActiveSubscriptions).not.toHaveBeenCalled()
      }
      wrapper.unmount()
    }
  )

  const mountPage = async () => {
    const wrapper = mount(RedeemView, {
      global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, Icon: true } },
    })
    await flushPromises()
    const foot = () => wrapper.getComponent(Pagination)
    const button = (name: string) => wrapper.get(`button[aria-label="pagination.${name}"]`)
    // The size is chosen in the shared select; its choice arrives as this event.
    const chooseSize = async (size: number) => { foot().vm.$emit('update:pageSize', size); await wrapper.vm.$nextTick() }
    return { wrapper, foot, button, chooseSize }
  }

  it('pages on the server, changes size, and resets page and total after redeeming', async () => {
    getHistory.mockResolvedValue({ items: [], total: 101 })
    const { wrapper, foot, button, chooseSize } = await mountPage()
    expect(getHistory).toHaveBeenLastCalledWith(1, 20)
    expect(button('previous').attributes('disabled')).toBeDefined()
    await button('next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(2, 20)
    await button('previous').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 20)
    await chooseSize(50)
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    await chooseSize(100)
    await flushPromises()
    await button('next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(2, 100)
    expect(button('next').attributes('disabled')).toBeDefined()
    getHistory.mockResolvedValue({ items: [], total: 102 })
    await wrapper.get('input#code').setValue('NEW-CODE')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 100)
    expect(wrapper.text()).toContain('102')
    expect(foot().props('page')).toBe(1)
    expect(button('previous').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('restores the loaded size and keeps rows and navigation usable after a size request fails', async () => {
    const item = { id: 1, code: 'OLD-ROWS', type: 'balance', value: 20, used_at: '2026-03-08T00:00:00Z' }
    getHistory.mockResolvedValue({ items: [item], total: 61 })
    const { wrapper, foot, button, chooseSize } = await mountPage()
    await button('next').trigger('click')
    await flushPromises()
    let rejectRequest!: (error: Error) => void
    getHistory.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRequest = reject }))
    await chooseSize(50)
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    // While the answer is on its way the old rows stay, and the list does not turn.
    expect(wrapper.text()).toContain('OLD-ROWS')
    const calls = getHistory.mock.calls.length
    foot().vm.$emit('update:page', 3)
    foot().vm.$emit('update:pageSize', 100)
    await flushPromises()
    expect(getHistory).toHaveBeenCalledTimes(calls)
    rejectRequest(new Error('Network error'))
    await flushPromises()
    expect(foot().props('pageSize')).toBe(20)
    expect(wrapper.text()).toContain('OLD-ROWS')
    expect(wrapper.text()).toContain('61')
    expect(button('previous').attributes('disabled')).toBeUndefined()
    expect(button('next').attributes('disabled')).toBeUndefined()
    expect(showError).toHaveBeenCalledWith('redeem.historyLoadFailed')
    await button('next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(3, 20)
    await chooseSize(50)
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 50)
    expect(foot().props('pageSize')).toBe(50)
    expect(button('previous').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it.each(['success', 'failure'])('ignores a stale history %s after a newer request succeeds', async (outcome) => {
    let resolveOld!: (value: unknown) => void
    let rejectOld!: (error: Error) => void
    getHistory.mockImplementationOnce(() => new Promise((resolve, reject) => {
      resolveOld = resolve
      rejectOld = reject
    }))
    const { wrapper, foot, button } = await mountPage()
    getHistory.mockResolvedValue({ items: [{
      id: 2, code: 'NEW-ROWS', type: 'balance', value: 30, used_at: '2026-03-08T00:00:00Z',
    }], total: 61 })
    // A redemption asks for the list again while the first answer is still on its way: the two can arrive out of order.
    await wrapper.get('input#code').setValue('NEW-CODE')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await button('next').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(2, 20)
    if (outcome === 'success') {
      resolveOld({ items: [], total: 0 })
    } else {
      rejectOld(new Error('Stale network error'))
    }
    await flushPromises()
    expect(foot().props()).toMatchObject({ page: 2, pageSize: 20, total: 61 })
    expect(wrapper.text()).toContain('NEW-ROWS')
    expect(showError).not.toHaveBeenCalled()
    await button('previous').trigger('click')
    await flushPromises()
    expect(getHistory).toHaveBeenLastCalledWith(1, 20)
    wrapper.unmount()
  })

  it('draws no paging for an empty history', async () => {
    const wrapper = await submitCode()
    expect(wrapper.findComponent(Pagination).exists()).toBe(false)
    expect(wrapper.text()).toContain('redeem.historyWillAppear')
    wrapper.unmount()
  })

  it('finishes normally without a warning when profile refresh succeeds', async () => {
    const wrapper = await submitCode()

    expect(refreshUser).toHaveBeenCalledOnce()
    expect(showWarning).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalledWith('redeem.codeRedeemSuccess')
    expect((wrapper.get('input#code').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('preserves the existing subscription refresh warning after successful redemption', async () => {
    redeem.mockResolvedValue({ type: 'subscription', value: 20, message: 'Code applied' })
    fetchActiveSubscriptions.mockRejectedValue(new Error('Network Error'))
    const wrapper = await submitCode()

    expect(showWarning).toHaveBeenCalledWith('redeem.subscriptionRefreshFailed')
    expect(showError).not.toHaveBeenCalled()
    expect(showSuccess).toHaveBeenCalledWith('redeem.codeRedeemSuccess')
    expect(getHistory).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  // What the server really answers: the code itself, its group and its days, without a message or new totals.
  it('confirms in its own words and names the subscription when the server sends only the code', async () => {
    redeem.mockResolvedValue({ id: 7, code: 'REDEEM-CODE', type: 'subscription', value: 0, status: 'used', validity_days: 30, group: { id: 2, name: 'Studio' } })
    const wrapper = await submitCode()
    expect(wrapper.get('.redeem-done').text()).toBe('redeem.redeemSuccess')
    expect(wrapper.text()).toContain('Studio · redeem.subscriptionDays')
    wrapper.unmount()
  })

  it('says why a code was refused, and keeps the general advice for the rest', async () => {
    redeem.mockRejectedValueOnce({ status: 409, code: 409, reason: 'REDEEM_CODE_USED', message: 'redeem code already used' })
    const used = await submitCode()
    expect(used.get('#code-error').text()).toBe('redeem.errors.REDEEM_CODE_USED')
    // The field points at both its hint and the reason, and says that it is wrong.
    expect(used.get('input#code').attributes()).toMatchObject({ 'aria-describedby': 'code-note code-error', 'aria-invalid': 'true' })
    expect(used.get('#code-note').text()).toBe('redeem.redeemCodeHint')
    used.unmount()
    redeem.mockRejectedValueOnce({ status: 500, code: 500, message: 'internal error' })
    const other = await submitCode()
    expect(other.get('#code-error').text()).toBe('redeem.failedToRedeem')
    other.unmount()
  })

  it('says that the history did not load instead of calling it empty, and reads it again', async () => {
    getHistory.mockReset().mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue({ items: [], total: 0 })
    const wrapper = mount(RedeemView, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, Icon: true } } })
    await flushPromises()
    expect(wrapper.text()).toContain('redeem.historyLoadFailed')
    expect(wrapper.text()).not.toContain('redeem.historyWillAppear')
    await wrapper.get('[data-testid="empty-retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('redeem.historyWillAppear')
    wrapper.unmount()
  })

  it('keeps the code and reports failure when the redemption request itself fails', async () => {
    redeem.mockRejectedValue({ response: { data: { detail: 'Invalid code' } } })
    const wrapper = await submitCode()

    expect(showError).toHaveBeenCalledWith('redeem.redeemFailed')
    expect(wrapper.text()).toContain('Invalid code')
    expect(wrapper.text()).not.toContain('Code applied')
    expect((wrapper.get('input#code').element as HTMLInputElement).value).toBe(' REDEEM-CODE ')
    expect(refreshUser).not.toHaveBeenCalled()
    expect(fetchActiveSubscriptions).not.toHaveBeenCalled()
    expect(getHistory).toHaveBeenCalledOnce()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
