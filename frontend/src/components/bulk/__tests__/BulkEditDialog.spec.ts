import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useBulkList } from '@/composables/useBulkList'
import { currencyRate } from '@/utils/currency'
import type { Group } from '@/types'
import BulkEditDialog from '../BulkEditDialog.vue'
import type { BulkField, BulkValues } from '../bulkFields'

const store = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => store }))
vi.mock('@/stores', () => ({ useAuthStore: () => ({ isSimpleMode: false }) }))
vi.mock('vue-i18n', async (original) => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, params?: object) => params ? `${key} ${JSON.stringify(params)}` : key })
}))

interface Row { id: number; name: string }
const groups = [{ id: 7, name: 'Seven', platform: 'openai' }, { id: 8, name: 'Eight', platform: 'openai' }] as Group[]

const fields: BulkField[] = [
  { key: 'status', kind: 'select', label: 'Status', initial: 'off', options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
  { key: 'limit', kind: 'number', integer: true, min: 0, label: 'Limit' },
  { key: 'rate', kind: 'number', above: 0, label: 'Rate' },
  { key: 'week', kind: 'money', above: 0, none: 'No limit', label: 'Week' },
  { key: 'until', kind: 'moment', none: 'Never', label: 'Until' },
  { key: 'groups', kind: 'groups', groups, label: 'Groups' },
  { key: 'open', kind: 'switch', initial: true, label: 'Open' }
]

function setup(update = vi.fn(async (_row: Row, _values: BulkValues) => {}), extra: Record<string, unknown> = {}) {
  const rows = ref<Row[]>([{ id: 1, name: 'One' }, { id: 2, name: 'Two' }])
  const reload = vi.fn()
  let list!: ReturnType<typeof useBulkList<Row>>
  const closed = vi.fn()
  const Host = defineComponent(() => {
    list = useBulkList<Row>({ rows, getId: ({ id }) => id, getName: ({ name }) => name, reload })
    list.setIds([1, 2])
    return () => h(BulkEditDialog as any, { show: true, title: 'Edit', list, fields, update, onClose: closed, ...extra })
  })
  const wrapper = mount(Host, { global: { stubs: { Teleport: true, Transition: false, GroupBadge: { props: ['name'], template: '<span>{{ name }}</span>' } } } })
  const tick = (key: string) => wrapper.get(`[data-test="enable-${key}"]`).setValue(true)
  const submit = async () => { await wrapper.get('form').trigger('submit'); await flushPromises() }
  return { wrapper, update, reload, closed, tick, submit, list: () => list }
}

describe('BulkEditDialog', () => {
  beforeEach(() => { vi.clearAllMocks(); currencyRate.value = { cnyPerUsd: 1 } as any })

  it('sends only what is ticked, and cannot apply before anything is', async () => {
    const { wrapper, update, tick, submit, closed, reload } = setup()
    const apply = wrapper.get('[data-test="bulk-submit"]')
    expect(apply.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-test="limit-input"]').exists()).toBe(false)
    await tick('limit')
    await wrapper.get('[data-test="limit-input"]').setValue('0')
    await tick('open')
    expect(apply.text()).toBe('bulk.apply {"count":2}')
    await submit()
    expect(update.mock.calls.map(([row, values]) => [row.id, values])).toEqual([[1, { limit: 0, open: true }], [2, { limit: 0, open: true }]])
    expect(reload).toHaveBeenCalledOnce()
    expect(closed).toHaveBeenCalledOnce()
    expect(store.showSuccess).toHaveBeenCalledWith('bulk.done {"count":2}')
  })

  it.each([
    ['limit', '1.5'], ['limit', '-1'], ['limit', ''], ['rate', '0'], ['week', '0']
  ])('refuses %s = "%s" and sends nothing', async (key, value) => {
    const { wrapper, update, tick, submit } = setup()
    await tick(key)
    await wrapper.get(`[data-test="${key}-input"]`).setValue(value)
    // An empty field is only a mistake once the reader tries to apply it.
    expect(wrapper.find('[data-test="bulk-problem"]').exists()).toBe(value !== '')
    await submit()
    expect(wrapper.get('[data-test="bulk-problem"]').text()).toContain('bulk.problems.number')
    expect(update).not.toHaveBeenCalled()
  })

  it('takes a value away with null and reads a moment as Unix seconds', async () => {
    const first = setup()
    await first.tick('week')
    await first.wrapper.get('[data-test="week-none"]').setValue(true)
    await first.tick('until')
    await first.wrapper.get('[data-test="until-input"]').setValue('2027-01-02T03:04')
    await first.submit()
    expect(first.update.mock.calls[0][1]).toEqual({ week: null, until: Math.floor(new Date(2027, 0, 2, 3, 4).getTime() / 1000) })
  })

  it('adds, removes or replaces groups; only replacing may name none', async () => {
    const { wrapper, update, tick, submit } = setup()
    await tick('groups')
    await submit()
    expect(update).not.toHaveBeenCalled()
    await wrapper.get('[data-test="groups-replace"]').trigger('click')
    // Taking every group away is asked for once more.
    await submit()
    expect(update).not.toHaveBeenCalled()
    const question = wrapper.getComponent({ name: 'ActionDialog' }).props('request') as any
    question.finish('')
    await flushPromises()
    expect(update.mock.calls[0][1]).toEqual({ groups: { mode: 'replace', ids: [] } })
  })

  it('never takes an empty text or the first of several options for a choice', async () => {
    const own: BulkField[] = [
      { key: 'notes', kind: 'text', none: 'Leave empty', label: 'Notes' },
      { key: 'plan', kind: 'select', label: 'Plan', options: [{ value: 1, label: 'One' }] }
    ]
    const { wrapper, update, tick, submit } = setup(undefined, { fields: own })
    await tick('notes')
    await submit()
    expect(wrapper.get('[data-test="bulk-problem"]').text()).toContain('bulk.problems.text')
    await wrapper.get('[data-test="notes-none"]').setValue(true)
    await tick('plan')
    await submit()
    expect(wrapper.get('[data-test="bulk-problem"]').text()).toContain('bulk.problems.select')
    expect(update).not.toHaveBeenCalled()
    await wrapper.get('[data-test="enable-plan"]').setValue(false)
    await submit()
    expect(update.mock.calls[0][1]).toEqual({ notes: '' })
  })

  it('stays open with the rows that failed, says why, and repeats only those', async () => {
    const update = vi.fn(async (row: Row, _values: BulkValues) => { if (row.id === 2 && update.mock.calls.length <= 2) throw { message: 'Refused' } })
    const { wrapper, tick, submit, closed, list } = setup(update)
    await tick('open')
    await submit()
    expect(closed).not.toHaveBeenCalled()
    expect(list().ids).toEqual([2])
    expect(wrapper.get('[data-test="bulk-failures"]').text()).toContain('Two: Refused')
    expect(store.showError).toHaveBeenCalledWith('bulk.partial {"success":1,"failed":1,"reason":"Refused"}')
    await submit()
    expect(update.mock.calls.map(([row]) => row.id)).toEqual([1, 2, 2])
    expect(closed).toHaveBeenCalledOnce()
  })

  it('is a plain form when nothing can be left out, says the total, and asks before it takes', async () => {
    const plain: BulkField[] = [
      { key: 'way', kind: 'choice', always: true, label: 'Way', options: [{ value: 'add', label: 'Add' }, { value: 'take', label: 'Take' }] },
      { key: 'amount', kind: 'money', always: true, above: 0, label: 'Amount' }
    ]
    const { wrapper, update, submit } = setup(undefined, {
      fields: plain,
      summary: (values: BulkValues, count: number) => `${count} × ${values.amount}`,
      question: (values: BulkValues) => values.way === 'take' ? { title: 'Take', message: 'Gone', confirmText: 'Take' } : undefined
    })
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="bulk-summary"]').exists()).toBe(false)
    await wrapper.get('[data-test="amount-input"]').setValue('5')
    expect(wrapper.get('[data-test="bulk-summary"]').text()).toBe('2 × 5')
    await wrapper.get('[data-test="way-take"]').trigger('click')
    await submit()
    expect(update).not.toHaveBeenCalled()
    const question = wrapper.getComponent({ name: 'ActionDialog' }).props('request') as any
    question.finish('')
    await flushPromises()
    expect(update.mock.calls.map(([, values]) => values)).toEqual([{ way: 'take', amount: 5 }, { way: 'take', amount: 5 }])
  })

  it('asks the page about values that depend on each other', async () => {
    const { wrapper, update, tick, submit } = setup(undefined, { check: () => 'The end is before the start' })
    await tick('open')
    await submit()
    expect(wrapper.get('[data-test="bulk-problem"]').text()).toBe('The end is before the start')
    expect(update).not.toHaveBeenCalled()
  })
})
