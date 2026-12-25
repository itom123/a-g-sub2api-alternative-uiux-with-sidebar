import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import ProfilePasskeyCard from '@/components/user/profile/ProfilePasskeyCard.vue'

const { list, register, showError } = vi.hoisted(() => ({ list: vi.fn(), register: vi.fn(), showError: vi.fn() }))

vi.mock('@/api', () => ({ passkeyAPI: { isSupported: () => true, list, register } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError, showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

beforeEach(() => vi.resetAllMocks())

it.each([
  ['closing the prompt', new DOMException('timed out or was not allowed', 'NotAllowedError'), []],
  ['a device that has one', new DOMException('already registered with the relying party', 'InvalidStateError'), [['profile.passkey.alreadyAdded']]],
  ['another fault of the browser', new DOMException('invalid domain', 'SecurityError'), [['profile.passkey.addFailed']]],
  ['an answer of the server', { message: 'current password is incorrect' }, [['current password is incorrect']]],
])('adding: %s never shows the browser\'s own English', async (_, fault, shown) => {
  list.mockResolvedValue([])
  register.mockRejectedValue(fault)
  const wrapper = mount(ProfilePasskeyCard, { props: { enabled: true } })
  await flushPromises()
  await wrapper.get('.ag-floor button').trigger('click')
  await wrapper.get('#passkey-add-password').setValue('fixture')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(register).toHaveBeenCalledWith('', 'fixture')
  expect(showError.mock.calls).toEqual(shown)
})

it('says a failed read once, in its own room, and reads again when asked', async () => {
  list.mockRejectedValueOnce({ message: 'offline' }).mockResolvedValueOnce([])
  const wrapper = mount(ProfilePasskeyCard, { props: { enabled: true } })
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toBe('profile.passkey.loadFailed')
  expect(wrapper.text()).not.toContain('profile.passkey.empty')
  expect(showError).not.toHaveBeenCalled()

  await wrapper.get('.ag-floor button').trigger('click')
  await flushPromises()
  expect(list).toHaveBeenCalledTimes(2)
  expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  expect(wrapper.text()).toContain('profile.passkey.empty')
})
