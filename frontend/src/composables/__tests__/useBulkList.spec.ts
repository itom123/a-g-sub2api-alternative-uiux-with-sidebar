import { flushPromises } from '@vue/test-utils'
import { effectScope, nextTick, reactive, ref, type EffectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBulkList, type BulkListOptions } from '../useBulkList'

const store = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => store }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: object) => params ? `${key} ${JSON.stringify(params)}` : key }) }))

interface Row { id: number; name: string }
const row = (id: number): Row => ({ id, name: `Row ${id}` })

describe('useBulkList', () => {
  let scope: EffectScope
  const rows = ref<Row[]>([])
  const make = (options: Partial<BulkListOptions<Row, number>> = {}) =>
    scope.run(() => useBulkList<Row>({ rows, getId: ({ id }) => id, getName: ({ name }) => name, reload: vi.fn(), ...options }))!

  beforeEach(() => { vi.clearAllMocks(); scope = effectScope(); rows.value = [row(1), row(2)] })
  afterEach(() => scope.stop())

  it('remembers rows of other pages and reads their newer state', async () => {
    const list = make()
    list.setIds([1, 99])
    expect(list.ids).toEqual([1])
    rows.value = [row(3)]
    await nextTick()
    list.setIds([1, 3])
    expect(list.rows.map(({ name }) => name)).toEqual(['Row 1', 'Row 3'])
    rows.value = [{ id: 1, name: 'Renamed' }]
    await nextTick()
    expect(list.rows[0].name).toBe('Renamed')
  })

  it('lets the selection go when the filters change', async () => {
    const filter = ref('')
    const list = make({ scope: () => ({ status: filter.value }) })
    list.setIds([1])
    filter.value = 'active'
    await nextTick()
    expect(list.count).toBe(0)
  })

  it('drops old rows that were ticked before the filtered ones arrived', async () => {
    const filter = ref('')
    const list = make({ scope: () => filter.value, fetchPage: vi.fn(), total: () => 150 })
    filter.value = 'x'
    await nextTick()
    list.setIds([1, 2])
    // The total still belongs to the old filters.
    expect(list.selectable).toBe(0)
    rows.value = [row(2), row(3)]
    await nextTick()
    expect(list.ids).toEqual([2])
    expect(list.selectable).toBe(150)
  })

  it('refuses to choose a part of a list that is too long', async () => {
    const list = make({ fetchPage: async () => ({ items: [row(1)], total: 2001 }), total: () => 2001 })
    await list.selectAll()
    expect(list.count).toBe(0)
    expect(store.showError).toHaveBeenCalledWith('bulk.tooMany {"count":2000}')
  })

  it('drops a row that vanished only where paging clears the selection', async () => {
    const keeps = make()
    const drops = make({ dropMissing: true })
    keeps.setIds([1, 2])
    drops.setIds([1, 2])
    rows.value = [row(2)]
    await nextTick()
    expect(keeps.ids).toEqual([1, 2])
    expect(drops.ids).toEqual([2])
  })

  it('chooses every row of the filtered list, and nothing when the filters change meanwhile', async () => {
    const all = Array.from({ length: 150 }, (_, index) => row(index + 1))
    const filter = ref('')
    let hold: (() => void) | undefined
    const fetchPage = vi.fn(async (page: number, size: number) => {
      if (filter.value) await new Promise<void>((resolve) => { hold = resolve })
      return { items: all.slice((page - 1) * size, page * size), total: all.length }
    })
    const list = make({ scope: () => filter.value, fetchPage, total: () => all.length })
    expect(list.selectable).toBe(150)
    await list.selectAll()
    expect(list.count).toBe(150)
    expect(list.selectable).toBe(0)

    filter.value = 'a'
    await nextTick()
    const running = list.selectAll()
    filter.value = 'b'
    await nextTick()
    hold?.()
    await running
    expect(list.count).toBe(0)
    expect(list.selectingAll).toBe(false)
  })

  it('keeps the failed rows chosen, reads the list again and goes back from an emptied page', async () => {
    const pagination = reactive({ page: 2 })
    const reload = vi.fn(async () => { rows.value = pagination.page === 1 ? [row(5)] : [] })
    const list = make({ pagination, reload })
    list.setIds([1, 2])
    list.report(await list.run(list.rows, ({ id }) => id === 1 ? Promise.resolve() : Promise.reject({ message: 'refused' })))
    expect(list.ids).toEqual([2])
    expect(pagination.page).toBe(1)
    expect(reload).toHaveBeenCalledTimes(2)
    expect(store.showError).toHaveBeenCalledWith('bulk.partial {"success":1,"failed":1,"reason":"refused"}')
    expect(store.showSuccess).not.toHaveBeenCalled()
  })

  it('does nothing before the reader agrees, and never runs twice at once', async () => {
    const list = make()
    list.setIds([1, 2])
    const task = vi.fn(() => new Promise<void>(() => {}))
    const act = list.act({ title: 'Delete', verb: 'Delete', message: 'Gone', rows: list.rows, danger: true }, task)
    expect(list.pendingAction?.subject).toBe('Row 1 · Row 2')
    expect(task).not.toHaveBeenCalled()
    list.pendingAction!.finish(null)
    await act
    expect(task).not.toHaveBeenCalled()

    void list.act({ title: 'Delete', verb: 'Delete', message: 'Gone', rows: list.rows }, task)
    list.pendingAction!.finish('')
    await flushPromises()
    expect(list.running).toBe(true)
    expect(await list.run(list.rows, task)).toEqual({ succeededIds: [], failures: [] })
    expect(task).toHaveBeenCalledTimes(2)
  })
})
