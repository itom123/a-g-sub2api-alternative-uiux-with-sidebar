import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TotpLoginModal from '@/components/auth/TotpLoginModal.vue'

const { showErrorMock } = vi.hoisted(() => ({
  showErrorMock: vi.fn(),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    showError: (...args: any[]) => showErrorMock(...args),
  }),
}))

describe('TotpLoginModal', () => {
  beforeEach(() => {
    showErrorMock.mockReset()
  })

  it('submits an elevated challenge only when both factors are complete', async () => {
    const wrapper = mount(TotpLoginModal, { props: { tempToken: 'fixture', requiresPassword: true } })
    const inputs = wrapper.findAll('input[maxlength="1"]')
    for (const [index, input] of inputs.entries()) await input.setValue(String(index + 1))
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('verify')).toBeUndefined()
    await wrapper.get('input[type="password"]').setValue('fixture-password')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('verify')).toEqual([['123456', 'fixture-password']])
  })

  it('submits the authenticator code automatically for an ordinary challenge', async () => {
    const wrapper = mount(TotpLoginModal, { props: { tempToken: 'fixture' } })
    expect(wrapper.find('input[type="password"]').exists()).toBe(false)
    await wrapper.get('input[autocomplete="one-time-code"]').setValue('456789')
    expect(wrapper.emitted('verify')).toEqual([['456789']])
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('verify')).toHaveLength(1)
  })

  it('sends verification errors to toast and does not render inline red text', async () => {
    const wrapper = mount(TotpLoginModal, {
      props: {
        tempToken: 'temp-token',
        userEmailMasked: 'u***@example.com',
      },
    })

    ;(wrapper.vm as unknown as { setError: (message: string) => void }).setError('Invalid code')
    await wrapper.vm.$nextTick()

    expect(showErrorMock).toHaveBeenCalledWith('Invalid code')
    expect(wrapper.text()).not.toContain('Invalid code')
    expect(wrapper.find('.bg-red-50').exists()).toBe(false)
  })
})
