import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import type { HarnessEmployee, HarnessState } from '@/api/harness'
import en from '@/i18n/locales/en/harness'
import zh from '@/i18n/locales/zh/harness'
import enCommon from '@/i18n/locales/en/common'
import zhCommon from '@/i18n/locales/zh/common'
import enDashboard from '@/i18n/locales/en/dashboard'
import zhDashboard from '@/i18n/locales/zh/dashboard'
import HarnessView from '../HarnessView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
const auth = reactive({ harnessOwnerId: 22 as number | null, clearHarnessOwner() { this.harnessOwnerId = null } })
const inbox = reactive({ owner: 22, enabled: true, requests: [], failed: false, snapshotRevision: 0,
  serverTime: '', checkDenial: () => false, refresh: vi.fn(), reopen: vi.fn() })
vi.mock('@/api/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/harness', () => ({ useHarnessStore: () => inbox }))
vi.mock('@/composables/useStepUp', () => ({
  useStepUp: () => ({ run: (job: () => unknown) => job(), onCancel: vi.fn() }),
  isStepUpCancelled: () => false
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/auth/TotpStepUpDialog.vue', () => ({ default: { template: '<div />' } }))

const now = '2026-12-15T11:00:00Z'
const caps = { enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5,
  features: { device_keys_v2: true, owner_inbox: true, employee_key_quota: true, images: true } }
const key = { id: 7, name: 'Studio', group_id: 4, group_name: 'Design', limit: 120, used: 15 }
function person(): HarnessEmployee {
  return { id: 'member', name: 'Robin', team: 'Design', key_id: key.id, key_name: key.name, group_id: 4,
    group_name: key.group_name, status: 'active', images: false, pin_set: false, version: 3, security_version: 1,
    devices: [], usage_30d: 0, unattributed_30d: 0, quota: { scope: 'employee_key', shared_across_devices: true,
      employee_id: 'member', limit: 120, remaining: 105, used: 15, unlimited: false, currency: 'USD', windows: [], observed_at: now } }
}
let state: HarnessState
let wrapper: VueWrapper
beforeEach(() => {
  vi.resetAllMocks()
  auth.harnessOwnerId = inbox.owner = 22
  inbox.snapshotRevision = 0
  state = { employees: [], keys: [], assignment_group: { id: 4, name: key.group_name, images: true }, requests: [], audit: [], observed_at: now }
  api.get.mockImplementation(async (path: string) => ({ data: path.endsWith('/capabilities') ? caps : structuredClone(state) }))
})
afterEach(() => { wrapper?.unmount() })

function options(locale: 'zh' | 'en' = 'en') {
  const messages = { en: { ...enCommon, ...enDashboard, harness: en }, zh: { ...zhCommon, ...zhDashboard, harness: zh } }
  const i18n = createI18n({ legacy: false, locale, messages })
  return { attachTo: document.body, global: { plugins: [i18n],
    stubs: { teleport: true, RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } }
}
async function render(locale: 'zh' | 'en' = 'en') {
  wrapper = mount(HarnessView, options(locale))
  await flushPromises()
}
const control = (id: string) => wrapper.get('[data-testid="harness-' + id + '"]')
const field = (id: string) => control('employee-' + id)
async function add() {
  await control('add-employee').trigger('click')
  await field('name').setValue('Robin')
  await field('team').setValue('Design')
}
async function save() {
  await field('save').trigger('click')
  await flushPromises()
}

it.each(['en', 'zh'] as const)('creates the first employee without borrowing a key in %s', async locale => {
  await render(locale)
  await add()
  expect(wrapper.find('[data-testid="harness-employee-key"]').exists()).toBe(false)
  expect(wrapper.find('[data-testid="harness-manage-keys"]').exists()).toBe(false)
  expect(field('save').attributes('disabled')).toBeDefined()
  await control('confirm-group').setValue(true)
  await control('initial-rate_limit_7d').setValue('8.25')
  expect(field('save').attributes('disabled')).toBeUndefined()
  state.employees.push({ ...person(), key_locked: true, device_keys_only: true })
  api.post.mockResolvedValueOnce({ data: { id: 'member' } })
  await save()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post.mock.calls[0][1]).toEqual({
    name: 'Robin', team: 'Design', group_id: 4, key_mode: 'dedicated', images: false, version: 0, status: 'active',
    limits: { quota: 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 8.25 }
  })
  // No key is named: the row says that its keys are dedicated ones and to which group they belong, and that the allowance is the person's.
  const words = locale === 'en' ? en : zh
  const assigned = wrapper.get('td[data-column=key]').findAll('.ag-cell-lines > span')
  expect(assigned.map(line => line.text())).toEqual([words.deviceAccess, key.group_name])
  expect(assigned[0].attributes('title')).toBe(words.employeeBudget)
  expect(control('next-pair').attributes('disabled')).toBeUndefined()
})

it('does not fall back to an ordinary key when the approved group disappears', async () => {
  state.keys = [key]
  state.assignment_group = undefined
  await render()
  await add()
  expect(field('form').text()).toContain(en.noGroup)
  expect(control('confirm-group').attributes('disabled')).toBeDefined()
  await field('form').trigger('submit')
  expect(api.post).not.toHaveBeenCalled()
})

it('requests rotation for the selected installation version without exposing any key', async () => {
  state.employees.push({ ...person(), key_locked: true, device_keys_only: true, devices: [{
    id: 'workstation-1', employee_id: 'member', alias: 'Desk', hostname: 'desktop', os: 'windows',
    app_version: '2', status: 'active', version: 3, registered_at: now, last_seen: now,
    usage_30d: 1, requests_30d: 1, reauthorize_required: false, key_mode: 'dedicated',
    issued_at: new Date(Date.now() - 31 * 86400000).toISOString()
  }] })
  await render()
  await wrapper.get('#harness-tab-computers').trigger('click')
  expect(wrapper.text()).toContain(en.rotationReminder)
  expect(api.post).not.toHaveBeenCalled()
  api.post.mockResolvedValueOnce({ data: { request_id: 'invite', invitation: 'synthetic', expires_at: now } })
  await control('rotate').trigger('click')
  await flushPromises()
  expect(api.post.mock.calls[0][1]).toEqual({ employee_id: 'member', replace_device_id: 'workstation-1', replace_version: 3 })
  expect(wrapper.get('[role=dialog]').text()).toContain('tation-1')
})
