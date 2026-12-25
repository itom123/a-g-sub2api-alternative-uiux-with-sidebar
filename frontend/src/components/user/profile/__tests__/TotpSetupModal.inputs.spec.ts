import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import TotpSetupModal from '../TotpSetupModal.vue'

const api = vi.hoisted(() => ({ getVerificationMethod: vi.fn(), initiateSetup: vi.fn(), enable: vi.fn() }))
vi.mock('@/api', () => ({ totpAPI: api }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const isMobileDevice = vi.hoisted(() => vi.fn())
vi.mock('@/utils/device', () => ({ isMobileDevice }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn() } }))
enableAutoUnmount(afterEach)

beforeEach(() => {
  vi.resetAllMocks()
  api.getVerificationMethod.mockResolvedValue({ method: 'password' })
  api.initiateSetup.mockResolvedValue({ secret: 'EXAMPLE', qr_code_url: '', setup_token: 'setup-token' })
  api.enable.mockResolvedValue({ success: true })
})

async function openKeyStep() {
  const wrapper = mount(TotpSetupModal, { attachTo: document.body })
  await flushPromises()
  await wrapper.get('input[type="password"]').setValue('password')
  await wrapper.get('.btn-primary').trigger('click')
  await flushPromises()
  return wrapper
}

async function openCodeStep() {
  const wrapper = await openKeyStep()
  await wrapper.get('.btn-primary').trigger('click')
  const inputs = wrapper.findAll('input[maxlength="1"]')
  for (let i = 0; i < inputs.length; i++) await inputs[i].setValue(String(i + 1))
  return wrapper
}

describe('Authenticator app link', () => {
  const uri = 'otpauth://totp/AG_%3E:user@example.com?secret=EXAMPLE&issuer=AG_%3E'

  it('hands the account to the app on a phone and keeps the code and the key beside it', async () => {
    isMobileDevice.mockReturnValue(true)
    api.initiateSetup.mockResolvedValue({ secret: 'EXAMPLE', qr_code_url: uri, setup_token: 'setup-token' })
    const wrapper = await openKeyStep()
    expect(wrapper.get('a').attributes('href')).toBe(uri)
    expect(wrapper.find('img').exists()).toBe(true)
    expect(wrapper.get('code').text()).toBe('EXAMPLE')
    expect(wrapper.text()).toContain('profile.totp.setupStep1Phone')
    expect(wrapper.text()).toContain('profile.totp.manualEntryPhone')
  })

  it.each([
    ['a computer', false, uri],
    ['an address that is not an authenticator link', true, 'https://example.invalid/demo']
  ])('offers only the code and the key for %s', async (_, phone, url) => {
    isMobileDevice.mockReturnValue(phone)
    api.initiateSetup.mockResolvedValue({ secret: 'EXAMPLE', qr_code_url: url, setup_token: 'setup-token' })
    const wrapper = await openKeyStep()
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.text()).toContain('profile.totp.manualEntry')
    expect(wrapper.text()).not.toContain('Phone')
  })
})

describe('TOTP setup input synchronization', () => {
  it('clears displayed digits after verification fails and focuses the first cell', async () => {
    api.enable.mockRejectedValueOnce({ message: 'Invalid code' })
    const wrapper = await openCodeStep()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const inputs = wrapper.findAll('input[maxlength="1"]')
    expect(inputs.map(input => (input.element as HTMLInputElement).value)).toEqual(['', '', '', '', '', ''])
    expect(document.activeElement).toBe(inputs[0].element)
    expect(wrapper.get('[type="submit"]').attributes('disabled')).toBeDefined()
    await inputs[0].trigger('paste', { clipboardData: { getData: () => '654321' } })
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.enable).toHaveBeenLastCalledWith({ totp_code: '654321', setup_token: 'setup-token' })
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it('displays retained digits when returning from the QR-code step', async () => {
    const wrapper = await openCodeStep()
    await wrapper.findAll('button').find(button => button.text() === 'common.back')!.trigger('click')
    await wrapper.get('.btn-primary').trigger('click')
    expect(wrapper.findAll('input[maxlength="1"]').map(input => (input.element as HTMLInputElement).value)).toEqual(['1', '2', '3', '4', '5', '6'])
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.enable).toHaveBeenCalledWith({ totp_code: '123456', setup_token: 'setup-token' })
  })

  it('keeps focus on the QR instructions after Back and lets Escape close setup', async () => {
    const wrapper = await openCodeStep()
    const back = wrapper.findAll('button').find(button => button.text() === 'common.back')!
    back.element.focus()
    await back.trigger('click')
    const instructions = wrapper.get('p[tabindex="-1"]')
    expect(document.activeElement).toBe(instructions.element)
    await instructions.trigger('keydown', { key: 'Escape', isComposing: true })
    expect(wrapper.emitted('close')).toBeUndefined()
    await instructions.trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('submits normally entered digits', async () => {
    const wrapper = await openCodeStep()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.enable).toHaveBeenCalledWith({ totp_code: '123456', setup_token: 'setup-token' })
    expect(wrapper.emitted('success')).toHaveLength(1)
  })
})
