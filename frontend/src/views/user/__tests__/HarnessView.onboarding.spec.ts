import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import type { HarnessEmployee, HarnessState } from '@/api/harness'
import en from '@/i18n/locales/en/harness'
import zh from '@/i18n/locales/zh/harness'
import enCommon from '@/i18n/locales/en/common'
import zhCommon from '@/i18n/locales/zh/common'
import enDashboard from '@/i18n/locales/en/dashboard'
import zhDashboard from '@/i18n/locales/zh/dashboard'
import HarnessEmployeeForm from '@/components/harness/HarnessEmployeeForm.vue'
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
  features: { owner_inbox: true, employee_key_quota: true, images: true } }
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
  state = { employees: [], keys: [{ ...key }], requests: [], audit: [], observed_at: now }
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
const value = (id: string) => (field(id).element as HTMLInputElement).value
async function add() {
  await control('add-employee').trigger('click')
  await field('name').setValue('Robin')
  await field('team').setValue('Design')
}
async function save() {
  await field('save').trigger('click')
  await flushPromises()
}
async function create(e = person()) {
  await render()
  await add()
  await field('key').setValue('7')
  if (e.status === 'paused') await field('form').get('details input[type=checkbox]').setValue(true)
  state.employees.push(e)
  api.post.mockResolvedValueOnce({ data: { id: e.id } })
  await save()
}

it.each(['zh', 'en'] as const)('keeps Add available in %s without keys and refreshes choices in the open dialog', async locale => {
  state.keys = []
  await render(locale)
  const text = locale === 'en' ? en : zh
  expect(control('add-employee').text()).toBe(text.addEmployee)
  await add()
  expect(field('form').text()).toContain(text.obtainKey)
  expect(control('manage-keys').attributes()).toMatchObject({ href: '/keys', target: '_blank', rel: 'noopener noreferrer' })
  expect(field('save').attributes('disabled')).toBeDefined()
  await field('form').trigger('submit')
  expect(api.post).not.toHaveBeenCalled()
  state.keys = [key]
  await control('refresh-keys').trigger('click')
  await flushPromises()
  expect(value('name')).toBe('Robin')
  expect(value('team')).toBe('Design')
  expect(field('save').attributes('disabled')).toBeDefined()
  await field('key').setValue('7')
  expect(field('form').text()).toContain('Design')
  expect(field('form').text()).toContain('120')
  expect(field('save').attributes('disabled')).toBeUndefined()
  expect(api.post).not.toHaveBeenCalled()
})

it('explains occupied keys without releasing the key of a paused employee', async () => {
  state.employees.push({ ...person(), status: 'paused' })
  await render()
  await add()
  expect(field('form').text()).toContain(en.occupiedKeys.replace('{group}', key.group_name))
  expect(field('key').text()).not.toContain(key.name)
  expect(field('save').attributes('disabled')).toBeDefined()
})

it('restores a cancelled draft, supports Escape and discards it on explicit reset', async () => {
  await render()
  await add()
  await field('key').setValue('7')
  await field('cancel').trigger('click')
  expect(wrapper.find('#harness-employee-form').exists()).toBe(false)
  await control('add-employee').trigger('click')
  expect(value('key')).toBe('7')
  expect(value('name')).toBe('Robin')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await nextTick()
  expect(wrapper.find('#harness-employee-form').exists()).toBe(false)
  await control('add-employee').trigger('click')
  expect(value('team')).toBe('Design')
  await field('reset').trigger('click')
  expect(value('name')).toBe('')
  expect(field('save').attributes('disabled')).toBeDefined()
  expect(api.post).not.toHaveBeenCalled()
})

it('keeps a rejected write and any invalidated key in review without automatic replay', async () => {
  await render()
  await add()
  await field('key').setValue('7')
  state.keys = [{ ...key, id: 9, name: 'Backup' }]
  api.post.mockRejectedValueOnce({ status: 409, message: 'private detail' })
  await save()
  expect(field('error').text()).not.toContain('private detail')
  expect(field('error').text()).not.toBe('')
  expect(field('form').text()).toContain(en.replaceKey)
  expect(value('name')).toBe('Robin')
  expect(value('team')).toBe('Design')
  expect(field('save').attributes('disabled')).toBeDefined()
  await field('key').setValue('9')
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('clears open and cancelled drafts on owner change even if the old owner returns', async () => {
  await render()
  await add()
  await field('cancel').trigger('click')
  auth.harnessOwnerId = inbox.owner = 33
  await flushPromises()
  await control('add-employee').trigger('click')
  expect(value('name')).toBe('')
  await field('name').setValue('Next')
  auth.harnessOwnerId = inbox.owner = 22
  await flushPromises()
  expect(wrapper.find('#harness-employee-form').exists()).toBe(false)
  await control('add-employee').trigger('click')
  expect(value('name')).toBe('')
  expect(api.post).not.toHaveBeenCalled()
})

it('opens the saved person, changes reviewed limits and issues a separate invitation only on request', async () => {
  await create()
  expect(field('created').text()).toContain('Robin')
  expect(document.activeElement).toBe(field('created').element)
  expect(api.post).toHaveBeenCalledTimes(1)
  await control('next-limits').trigger('click')
  await wrapper.get('#harness-limits-form input[type=number]').setValue('96')
  api.post.mockResolvedValueOnce({ data: { ok: true } })
  await wrapper.get('button[form=harness-limits-form]').trigger('click')
  await flushPromises()
  expect(api.post.mock.calls[1][1]).toMatchObject({ quota: 96, key_id: 7, version: 3, expected_limits: { quota: 120 } })
  api.post.mockResolvedValueOnce({ data: { request_id: 'invite', invitation: 'synthetic', expires_at: now } })
  await control('next-pair').trigger('click')
  await flushPromises()
  expect(api.post.mock.calls[2]).toEqual(['/harness/managed/v1/owner/invitations', { employee_id: 'member' },
    { headers: { 'X-Harness-Owner': '22' } }])
  expect(wrapper.get('[role=dialog]').text()).toContain(en.invitation)
})

it('does not invite a paused new employee or invent a missing quota', async () => {
  await create({ ...person(), status: 'paused', quota: undefined })
  expect(field('created').text()).toContain(en.pausedNext)
  expect(field('created').text()).toContain(en.quotaUnknown)
  expect(wrapper.find('[data-testid=harness-next-pair]').exists()).toBe(false)
  expect(wrapper.find('[data-testid=harness-next-limits]').exists()).toBe(false)
  expect(api.post.mock.calls[0][1]).toMatchObject({ status: 'paused' })
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('waits for the saved identity after a delayed snapshot without resubmitting the form', async () => {
  await render()
  await add()
  await field('key').setValue('7')
  api.post.mockResolvedValueOnce({ data: { id: 'member' } })
  await save()
  expect(wrapper.text()).toContain(en.createdSync)
  expect(wrapper.find('#harness-employee-form').exists()).toBe(false)
  state.employees.push(person())
  await wrapper.get('[data-testid=refresh-button]').trigger('click')
  await flushPromises()
  expect(field('created').text()).toContain('Robin')
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('uses the optional authorised assignment group for an empty key list', async () => {
  state.keys = []
  Object.assign(state, { assignment_group: { id: 8, name: 'Workshop', images: false } })
  await render()
  await add()
  expect(field('form').text()).toContain(en.obtainGroupKey.replace('{group}', 'Workshop'))
  expect(field('save').attributes('disabled')).toBeDefined()
})

it('does not silently rebase a draft after a concurrent change to the employee', async () => {
  state.employees = [person()]
  await render()
  await wrapper.get('table button[aria-expanded]').trigger('click')
  const edit = () => wrapper.findAll('.details button').find(button => button.text() === en.editEmployee)!.trigger('click')
  await edit()
  await field('name').setValue('Changed here')
  await field('cancel').trigger('click')
  state.employees = [{ ...person(), name: 'Changed elsewhere', version: 4 }]
  inbox.snapshotRevision++
  await flushPromises()
  await edit()
  expect(value('name')).toBe('Changed here')
  expect(field('error').text()).toContain(en.employeeChanged)
  expect(field('save').attributes('disabled')).toBeDefined()
  await field('reset').trigger('click')
  expect(value('name')).toBe('Changed elsewhere')
  expect(field('save').attributes('disabled')).toBeUndefined()
  expect(api.post).not.toHaveBeenCalled()
})

it('distinguishes an exhausted key from a key without a total cap', async () => {
  state.keys = [{ ...key, limit: 15 }, { ...key, id: 8, limit: 0 }]
  await render()
  await add()
  await field('key').setValue('7')
  expect(field('form').text()).toContain(en.exhausted)
  await field('key').setValue('8')
  expect(field('form').text()).toContain(en.noTotalCap)
  expect(field('form').text()).not.toContain(en.unlimited)
  expect(api.post).not.toHaveBeenCalled()
})

it('blocks uncertain writes including Enter while keeping refresh and cancel available', async () => {
  const error = 'Check the roster before trying again.'
  wrapper = mount(HarnessEmployeeForm, { ...options(), props: { show: true, blocked: true, busy: false,
    stale: false, loading: false, imagesSupported: true, choices: [key], assignedGroup: key.group_name, error,
    modelValue: { name: 'Robin', team: 'Design', status: 'active', key_id: key.id, images: false, version: 0 } } })
  expect(field('error').text()).toBe(error)
  expect(field('save').attributes('disabled')).toBeDefined()
  await field('form').trigger('submit')
  expect(wrapper.emitted('save')).toBeUndefined()
  await control('refresh-keys').trigger('click')
  expect(wrapper.emitted('refresh')).toHaveLength(1)
  expect(value('name')).toBe('Robin')
  await field('cancel').trigger('click')
  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
