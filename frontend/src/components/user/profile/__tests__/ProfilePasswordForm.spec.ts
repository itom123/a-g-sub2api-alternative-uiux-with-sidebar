import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ProfilePasswordForm from '@/components/user/profile/ProfilePasswordForm.vue'

const { changePasswordMock, showSuccessMock, showErrorMock } = vi.hoisted(() => ({
  changePasswordMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn()
}))

vi.mock('@/api', () => ({
  userAPI: {
    changePassword: changePasswordMock
  }
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: showSuccessMock,
    showError: showErrorMock
  })
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => {
        const translations: Record<string, string> = {
          'profile.changePassword': 'Change Password',
          'profile.currentPassword': 'Current Password',
          'profile.newPassword': 'New Password',
          'profile.confirmNewPassword': 'Confirm New Password',
          'profile.passwordHint': 'Password must be at least 8 characters long',
          'profile.changingPassword': 'Changing...',
          'profile.changePasswordButton': 'Change Password',
          'profile.passwordsNotMatch': 'New passwords do not match',
          'profile.passwordTooShort': 'Password must be at least 8 characters long',
          'profile.passwordChangeSuccess': 'Password changed successfully',
          'profile.passwordChangeFailed': 'Failed to change password'
        }
        return translations[key] ?? key
      }
    })
  }
})

describe('ProfilePasswordForm', () => {
  // An error stands under the field at fault, as on every other form (design-audit/system-20261224/CONTRACT.md, States).
  it.each([
    ['different-password', 'new-password', 'confirm_password', 'New passwords do not match'],
    ['short', 'short', 'new_password', 'Password must be at least 8 characters long'],
  ])('says under the field what is wrong with %j, sends the keyboard there and asks the server nothing', async (confirm, next, field, message) => {
    showErrorMock.mockClear(); changePasswordMock.mockClear()
    const wrapper = mount(ProfilePasswordForm, { attachTo: document.body })

    await wrapper.get('#old_password').setValue('old-password')
    await wrapper.get('#new_password').setValue(next)
    await wrapper.get('#confirm_password').setValue(confirm)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(changePasswordMock).not.toHaveBeenCalled()
    expect(showErrorMock).not.toHaveBeenCalled()
    const input = wrapper.get(`#${field}`)
    expect(wrapper.findAll('[aria-invalid="true"]').map((fault) => fault.attributes('id'))).toEqual([field])
    expect(wrapper.findAll('.input-error-text').map((fault) => fault.text())).toEqual([message])
    expect(wrapper.get(`#${input.attributes('aria-describedby')}`).text()).toBe(message)
    expect(document.activeElement).toBe(input.element)

    await input.setValue('another-password')
    expect(wrapper.find('.input-error-text').exists()).toBe(false)
    expect(wrapper.find('[aria-invalid="true"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    [{ status: 400, code: 'PASSWORD_INCORRECT', message: 'current password is incorrect' }, 'current password is incorrect'],
    [{ response: { data: { detail: 'backend failure' } } }, 'backend failure'],
    [{}, 'Failed to change password'],
  ])('shows API failure %j as a toast', async (error, expectedMessage) => {
    changePasswordMock.mockRejectedValue(error)

    const wrapper = mount(ProfilePasswordForm)

    await wrapper.get('#old_password').setValue('old-password')
    await wrapper.get('#new_password').setValue('new-password')
    await wrapper.get('#confirm_password').setValue('new-password')
    await wrapper.get('form').trigger('submit.prevent')

    expect(changePasswordMock).toHaveBeenCalledWith('old-password', 'new-password')
    expect(showErrorMock).toHaveBeenLastCalledWith(expectedMessage)
    expect(wrapper.find('.input-error-text').exists()).toBe(false)
  })
})
