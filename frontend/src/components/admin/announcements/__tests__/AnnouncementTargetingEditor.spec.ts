import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnnouncementTargeting } from '@/types'
import AnnouncementTargetingEditor from '../AnnouncementTargetingEditor.vue'
import UserPicker from '../UserPicker.vue'
import { CONDITION_TYPES, newCondition, readDomains, targetingForUsers, targetingProblem } from '../targeting'

const api = vi.hoisted(() => ({ previewReach: vi.fn(), list: vi.fn(), getById: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { announcements: { previewReach: api.previewReach }, users: { list: api.list, getById: api.getById } } }))
vi.mock('@/stores', () => ({ useAuthStore: () => ({ isSimpleMode: false }) }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, params?: object) => params ? `${key} ${JSON.stringify(params)}` : key })
}))

const account = (id: number) => ({ id, email: `u${id}@example.com`, username: '' })
const page = (...items: object[]) => ({ items, total: items.length })
const only = (condition: object) => ({ any_of: [{ all_of: [condition] }] }) as AnnouncementTargeting

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  api.previewReach.mockResolvedValue({ matched: 2, total: 9 })
  api.getById.mockImplementation(async (id: number) => account(id))
})
afterEach(() => { vi.useRealTimers() })

describe('targeting rules', () => {
  it('starts every condition as something that can be completed', () => {
    for (const type of CONDITION_TYPES) {
      const problem = targetingProblem(only(newCondition(type)))
      expect(['', 'noUser', 'noPackage', 'noDomain']).toContain(problem)
    }
  })

  it('names what is missing', () => {
    expect(targetingProblem({ any_of: [] })).toBe('')
    expect(targetingProblem({ any_of: [{ all_of: [] }] })).toBe('noCondition')
    expect(targetingProblem(targetingForUsers([]))).toBe('noUser')
    expect(targetingProblem(targetingForUsers([1]))).toBe('')
    expect(targetingProblem(targetingForUsers(Array.from({ length: 1001 }, (_, index) => index + 1)))).toBe('tooManyUsers')
    expect(targetingProblem(only({ type: 'unused_days', operator: 'gte', value: 1.5 }))).toBe('days')
    expect(readDomains('@Example.com, example.org  example.com')).toEqual(['example.com', 'example.org'])
  })
})

describe('AnnouncementTargetingEditor', () => {
  it('counts whom complete rules reach, and never asks about incomplete ones', async () => {
    const wrapper = mount(AnnouncementTargetingEditor, { props: { modelValue: targetingForUsers([]), groups: [] }, global: { stubs: { UserPicker: true } } })
    await vi.advanceTimersByTimeAsync(500)
    expect(api.previewReach).not.toHaveBeenCalled()
    expect(wrapper.get('[data-test="targeting-reach"]').text()).toBe('bulk.audience.problems.noUser')
    await wrapper.setProps({ modelValue: targetingForUsers([1, 2]) })
    await vi.advanceTimersByTimeAsync(500)
    expect(api.previewReach).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-test="targeting-reach"]').text()).toContain('"matched":2')
    wrapper.unmount()
  })

  it('keeps a domain as it is typed while the reach is counted', async () => {
    const modelValue = only({ type: 'email_domain', operator: 'in', values: [] })
    const wrapper = mount(AnnouncementTargetingEditor, { props: { modelValue, groups: [], 'onUpdate:modelValue': (value: AnnouncementTargeting) => { void wrapper.setProps({ modelValue: value }) } } })
    const field = wrapper.get<HTMLInputElement>('input[placeholder="example.com"]')
    await field.setValue('example.com, ')
    await vi.advanceTimersByTimeAsync(600)
    expect(api.previewReach).toHaveBeenCalled()
    expect(field.element.value).toBe('example.com, ')
    expect(wrapper.props('modelValue')).toEqual(only({ type: 'email_domain', operator: 'in', values: ['example.com'] }))
    wrapper.unmount()
  })

  it('presses neither audience while none is chosen', () => {
    const wrapper = mount(AnnouncementTargetingEditor, { props: { modelValue: undefined, groups: [] } })
    expect(wrapper.findAll('[data-targeting-mode]').map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'false'])
    wrapper.unmount()
  })

  it('never widens a targeted announcement to everyone by taking its only group away', async () => {
    const one = targetingForUsers([1])
    const wrapper = mount(AnnouncementTargetingEditor, { props: { modelValue: one, groups: [] }, global: { stubs: { UserPicker: true } } })
    expect(wrapper.find('.ag-title-mark').exists()).toBe(false)
    await wrapper.setProps({ modelValue: { any_of: [...one.any_of!, ...one.any_of!] } })
    expect(wrapper.findAll('.ag-title-mark')).toHaveLength(2)
    await wrapper.findAll('.ag-title-mark')[0].trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[one]])
    wrapper.unmount()
  })

  it('warns about what is missing only after the reader tried to save', async () => {
    const wrapper = mount(AnnouncementTargetingEditor, { props: { modelValue: targetingForUsers([]), groups: [] }, global: { stubs: { UserPicker: true } } })
    expect(wrapper.find('.badge-warning').exists()).toBe(false)
    await wrapper.setProps({ tried: true })
    expect(wrapper.get('.badge-warning').text()).toBe('bulk.audience.problems.noUser')
    wrapper.unmount()
  })

  it('keeps the packages of the other conditions when one line is taken away', async () => {
    const modelValue = { any_of: [{ all_of: [
      { type: 'subscription', operator: 'in', group_ids: [1] },
      { type: 'subscription', operator: 'not_in', group_ids: [2] }
    ] }] } as AnnouncementTargeting
    const wrapper = mount(AnnouncementTargetingEditor, { props: { modelValue, groups: [] } })
    await wrapper.findAll('.targeting-line .targeting-remove')[0].trigger('click')
    await vi.advanceTimersByTimeAsync(50)
    expect(wrapper.emitted('update:modelValue')).toEqual([[{ any_of: [{ all_of: [{ type: 'subscription', operator: 'not_in', group_ids: [2] }] }] }]])
    wrapper.unmount()
  })
})

describe('UserPicker', () => {
  const pick = (modelValue: number[] = []) => {
    const wrapper = mount(UserPicker, { props: { modelValue, 'onUpdate:modelValue': (ids: number[]) => { void wrapper.setProps({ modelValue: ids }) } } })
    return wrapper
  }

  it('shows a saved choice by name and lets it go', async () => {
    const wrapper = pick([4])
    await flushPromises()
    expect(wrapper.text()).toContain('u4@example.com')
    await wrapper.get('input[type="checkbox"]').setValue(false)
    expect(wrapper.props('modelValue')).toEqual([])
    wrapper.unmount()
  })

  it('finds by search and ticks', async () => {
    api.list.mockResolvedValue(page(account(5), account(6)))
    const wrapper = pick([4])
    await wrapper.get('input[type="text"]').setValue('example')
    await vi.advanceTimersByTimeAsync(400)
    expect(api.list).toHaveBeenCalledWith(1, 20, { search: 'example', include_subscriptions: false })
    await wrapper.findAll('input[type="checkbox"]')[1].setValue(true)
    expect(wrapper.props('modelValue')).toEqual([4, 5])
    wrapper.unmount()
  })

  it('adds pasted addresses that match exactly and names the others', async () => {
    api.list.mockImplementation(async (_page: number, _size: number, { search }: { search: string }) =>
      page(...[account(1), account(11)].filter(({ email }) => email.includes(search.split('@')[0]))))
    const wrapper = pick()
    await wrapper.get('input[type="text"]').setValue('U1@example.com; u2@example.com')
    await wrapper.get('[data-test="add-addresses"]').trigger('click')
    await flushPromises()
    expect(wrapper.props('modelValue')).toEqual([1])
    expect(wrapper.get('[role="alert"]').text()).toContain('u2@example.com')
    wrapper.unmount()
  })
})
