import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import HarnessView from '../HarnessView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 22 }, harnessOwnerId: 22 }) }))
vi.mock('@/stores/harness', () => ({
  useHarnessStore: () => ({ owner: 22, requests: [], failed: false, snapshotRevision: 0, checkDenial: () => false })
}))
vi.mock('@/composables/useStepUp', () => ({
  useStepUp: () => ({ run: (fn: () => unknown) => fn() }),
  isStepUpCancelled: () => false
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/auth/TotpStepUpDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/common/BaseDialog.vue', () => ({
  default: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' }
}))

it('submits exact fractional USD limits and blocks a stale edit after key replacement', async () => {
  const original = { quota: 20, rate_limit_5h: 0, rate_limit_1d: 3.12345678, rate_limit_7d: 3.125 }
  const employee = {
    id: 'employee-A', name: 'Fixture', team: '', key_id: 77, version: 9, status: 'active',
    devices: [], usage_30d: 0, unattributed_30d: 0,
    quota: {
      employee_id: 'employee-A', limit: 20, remaining: 20, used: 0, unlimited: false,
      windows: [{ name: '1d', limit: 3.12345678, used: 0 }, { name: '7d', limit: 3.125, used: 0 }]
    }
  }
  api.get.mockImplementation(async (path: string) => ({
    data: path.endsWith('/capabilities')
      ? { enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5 }
      : { employees: [{ ...employee }], keys: [], requests: [], audit: [] }
  }))
  api.post.mockRejectedValueOnce({ status: 409 })
  const wrapper = mount(HarnessView, { attachTo: document.body, global: { stubs: { RouterLink: true } } })
  try {
    await flushPromises()
    await wrapper.findAll('button').find(button => button.attributes('aria-label') === 'harness.limits')!.trigger('click')
    const form = wrapper.get('#harness-limits-form').element as HTMLFormElement
    const fields = wrapper.findAll('#harness-limits-form input[type="number"]')
    expect(fields).toHaveLength(4)
    expect(form.checkValidity()).toBe(true)
    await fields[0].setValue('12.12345678')
    expect(form.checkValidity()).toBe(true)
    employee.key_id = 78
    employee.version = 10
    const submit = wrapper.get('button[form="harness-limits-form"]').element as HTMLButtonElement
    submit.click()
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/harness/managed/v1/owner/limits/employee-A', {
      ...original, quota: 12.12345678, expected_limits: original, unlimited: false, key_id: 77, version: 9
    }, { headers: { 'X-Harness-Owner': '22' } })
    expect(wrapper.text()).toContain('harness.reviewChanges')
    expect(submit.disabled).toBe(true)
    submit.click()
    await flushPromises()
    expect(api.post).toHaveBeenCalledTimes(1)
  } finally {
    wrapper.unmount()
  }
})
