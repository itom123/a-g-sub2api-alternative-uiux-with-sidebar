import { describe, beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import type { AdminUser } from '@/types'
import Select from '@/components/common/Select.vue'
import UserDesktopDevicesModal from '../UserDesktopDevicesModal.vue'

const { get, save, run } = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), run: vi.fn() }))
vi.mock('@/components/auth/TotpStepUpDialog.vue', () => ({ default: { template: '<span />' } }))
vi.mock('@/api/admin/desktopDevices', () => ({ getDesktopPolicy: get, setDesktopPolicy: save }))
vi.mock('@/composables/useStepUp', () => ({ useStepUp: () => ({ run }), isStepUpCancelled: (e: unknown) => e === 'cancelled' }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (s: string) => s }) }))
vi.mock('@/utils/format', () => ({ formatDateTimeToMinute: (value: string) => value }))

const user = { id: 9, email: 'person@example.test' } as AdminUser
const a = 'a'.repeat(32)
const b = 'b'.repeat(32)
const policy = () => ({
  managed: true, revision: 4, user_id: 9,
  devices: [
    { device_id: a, key_ids: [51], note: 'Desk', last_login: '2026-12-12T00:00:00Z' },
    { device_id: b, key_ids: [33], note: 'Lab', last_login: '2026-12-12T00:00:00Z' }
  ],
  keys: [
    { group: 'One', group_id: 1, id: 33, name: 'A' },
    { group: 'One', group_id: 1, id: 41, name: 'B' },
    { group: 'Two', group_id: 2, id: 51, name: 'C' }
  ]
})
const open = async () => {
  const w = mount(UserDesktopDevicesModal, {
    props: { user },
    global: { stubs: {
      BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
      TotpStepUpDialog: true
    } }
  })
  await flushPromises()
  return w
}
const action = (id: string) => '[data-testid="' + id + '"]'
/** The list that carries a hook: what it holds, whether it is locked, and choosing in it. */
const pick = (w: Awaited<ReturnType<typeof open>>, hook: string) => {
  const list = w.findAllComponents(Select).find(item => item.element.matches(hook))
  if (!list) throw new Error(`no list ${hook}`)
  return {
    value: list.props('modelValue'),
    disabled: list.props('disabled'),
    choose: async (value: string | number) => {
      list.vm.$emit('update:modelValue', value)
      list.vm.$emit('change', value, null)
      await flushPromises()
    }
  }
}
describe('supervisor device access', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    run.mockImplementation(task => task())
    get.mockResolvedValue(policy())
  })
  it('shows one selector per group, isolates devices and confirms a versioned edit through step-up', async () => {
    const w = await open()
    expect(get).toHaveBeenCalledWith(9)
    expect(w.findAll('[data-group]')).toHaveLength(2)
    expect(pick(w, '[data-group="2"]').value).toBe(51)
    await pick(w, action('device')).choose(b)
    expect(pick(w, '[data-group="2"]').value).toBe(0)
    expect(pick(w, '[data-group="1"]').value).toBe(33)
    await pick(w, '[data-group="1"]').choose(41)
    expect(pick(w, action('device')).disabled).toBe(true)
    await w.get(action('review')).trigger('click')
    expect(w.text()).toContain('desktop.change')
    expect(save).not.toHaveBeenCalled()
    const updated = policy()
    updated.devices[1].key_ids = [41]
    updated.revision++
    save.mockResolvedValueOnce(updated)
    await w.get(action('confirm')).trigger('click')
    await flushPromises()
    expect(run).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledWith(9, { managed: true, revision: 4, key_ids: [41], device_id: b })
    expect(w.text()).toContain('desktop.success')
    expect(w.get<HTMLButtonElement>(action('review')).element.disabled).toBe(true)
  })
  it('surfaces obsolete references without trapping the operator or submitting them', async () => {
    const stale = policy()
    stale.devices[0].key_ids.push(211)
    get.mockResolvedValueOnce(stale)
    const w = await open()
    expect(w.text()).toContain('#211')
    expect(pick(w, action('device')).disabled).toBe(false)
    await w.get(action('review')).trigger('click')
    save.mockRejectedValueOnce({ status: 409 })
    await w.get(action('confirm')).trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledWith(9, { managed: true, revision: 4, key_ids: [51], device_id: a })
    expect(w.text()).toContain('desktop.conflict')
    expect(w.get<HTMLButtonElement>(action('review')).element.disabled).toBe(true)
    await w.get(action('reload')).trigger('click')
    await flushPromises()
    expect(w.text()).not.toContain('desktop.conflict')
    expect(w.text()).not.toContain('#211')
  })
  it('prevents a cancelled challenge from disabling management and explains account-wide impact', async () => {
    const w = await open()
    await w.get(action('managed')).trigger('click')
    await w.get(action('review')).trigger('click')
    expect(w.text()).toContain('desktop.disable')
    run.mockRejectedValueOnce('cancelled')
    await w.get(action('confirm')).trigger('click')
    await flushPromises()
    expect(save).not.toHaveBeenCalled()
    expect(w.text()).not.toContain('desktop.success')
    expect(w.get<HTMLButtonElement>(action('review')).element.disabled).toBe(false)
  })
  it('allows denying new devices before first sign-in, with an explicit account-wide warning', async () => {
    get.mockResolvedValueOnce({ ...policy(), managed: false, devices: [] })
    const w = await open()
    expect(w.text()).toContain('desktop.empty')
    await w.get(action('managed')).trigger('click')
    await w.get(action('review')).trigger('click')
    expect(w.text()).toContain('desktop.enable')
    save.mockResolvedValueOnce({ ...policy(), devices: [] })
    await w.get(action('confirm')).trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledWith(9, { managed: true, revision: 4, device_id: '', key_ids: [] })
  })
  it('does not display a response for a different user or backend details', async () => {
    get.mockResolvedValueOnce({ ...policy(), user_id: 8 })
    const w = await open()
    expect(w.text()).toContain('desktop.loadFailed')
    expect(w.text()).not.toContain(a)
    get.mockRejectedValueOnce(new Error('private diagnostic'))
    await w.get(action('reload')).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('desktop.loadFailed')
    expect(w.text()).not.toContain('private diagnostic')
    expect(w.find(action('review')).exists()).toBe(false)
    await w.get(action('reload')).trigger('click')
    await flushPromises()
    expect(w.text()).not.toContain('desktop.loadFailed')
    expect(w.findAll('[data-group]')).toHaveLength(2)
  })
})
