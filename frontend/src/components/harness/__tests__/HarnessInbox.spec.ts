import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import HarnessInbox from '../HarnessInbox.vue'
import { useHarnessStore } from '@/stores/harness'

const mock = vi.hoisted(() => ({ account: {} as { user?: { id: number }; harnessOwnerId: number | null; clearHarnessOwner: () => void }, caps: vi.fn(), inbox: vi.fn(), decide: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mock.account }))
vi.mock('@/api/harness', () => ({ getHarnessCapabilities: mock.caps, getHarnessInbox: mock.inbox, decideHarnessRequest: mock.decide }))
vi.mock('@/composables/useStepUp', () => ({ useStepUp: () => ({ run: (fn: () => unknown) => fn() }), isStepUpCancelled: () => false }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key, locale: 'en' }) }))
const pending = { id: 'fixture-request', employee_id: 'fixture-employee', employee_name: 'Fixture employee', device_id: 'fixture-device', kind: 'pairing', state: 'pending', matching_code: 'ABCD-EFGH', alias: 'Travel laptop', hostname: 'fixture-pc', os: 'windows', expires_at: '2026-12-14T12:00:00Z', version: 2 }
let server = { ...pending }
const mounted: VueWrapper[] = []
function render() {
 const pinia = createPinia()
 const wrapper = mount(HarnessInbox, { global: { plugins: [pinia], stubs: { BaseDialog: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' }, TotpStepUpDialog: true } } })
 mounted.push(wrapper); return { wrapper, store: useHarnessStore(pinia) }
}
beforeEach(() => {
 vi.resetAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); server = { ...pending }
 mock.account = reactive({ user: { id: 1 }, harnessOwnerId: 1 as number | null, clearHarnessOwner: () => { mock.account.harnessOwnerId = null } })
 mock.caps.mockResolvedValue({ enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8, approval_poll_seconds: 5 })
 mock.inbox.mockImplementation(async () => ({ requests: [{ ...server }], server_time: '2026-12-14T00:00:00Z' }))
 mock.decide.mockImplementation(async () => { server = { ...server, state: 'approved', version: 3 }; return { ...server } })
})
afterEach(() => { for (const wrapper of mounted.splice(0)) wrapper.unmount(); vi.useRealTimers() })
describe('Harness approval in independent owner browsers', () => {
 it('hides the pending decision immediately when private owner access is lost', async () => {
  mock.account.harnessOwnerId = null
  const a = render(); await flushPromises()
  expect(mock.caps).not.toHaveBeenCalled()
  mock.account.harnessOwnerId = 1
  await flushPromises()
  expect(a.wrapper.text()).toContain(pending.matching_code)
  mock.account.harnessOwnerId = null
  await nextTick()
  expect(a.wrapper.text()).not.toContain(pending.matching_code)
  expect(a.store.requests).toEqual([])
  expect(mock.decide).not.toHaveBeenCalled()
 })
 it('converges to approval then one consumed success in both sessions', async () => {
  const a = render(), b = render(); await flushPromises()
  expect(a.wrapper.text()).toContain('ABCD-EFGH'); expect(b.wrapper.text()).toContain('ABCD-EFGH')
  await a.wrapper.get('[data-testid=harness-approve]').trigger('click'); await flushPromises()
  expect(mock.decide).toHaveBeenCalledWith(1, expect.objectContaining({ id: pending.id, version: 2 }), 'approve')
  await b.store.refresh(); await nextTick()
  expect(b.wrapper.find('[data-testid=harness-approve]').exists()).toBe(false)
  server = { ...server, state: 'consumed', version: 4 }
  await Promise.all([a.store.refresh(), b.store.refresh()]); await nextTick()
  expect(a.store.snapshotRevision).toBe(2)
  expect(b.store.snapshotRevision).toBe(2)
  expect(a.wrapper.text()).toContain('harness.states.consumed'); expect(b.wrapper.text()).toContain('harness.states.consumed')
 })
 it('closing a request does not decide it, and later expiry is still shown', async () => {
  const a = render(); await flushPromises()
  await a.wrapper.get('button').trigger('click'); expect(mock.decide).not.toHaveBeenCalled()
  expect(a.wrapper.find('[data-testid=harness-inbox]').exists()).toBe(false)
  server = { ...server, state: 'expired', version: 3 }
  await a.store.refresh(); await nextTick()
  expect(a.wrapper.text()).toContain('harness.states.expired')
  expect(a.wrapper.find('[data-testid=harness-approve]').exists()).toBe(false)
 })
 it('reopens the selected dismissed request after a fresh read, with no automatic decision', async () => {
  const second = { ...pending, id: 'second', device_id: 'second-device', matching_code: 'NEXT-CODE', kind: 'pin_reset' }
  mock.inbox.mockResolvedValue({ requests: [pending, second], server_time: '2026-12-14T00:00:00Z' })
  const a = render(); await flushPromises()
  await a.wrapper.get('button').trigger('click')
  await a.wrapper.get('button').trigger('click')
  expect(a.wrapper.find('[data-testid=harness-inbox]').exists()).toBe(false)
  await a.store.reopen(second.id); await nextTick()
  expect(a.wrapper.text()).toContain('NEXT-CODE')
  expect(a.wrapper.text()).toContain('harness.resetExplanation')
  expect(mock.decide).not.toHaveBeenCalled()
 })
 it('requires a new review when the code changes before approval', async () => {
  const a = render(); await flushPromises()
  server = { ...server, matching_code: 'NEXT-CODE', version: 3 }
  await a.wrapper.get('[data-testid=harness-approve]').trigger('click')
  await flushPromises()
  expect(mock.decide).not.toHaveBeenCalled()
  expect(a.wrapper.text()).toContain('NEXT-CODE')
  expect(a.wrapper.text()).toContain('harness.reviewRequest')
 })
 it('does not decide an expired request even if the state still says pending', async () => {
  const a = render(); await flushPromises()
  mock.inbox.mockResolvedValueOnce({ requests: [pending], server_time: pending.expires_at })
  await a.wrapper.get('[data-testid=harness-approve]').trigger('click')
  await flushPromises()
  expect(mock.decide).not.toHaveBeenCalled()
 })
 it('does not announce every historical terminal request on first load', async () => {
  server = { ...server, state: 'consumed', version: 4 }
  const a = render(); await flushPromises()
  expect(a.wrapper.find('[data-testid=harness-inbox]').exists()).toBe(false)
 })
})
