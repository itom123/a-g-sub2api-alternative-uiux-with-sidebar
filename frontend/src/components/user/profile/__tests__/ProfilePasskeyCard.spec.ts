import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ProfilePasskeyCard from '@/components/user/profile/ProfilePasskeyCard.vue'

const { list, showError } = vi.hoisted(() => ({ list: vi.fn(), showError: vi.fn() }))

vi.mock('@/api', () => ({ passkeyAPI: { isSupported: () => true, list } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError, showSuccess: vi.fn() }) }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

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
