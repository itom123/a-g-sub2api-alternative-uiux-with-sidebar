import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en/harness'
import zh from '@/i18n/locales/zh/harness'
import enCommon from '@/i18n/locales/en/common'
import zhCommon from '@/i18n/locales/zh/common'
import enDashboard from '@/i18n/locales/en/dashboard'
import zhDashboard from '@/i18n/locales/zh/dashboard'
import { resolveRouteDocumentTitle } from '@/router/title'
import type { HarnessDevice, HarnessEmployee, HarnessRequest, HarnessState } from '@/api/harness'
import HarnessView from '../HarnessView.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), reopen: vi.fn(), cancel: vi.fn(), title: vi.fn() }))
const auth = reactive({ harnessOwnerId: 22 as number | null, clearHarnessOwner() { this.harnessOwnerId = null } })
const inbox = reactive({ owner: 22, enabled: true, requests: [] as HarnessRequest[], failed: false,
  snapshotRevision: 0, serverTime: '', checkDenial: () => false, reopen: api.reopen, refresh: vi.fn() })
vi.mock('@/api/client', () => ({ apiClient: api }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: api.title } } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/harness', () => ({ useHarnessStore: () => inbox }))
vi.mock('@/composables/useStepUp', () => ({
  useStepUp: () => ({ run: (job: () => unknown) => job(), onCancel: api.cancel }),
  isStepUpCancelled: () => false
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('@/components/auth/TotpStepUpDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/common/BaseDialog.vue', () => ({
  default: { props: ['show', 'title'], template: '<div role="dialog" v-if="show"><h3>{{ title }}</h3><slot/><slot name="footer"/></div>' }
}))

const now = '2026-12-15T11:00:00Z'
const capabilities = { protocol: 1, enabled: true, client_protocol_min: 1, approval_poll_seconds: 5, pin_digits: 8,
  features: { owner_inbox: true, employee_key_quota: true, images: true } }
function employee(id: string, name: string, key: number): HarnessEmployee {
  return { id, name, team: 'Research', status: 'active', version: 2, security_version: 1, key_id: key,
    key_name: 'Pool ' + key, group_id: 10, group_name: 'Creative', images: false, pin_set: true,
    usage_30d: 12.25, unattributed_30d: 2, devices: [],
    quota: { employee_id: id, scope: 'employee_key', currency: 'USD', shared_across_devices: true, unlimited: false,
      used: 28, limit: 80, remaining: 52, windows: [{ name: '1d', used: 2, limit: 8, remaining: 6 }], observed_at: now } }
}
function computer(employee_id: string, id: string): HarnessDevice {
  return { id, employee_id, alias: 'Laptop', hostname: 'Desk', os: 'macos', app_version: '1.0', status: 'active',
    version: 3, registered_at: now, last_seen: now, usage_30d: 10.25, requests_30d: 120, reauthorize_required: false }
}
const request: HarnessRequest = { id: 'review', kind: 'pairing', employee_id: 'person-a', employee_name: 'Alex',
  device_id: 'test-machine', alias: 'Laptop', hostname: 'Desk', os: 'macos', app_version: '1.0',
  state: 'invited', version: 1, updated_at: now, expires_at: '2026-12-15T11:05:00Z', matching_code: 'SYNTHETIC' }
let snapshot: HarnessState
let wrapper: VueWrapper
beforeEach(() => {
  vi.resetAllMocks()
  auth.harnessOwnerId = inbox.owner = 22
  inbox.requests = []
  inbox.serverTime = now
  inbox.snapshotRevision = 0
  snapshot = { employees: [], keys: [1, 2, 3].map(id => ({ id, name: 'Pool ' + id, group_id: 10, group_name: 'Creative', limit: 80, used: 0 })),
    requests: [], audit: [], observed_at: now }
  api.get.mockImplementation(async (path: string) => ({ data: path.endsWith('/capabilities') ? capabilities : structuredClone(snapshot) }))
  api.post.mockResolvedValue({ data: { ok: true } })
})
afterEach(() => { wrapper?.unmount() })

async function render(locale: 'en' | 'zh' = 'en') {
  const messages = { en: { ...enCommon, ...enDashboard, harness: en }, zh: { ...zhCommon, ...zhDashboard, harness: zh } }
  const i18n = createI18n({ legacy: false, locale, messages })
  api.title.mockImplementation((key: string) => i18n.global.t(key))
  wrapper = mount(HarnessView, { attachTo: document.body, global: { plugins: [i18n],
    stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } })
  await flushPromises()
}
function button(label: string) {
  // A mark in a row carries its word as its accessible name.
  const found = wrapper.findAll('button').find(b => b.text().includes(label) || b.attributes('aria-label')?.includes(label))
  if (!found) throw new Error('Missing action ' + label)
  return found
}
const mode = () => wrapper.get('[data-testid=harness-page]').attributes('data-mode')

it.each([['en', 'AG_> Harness'], ['zh', 'AG_>智能体工作台']] as const)(
  'leaves the exact %s name to the shared header and the document title, without a second heading or brand', async (language, name) => {
    await render(language)
    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(name)
    expect(resolveRouteDocumentTitle({ name: 'Harness', meta: { titleKey: 'harness.title' }, params: {} }, 'AG_>')).toBe(name)
    expect(resolveRouteDocumentTitle({ name: 'Keys', meta: { title: 'API keys' }, params: {} }, 'AG_>')).toBe('API keys - AG_>')
    expect(mode()).toBe('personal')
    expect(wrapper.get('[data-testid=harness-pending]').isVisible()).toBe(true)
    expect(wrapper.find('[role=tablist]').exists()).toBe(false)
  })

it('keeps first setup available with no employee usage and opens the saved profile', async () => {
  await render()
  await button(en.firstEmployee).trigger('click')
  const form = wrapper.get('#harness-employee-form')
  await form.get('input').setValue('Alex')
  await form.get('select').setValue('1')
  snapshot.employees = [employee('person-a', 'Alex', 1)]
  api.post.mockResolvedValueOnce({ data: { id: 'person-a' } })
  await form.trigger('submit')
  await flushPromises()
  expect(mode()).toBe('setup')
  expect(api.post).toHaveBeenCalledWith('/harness/managed/v1/owner/employees', {
    name: 'Alex', team: '', status: 'active', images: false, key_id: 1, version: 0
  }, { headers: { 'X-Harness-Owner': '22' } })
  expect(wrapper.get('#employee-person-a').text()).toContain(en.noDevices)
  await button(en.addEmployee).trigger('click')
  expect(wrapper.get('#harness-employee-form select').text()).not.toContain('Pool 1')
})

it('says a failed first read in the place of the page, and reads again when asked', async () => {
  api.get.mockRejectedValueOnce(new Error('offline'))
  await render()
  expect(wrapper.get('[role=alert]').text()).toContain(en.loadFailed)
  expect(wrapper.find('[data-testid=harness-add-employee]').exists()).toBe(false)
  await wrapper.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(wrapper.find('[role=alert]').exists()).toBe(false)
  expect(mode()).toBe('personal')
})

it('shows the approvals of one person and gives the way back to everybody', async () => {
  snapshot.employees = [employee('person-a', 'Alex', 1), employee('person-b', 'Blair', 2)]
  inbox.requests = [request, { ...request, id: 'other', employee_id: 'person-b', employee_name: 'Blair' }]
  await render()
  await wrapper.get('.roster .request-link').trigger('click')
  expect(wrapper.get('#harness-tab-approvals').attributes('aria-selected')).toBe('true')
  expect(wrapper.findAll('.entry')).toHaveLength(1)
  expect(wrapper.get('.entry').text()).toContain('Alex')
  await wrapper.get('button[aria-label="' + enCommon.common.clear + ' Alex"]').trigger('click')
  expect(wrapper.findAll('.entry')).toHaveLength(2)
})

it('offers a working key route without inventing a default group or employee', async () => {
  snapshot.keys = []
  await render()
  expect(wrapper.get('a[href="/keys"]').text()).toBe(en.manageKeys)
  expect(wrapper.text()).toContain(en.noKeys)
  expect(wrapper.text()).not.toContain(en.firstEmployee)
  expect(wrapper.find('table').exists()).toBe(false)
})

it('keeps pending PIN review separate from an invitation and refreshes to team after redemption', async () => {
  const person = employee('person-a', 'Alex', 1)
  snapshot.employees = [person]
  snapshot.requests = [request]
  inbox.requests = [{ ...request, id: 'pin', kind: 'pin_reset', state: 'pending' }]
  await render()
  expect(mode()).toBe('setup')
  await wrapper.get('[data-testid=harness-pending]').trigger('click')
  expect(wrapper.text()).toContain(en.states.invited)
  expect(wrapper.text()).toContain(en.pinReset)
  expect(wrapper.text()).not.toContain(request.matching_code)
  await button(en.review).trigger('click')
  expect(api.reopen).toHaveBeenCalledWith('pin')
  expect(api.post).not.toHaveBeenCalled()
  inbox.requests = [{ ...request, version: 2, state: 'approved' }]
  await nextTick()
  expect(mode()).toBe('setup')
  expect(wrapper.text()).toContain(en.states.approved)
  person.devices.push(computer(person.id, 'test-machine'))
  inbox.requests = [{ ...request, version: 3, state: 'consumed' }]
  inbox.snapshotRevision++
  await flushPromises()
  expect(mode()).toBe('team')
  expect(wrapper.text()).toContain(en.states.consumed)
})

it('filters the fleet, retains revoked history and exposes no resume action for it', async () => {
  const person = employee('person-a', 'Alex', 1)
  person.devices = [{ ...computer(person.id, 'old'), alias: 'Retired', status: 'revoked' }]
  snapshot.employees = [person]
  await render()
  expect(mode()).toBe('inactive')
  await wrapper.get('#harness-tab-employees').trigger('keydown', { key: 'ArrowRight' })
  await nextTick()
  expect(wrapper.get('#harness-tab-computers').attributes('aria-selected')).toBe('true')
  expect(wrapper.text()).toContain(en.revokedHidden)
  await wrapper.get('.filters input[type=checkbox]').setValue(true)
  await wrapper.get('.filters input[type=text]').setValue('retired')
  expect(wrapper.text()).toContain('Retired')
  const names = wrapper.get('.computer').findAll('button').map(b => b.attributes('aria-label'))
  expect(names).toEqual([en.rename])
})

it('pauses only selected active employees, stops at a revision conflict and reports partial completion', async () => {
  snapshot.employees = [employee('a', 'Alex', 1), employee('b', 'Blair', 2), employee('c', 'Casey', 3)]
  await render()
  await wrapper.get('thead input').setValue(true)
  api.post.mockResolvedValueOnce({ data: { ok: true } }).mockRejectedValueOnce({ status: 409 })
  await button('Pause selected').trigger('click')
  expect(api.post).not.toHaveBeenCalled()
  await wrapper.get('[role=dialog] [data-testid=harness-batch-apply]').trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(2)
  expect(api.post.mock.calls[0]).toEqual(['/harness/managed/v1/owner/employee-status/a',
    { status: 'paused', version: 2 }, { headers: { 'X-Harness-Owner': '22' } }])
  expect(wrapper.text()).toContain('1 of 3')
  expect(wrapper.find('[role=dialog]').exists()).toBe(false)
})

it('distinguishes device pause from employee pause and binds the selected device revision', async () => {
  const person = employee('person-a', 'Alex', 1)
  person.devices = [computer(person.id, 'first'), computer(person.id, 'second')]
  snapshot.employees = [person]
  await render()
  await wrapper.get('#harness-tab-computers').trigger('click')
  const controls = wrapper.findAll('.computer')[1].findAll('button')
  await controls.find(b => b.attributes('aria-label') === en.pause)!.trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith('/harness/managed/v1/owner/devices/second',
    { alias: 'Laptop', status: 'paused', version: 3 }, { headers: { 'X-Harness-Owner': '22' } })
})

it('retains activity for a removed person without offering a restore or revealing the full ID', async () => {
  snapshot.audit = [{ employee_id: 'retired-person-12345678', device_id: '', action: 'employee.deleted', at: now }]
  await render()
  expect(mode()).toBe('history')
  expect(wrapper.text()).toContain(en.actions.employee_deleted)
  expect(wrapper.text()).toContain('12345678')
  expect(wrapper.text()).not.toContain('retired-person-')
  expect(wrapper.text()).not.toContain(en.resume)
})

it('keeps image permission out of new assignments when the server omits image support', async () => {
  api.get.mockResolvedValueOnce({ data: { ...capabilities, features: { ...capabilities.features, images: false } } })
  await render()
  await button(en.firstEmployee).trigger('click')
  expect(wrapper.get('[role=dialog]').text()).not.toContain(en.allowImages)
  expect(wrapper.get('select').text()).toContain('Creative')
})

it('filters approval deep links by employee identity even with identical names', async () => {
  snapshot.employees = [employee('person-a', 'Alex', 1), employee('person-b', 'Alex', 2)]
  snapshot.requests = [request, { ...request, id: 'another', employee_id: 'person-b', alias: 'Other laptop' }]
  await render()
  await wrapper.findAll('.request-link')[0].trigger('click')
  expect(wrapper.findAll('.entry')).toHaveLength(1)
  expect(wrapper.text()).not.toContain('Other laptop')
  await wrapper.get('[data-testid=harness-pending]').trigger('click')
  expect(wrapper.findAll('.entry')).toHaveLength(2)
})

it('does not reattach an old owner snapshot after the next account has loaded', async () => {
  let finish!: (result: unknown) => void
  api.get.mockResolvedValueOnce({ data: capabilities })
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await render()
  const signal = api.get.mock.calls[1][1].signal as AbortSignal
  snapshot.employees = [employee('b', 'Blair', 2)]
  auth.harnessOwnerId = 33
  await flushPromises()
  expect(signal.aborted).toBe(true)
  finish({ data: { ...snapshot, employees: [employee('a', 'Alex', 1)] } })
  await flushPromises()
  expect(wrapper.text()).toContain('Blair')
  expect(wrapper.text()).not.toContain('Alex')
})

it('discards a late invitation, draft, search and employee rows across accounts', async () => {
  snapshot.employees = [employee('person-a', 'Alex', 1)]
  await render()
  let finish!: (reply: unknown) => void
  api.post.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await wrapper.get('.filters input[type=text]').setValue('Alex')
  await button(en.pairDevice).trigger('click')
  auth.harnessOwnerId = null
  await nextTick()
  expect(wrapper.find('[data-testid=harness-page]').exists()).toBe(false)
  snapshot.employees = [employee('person-b', 'Blair', 2)]
  auth.harnessOwnerId = 33
  finish({ data: { request_id: 'other', invitation: 'fixture-invite' } })
  await flushPromises()
  expect(wrapper.text()).toContain('Blair')
  expect(wrapper.html()).not.toContain('Alex')
  expect(wrapper.html()).not.toContain('fixture-invite')
  expect(wrapper.find('[role=dialog]').exists()).toBe(false)
  expect(api.get.mock.calls.at(-1)?.[1].headers).toEqual({ 'X-Harness-Owner': '33' })
})

it('does not read owner state when negotiated capabilities exclude the inbox', async () => {
  api.get.mockResolvedValueOnce({ data: { ...capabilities, features: { ...capabilities.features, owner_inbox: false } } })
  await render()
  expect(auth.harnessOwnerId).toBeNull()
  expect(api.get).toHaveBeenCalledTimes(1)
  expect(wrapper.text()).toBe('')
})

it('keeps a failed refresh visibly stale and disables writes instead of showing an empty workspace', async () => {
  snapshot.employees = [employee('person-a', 'Alex', 1)]
  await render()
  api.get.mockRejectedValueOnce(new Error('not for display'))
  await wrapper.get('[data-testid=refresh-button]').trigger('click')
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toBe(en.stale)
  expect(wrapper.text()).toContain('Alex')
  expect(button(en.pairDevice).attributes('disabled')).toBeDefined()
  expect(wrapper.text()).not.toContain('not for display')
})
