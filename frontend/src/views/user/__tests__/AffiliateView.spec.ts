import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AffiliateView from '../AffiliateView.vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/dashboard'
import zh from '@/i18n/locales/zh/dashboard'
import enCommon from '@/i18n/locales/en/common'
import zhCommon from '@/i18n/locales/zh/common'
import { formatCurrency } from '@/utils/format'

const { copyToClipboard, getAffiliateDetail, refreshAffiliateCode, showError, showSuccess } = vi.hoisted(() => ({
  copyToClipboard: vi.fn(),
  getAffiliateDetail: vi.fn(),
  refreshAffiliateCode: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('@/api/user', () => ({
  default: {
    getAffiliateDetail,
    refreshAffiliateCode,
    transferAffiliateQuota: vi.fn(),
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showError,
    showSuccess,
  }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    refreshUser: vi.fn(),
  }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard }),
}))

function mountView(locale = 'en') {
  return mount(AffiliateView, {
    global: {
      plugins: [createI18n({ legacy: false, locale, messages: { en: { ...enCommon, ...en }, zh: { ...zhCommon, ...zh } } })],
      stubs: {
        AppLayout: { template: '<main><slot /></main>' }, Icon: true,
        ConfirmDialog: {
          props: ['show', 'message'],
          template: '<div v-if="show" data-testid="refresh-confirm"><p>{{ message }}</p><button @click="$emit(\'confirm\')">Confirm rotation</button><button @click="$emit(\'cancel\')">Cancel rotation</button></div>',
        },
      },
    },
  })
}

describe('AffiliateView', () => {
  const affiliateCode = 'affiliate-code-that-is-long-enough-to-overflow-a-mobile-viewport'

  beforeEach(() => {
    vi.clearAllMocks()
    copyToClipboard.mockResolvedValue(true)
    refreshAffiliateCode.mockResolvedValue({ aff_code: 'NEW234567ABC' })
    getAffiliateDetail.mockResolvedValue({
      user_id: 1,
      aff_code: affiliateCode,
      inviter_id: null,
      aff_count: 0,
      aff_quota: 0,
      aff_frozen_quota: 0,
      aff_history_quota: 0,
      effective_rebate_rate_percent: 20,
      rebate_recharge_limit: 3,
      rebate_freeze_hours: 0,
      rebate_duration_days: 0,
      rebate_per_invitee_cap: 0,
      invitees: [],
    })
  })

  it('requires confirmation, updates both code and link, and preserves statistics', async () => {
    const wrapper = mountView()
    await flushPromises()
    const refresh = () => wrapper.get('button[aria-label="Refresh code"]')
    await refresh().trigger('click')
    expect(refreshAffiliateCode).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="refresh-confirm"]').text()).toContain('earned rebates and your rebate rate stay the same')
    await wrapper.findAll('button').find(b => b.text() === 'Cancel rotation')!.trigger('click')
    expect(refreshAffiliateCode).not.toHaveBeenCalled()
    await refresh().trigger('click')
    let resolve!: (value: { aff_code: string }) => void
    refreshAffiliateCode.mockReturnValueOnce(new Promise(r => { resolve = r }))
    await wrapper.findAll('button').find(b => b.text() === 'Confirm rotation')!.trigger('click')
    expect(refresh().attributes('disabled')).toBeDefined()
    expect(refresh().attributes('aria-busy')).toBe('true')
    resolve({ aff_code: 'NEW234567ABC' })
    await flushPromises()
    expect(refreshAffiliateCode).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('code').map(c => c.text())).toEqual([
      'NEW234567ABC', `${window.location.origin}/register?aff=NEW234567ABC`,
    ])
    expect(wrapper.text()).toContain('Earn 20% on each friend’s first 3 eligible top-ups.')
    expect(showSuccess).toHaveBeenCalled()
  })

  it('reports a failed request and reconciles the current code', async () => {
    const wrapper = mountView('zh')
    await flushPromises()
    refreshAffiliateCode.mockRejectedValueOnce(new Error('network lost'))
    await wrapper.get('button[aria-label="刷新邀请码"]').trigger('click')
    await wrapper.findAll('button').find(b => b.text() === 'Confirm rotation')!.trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalled()
    expect(showSuccess).not.toHaveBeenCalled()
    expect(getAffiliateDetail).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('code')[0].text()).toBe(affiliateCode)
    expect(wrapper.get('button[aria-label="刷新邀请码"]').attributes('disabled')).toBeUndefined()
  })

  it('shows the four figures, and lets long values wrap in twin rooms with one copy button each', async () => {
    const wrapper = mountView()

    await flushPromises()

    // What is ready is the page's figure; the rate, the invitations and the total stand under it.
    expect(wrapper.get('[data-testid="affiliate-ready"] .account-hero-figure').text()).toMatch(/\d/)
    expect(wrapper.findAll('.ag-figures > div')).toHaveLength(3)
    const values = wrapper.findAll('code')
    expect(values).toHaveLength(2)
    // The pair folds to one column on a phone (data-stack), and each value is alone in its room above its own button.
    const twins = values.map(value => value.element.closest('section')!)
    expect(twins[0].parentElement).toBe(twins[1].parentElement)
    expect(twins[0].parentElement!.hasAttribute('data-stack')).toBe(true)
    expect(twins.map(room => room.querySelector('.ag-floor')?.textContent?.trim())).toEqual(['Copy code', 'Copy link'])

    const copyButtons = wrapper.findAll('button').filter((button) =>
      ['Copy code', 'Copy link'].includes(button.text()),
    )
    expect(copyButtons).toHaveLength(2)

    await copyButtons[0].trigger('click')
    await copyButtons[1].trigger('click')
    await flushPromises()

    expect(copyToClipboard).toHaveBeenNthCalledWith(1, affiliateCode, 'Invite code copied')
    expect(copyToClipboard).toHaveBeenNthCalledWith(
      2,
      `${window.location.origin}/register?aff=${encodeURIComponent(affiliateCode)}`,
      'Invite link copied',
    )
  })

  it.each(['en', 'zh'])('explains the finite allowance in %s', async (locale) => {
    const wrapper = mountView(locale)
    await flushPromises()
    expect(wrapper.text()).toContain(locale === 'zh'
      ? '每位好友仅前 3 次参与返利的充值按 20% 返利，之后充值不再返利。'
      : 'Earn 20% on each friend’s first 3 eligible top-ups.')
    expect(wrapper.text()).not.toContain(locale === 'zh' ? '每次充值后' : 'each time an invitee')
    expect(wrapper.text()).toContain(locale === 'zh' ? '订阅购买' : 'subscription purchases')
    expect(wrapper.text()).not.toContain(locale === 'zh' ? '新返利冻结' : 'New rebates become available')
  })

  it('shows a configured five-top-up limit, historical exhaustion and waiting period', async () => {
    const fixture = await getAffiliateDetail()
    getAffiliateDetail.mockResolvedValue({
      ...fixture,
      rebate_recharge_limit: 5,
      rebate_freeze_hours: 24,
      rebate_duration_days: 30,
      rebate_per_invitee_cap: 50,
      invitees: [{ user_id: 2, email: 'friend@example.com', username: 'friend', total_rebate: 10, rebated_recharge_count: 7 }],
    })
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('first 5 eligible top-ups')
    // Beside the rate itself, not only in the terms behind the second tab.
    expect(wrapper.findAll('.pay-facts dt')[0]!.text()).toContain('first 5 eligible top-ups')
    expect(wrapper.text()).toContain('7 / 5')
    expect(wrapper.text()).toContain('Limit reached')
    expect(wrapper.text()).toContain('after 24 hours')
    expect(wrapper.text()).toContain('within 30 days')
    expect(wrapper.text()).toContain(`capped at ${formatCurrency(50)}`)
  })
})
