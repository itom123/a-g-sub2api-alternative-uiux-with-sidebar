import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DataTable from '../DataTable.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}))

const stubDesktopMatchMedia = () => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))
  })
}

const stubMobileMatchMedia = () => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))
  })
}

describe('DataTable', () => {
  it('composes a phone card only for tables whose columns take roles, keeping the labels for screen readers', () => {
    stubMobileMatchMedia()
    const columns = [
      { key: 'name', label: 'Name', mobileRole: 'title' as const },
      { key: 'id', label: 'ID', mobileRole: 'corner' as const },
      { key: 'status', label: 'Status', mobileRole: 'pair' as const },
      { key: 'notes', label: 'Notes' },
    ]
    const wrapper = mount(DataTable, { props: { columns, data: [{ id: 7, name: 'C1', status: 'active', notes: 'n' }], selectable: true } })
    expect(wrapper.find('.data-card-roles').exists()).toBe(true)
    expect(wrapper.get('[data-field="name"]').attributes('data-mobile-role')).toBe('title')
    expect(wrapper.get('[data-field="name"] .data-card-label').classes()).toContain('sr-only')
    expect(wrapper.get('[data-field="status"] .data-card-label').classes()).not.toContain('sr-only')
    expect(wrapper.get('[data-field="notes"]').attributes('data-mobile-role')).toBeUndefined()
    expect(wrapper.get('[data-test="select-row"]').element.parentElement?.getAttribute('data-mobile-role')).toBe('select')

    const plain = mount(DataTable, { props: { columns: [{ key: 'name', label: 'Name' }], data: [{ name: 'C1' }] } })
    expect(plain.find('.data-card-roles').exists()).toBe(false)
    expect(plain.find('.data-card .space-y-4').exists()).toBe(true)
  })

  beforeEach(() => {
    stubDesktopMatchMedia()
    localStorage.clear()
  })

  it('lets a keyboard user sort the same columns on the table and its cards', async () => {
    const wrapper = mount(DataTable, { props: {
      columns: [{ key: 'name', label: 'Name', sortable: true }, { key: 'id', label: 'ID', sortable: true }],
      data: [{ id: 1, name: 'Case' }], serverSideSort: true, defaultSortKey: 'name', defaultSortOrder: 'asc'
    } })
    const heading = wrapper.get('th[data-column="id"]')
    await heading.trigger('keydown', { key: 'Enter' })
    expect(heading.attributes('aria-sort')).toBe('ascending')
    await heading.trigger('keydown', { key: ' ' })
    expect(heading.attributes('aria-sort')).toBe('descending')
    await wrapper.setProps({ cards: true })
    const sort = wrapper.get('select')
    expect((sort.element as HTMLSelectElement).value).toBe('id')
    await sort.setValue('name')
    await wrapper.get('.ag-card-sort button').trigger('click')
    expect(wrapper.emitted('sort')).toEqual([['id', 'asc'], ['id', 'desc'], ['name', 'asc'], ['name', 'desc']])
    wrapper.unmount()
  })

  it.each([true, false])('keeps nested actions independent of the row in card mode %s', async cards => {
    const wrapper = mount(DataTable, {
      props: { cards, clickableRows: true, columns: [{ key: 'name', label: 'Name' }], data: [{ id: 1, name: 'Case' }] },
      slots: { 'cell-name': '<button><span>Delete</span></button>' }
    })
    const row = wrapper.get(cards ? '.data-card' : 'tbody tr')
    await row.get('button span').trigger('click')
    expect(wrapper.emitted('rowClick')).toBeUndefined()
    await row.trigger('keydown', { key: 'Enter' })
    await row.trigger('click')
    expect(wrapper.emitted('rowClick')).toHaveLength(2)
    wrapper.unmount()
  })

  it('keeps fixed utility widths while leaving name flexible', () => {
    const wrapper = mount(DataTable, {
      props: {
        columns: [
          { key: 'name', label: 'Name', minWidth: 216 },
          { key: 'id', label: 'ACC', fullLabel: 'Account ID', width: 72 }
        ],
        data: [{ id: 12345, name: 'Account' }]
      }
    })
    expect(wrapper.get('table').attributes('style')).toContain('table-layout: fixed')
    expect(wrapper.get('table').attributes('style')).toContain('min-width: 288px')
    expect(wrapper.findAll('col')[0].attributes('style')).toBeUndefined()
    expect(wrapper.findAll('col')[1].attributes('style')).toContain('width: 72px')
    expect(wrapper.get('th[data-column="id"]').text()).toBe('ACC')
    expect(wrapper.get('th[data-column="id"]').attributes('title')).toBe('Account ID')
    expect(wrapper.get('th[data-column="id"]').attributes('aria-label')).toBe('Account ID')
  })

  it('keeps full labels in mobile cards even when the table label is abbreviated', () => {
    stubMobileMatchMedia()
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'id', label: 'ACC', fullLabel: 'Account ID', width: 72 }],
        data: [{ id: 12345 }]
      }
    })
    expect(wrapper.get('[data-field="id"]').text()).toContain('Account ID')
    expect(wrapper.find('colgroup').exists()).toBe(false)
  })

  it('leaves tables without explicit widths using their existing automatic layout', () => {
    const wrapper = mount(DataTable, {
      props: { columns: [{ key: 'id', label: 'ID' }], data: [{ id: 1 }] }
    })
    expect(wrapper.find('colgroup').exists()).toBe(false)
    expect(wrapper.get('table').attributes('style')).toBeUndefined()
  })

  it('shows both directions for unsorted columns and the active direction for the sorted column', async () => {
    const wrapper = mount(DataTable, {
      props: {
        columns: [
          { key: 'name', label: 'Name', sortable: true },
          { key: 'created_at', label: 'Created', sortable: true }
        ],
        data: [
          { id: 1, name: 'Beta', created_at: '2026-01-02T00:00:00Z' },
          { id: 2, name: 'Alpha', created_at: '2026-01-01T00:00:00Z' }
        ],
        defaultSortKey: 'name',
        defaultSortOrder: 'asc'
      },
      slots: {
        'header-name': '<span data-test="custom-name-header">Name</span>'
      }
    })

    await wrapper.vm.$nextTick()

    const [nameHeader, dateHeader] = wrapper.findAll('th')
    const expectDirection = (header: typeof nameHeader, direction: 'ascending' | 'descending' | 'none') => {
      const icon = { ascending: 'arrowUp', descending: 'arrowDown', none: 'sort' }[direction]
      expect(header.attributes('aria-sort')).toBe(direction)
      expect(header.findAll('svg')).toHaveLength(1)
      expect(header.get('svg.ag-table-sort').attributes('data-ag-icon')).toBe(icon)
      expect(header.get('svg.ag-table-sort').attributes('aria-hidden')).toBe('true')
    }
    expect(nameHeader.find('[data-test="custom-name-header"]').exists()).toBe(true)
    expectDirection(nameHeader, 'ascending')
    expectDirection(dateHeader, 'none')

    await nameHeader.trigger('click')
    expectDirection(nameHeader, 'descending')
    expect(nameHeader.attributes('tabindex')).toBe('0')
    await nameHeader.trigger('keydown', { key: 'Enter' })
    expectDirection(nameHeader, 'ascending')
    await nameHeader.trigger('keydown', { key: ' ' })
    expectDirection(nameHeader, 'descending')
    await dateHeader.trigger('click')
    expectDirection(dateHeader, 'ascending')
    expectDirection(nameHeader, 'none')
  })

  it('renders every row with no virtual padding spacer for small datasets (virtualization off)', async () => {
    const data = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data
      }
    })

    await wrapper.vm.$nextTick()

    // Virtualization is OFF for a small list…
    expect((wrapper.vm as any).shouldVirtualize).toBe(false)
    // …every row is in the DOM…
    expect(wrapper.findAll('tbody tr[data-index]')).toHaveLength(data.length)
    // …and there are no aria-hidden virtual padding spacer rows.
    expect(wrapper.findAll('tbody tr[aria-hidden="true"]')).toHaveLength(0)
  })

  it('switches to windowed rendering once row count exceeds virtualizeThreshold', async () => {
    const data = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data,
        virtualizeThreshold: 3
      }
    })

    await wrapper.vm.$nextTick()

    // Virtualization is ON: the mode-switch decision flipped…
    expect((wrapper.vm as any).shouldVirtualize).toBe(true)
    // …and the virtualizer drives off the full row count.
    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    expect(instance.options.count).toBe(data.length)
  })

  it('keys the virtualizer size cache by row identity, not index (avoids stale heights on sort/filter)', async () => {
    const data = Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, name: `Row ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data,
        rowKey: 'id',
        virtualizeThreshold: 3
      }
    })

    await wrapper.vm.$nextTick()

    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    // getItemKey must resolve to the row's stable key (id), not the positional index.
    expect(instance.options.getItemKey(0)).toBe(100)
    expect(instance.options.getItemKey(5)).toBe(105)
  })

  it('clears stale row and element caches when pagination replaces the row ID set', async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `First ${i + 1}` }))
    const secondPage = Array.from({ length: 100 }, (_, i) => ({ id: i + 101, name: `Second ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data: firstPage,
        rowKey: 'id',
        virtualizeThreshold: 1
      }
    })

    await wrapper.vm.$nextTick()

    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    const firstPageIDs = firstPage.map(row => row.id)
    ;(instance as any).itemSizeCache = new Map(firstPageIDs.map(id => [id, 156]))
    instance.elementsCache.clear()
    for (const id of firstPageIDs) {
      instance.elementsCache.set(id, document.createElement('tr'))
    }
    const measureElementSpy = vi.spyOn(instance, 'measureElement')

    await wrapper.setProps({ data: secondPage })
    await wrapper.vm.$nextTick()

    const sizeCache = (instance as any).itemSizeCache as Map<number, number>
    expect(sizeCache.size).toBeLessThanOrEqual(secondPage.length)
    expect(instance.elementsCache.size).toBeLessThanOrEqual(secondPage.length)
    expect(firstPageIDs.some(id => sizeCache.has(id))).toBe(false)
    expect(firstPageIDs.some(id => instance.elementsCache.has(id))).toBe(false)
    expect(measureElementSpy.mock.calls.some(([node]) => node === null)).toBe(true)
  })

  it('clears stale caches when equal-length pages replace rows without stable keys', async () => {
    const firstPage = Array.from({ length: 12 }, (_, i) => ({ name: `First ${i + 1}` }))
    const secondPage = Array.from({ length: 12 }, (_, i) => ({ name: `Second ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data: firstPage,
        virtualizeThreshold: 1
      }
    })

    await wrapper.vm.$nextTick()

    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    const measureElementSpy = vi.spyOn(instance, 'measureElement')

    await wrapper.setProps({ data: secondPage })
    await wrapper.vm.$nextTick()

    expect(measureElementSpy.mock.calls.some(([node]) => node === null)).toBe(true)
  })

  it('conservatively clears caches when duplicate row-key multiplicity changes', async () => {
    const firstPage = [
      { id: 1, name: 'First A' },
      { id: 1, name: 'First B' },
      { id: 2, name: 'First C' }
    ]
    const secondPage = [
      { id: 1, name: 'Second A' },
      { id: 2, name: 'Second B' },
      { id: 2, name: 'Second C' }
    ]
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data: firstPage,
        rowKey: 'id',
        virtualizeThreshold: 1
      }
    })

    await wrapper.vm.$nextTick()

    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    const measureElementSpy = vi.spyOn(instance, 'measureElement')

    await wrapper.setProps({ data: secondPage })
    await wrapper.vm.$nextTick()

    expect(measureElementSpy.mock.calls.some(([node]) => node === null)).toBe(true)
  })

  it('preserves cache when rows without stable keys only reorder the same objects', async () => {
    const data = Array.from({ length: 12 }, (_, i) => ({ name: `Row ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data,
        virtualizeThreshold: 1
      }
    })

    await wrapper.vm.$nextTick()

    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    const measureSpy = vi.spyOn(instance, 'measure')

    await wrapper.setProps({ data: [...data].reverse() })
    await wrapper.vm.$nextTick()

    expect(measureSpy).not.toHaveBeenCalled()
  })

  it('preserves stable row height cache when the same row IDs are only reordered', async () => {
    const data = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `Row ${i + 1}` }))
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data,
        rowKey: 'id',
        virtualizeThreshold: 1
      }
    })

    await wrapper.vm.$nextTick()

    const exposed = (wrapper.vm as any).virtualizer
    const instance = exposed?.value ?? exposed
    ;(instance as any).itemSizeCache = new Map(data.map(row => [row.id, 156]))
    const measureSpy = vi.spyOn(instance, 'measure')

    await wrapper.setProps({ data: [...data].reverse() })
    await wrapper.vm.$nextTick()

    const sizeCache = (instance as any).itemSizeCache as Map<number, number>
    expect(measureSpy).not.toHaveBeenCalled()
    expect(sizeCache.size).toBe(100)
  })

  it('emits controlled current-page selection while preserving off-page keys', async () => {
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data: [
          { id: 1, name: 'One' },
          { id: 2, name: 'Two' }
        ],
        rowKey: 'id',
        selectable: true,
        selectedKeys: [99]
      }
    })

    await wrapper.get('[data-test="select-all"]').setValue(true)

    const selectedAll = wrapper.emitted('update:selectedKeys')?.at(-1)?.[0]
    expect(selectedAll).toEqual([99, 1, 2])

    await wrapper.setProps({ selectedKeys: selectedAll as number[] })
    const rowCheckboxes = wrapper.findAll<HTMLInputElement>('[data-test="select-row"]')
    expect(rowCheckboxes.every((checkbox) => checkbox.element.checked)).toBe(true)

    await rowCheckboxes[0].setValue(false)

    expect(wrapper.emitted('update:selectedKeys')?.at(-1)?.[0]).toEqual([99, 2])
    expect(wrapper.emitted('selectionChange')?.at(-1)?.[0]).toEqual([99, 2])
  })

  it('keeps the single usage field shrinkable in a 320px mobile card', () => {
    stubMobileMatchMedia()
    const viewport = document.createElement('div')
    viewport.style.width = '320px'
    document.body.appendChild(viewport)
    const wrapper = mount(DataTable, {
      attachTo: viewport,
      props: {
        columns: [{ key: 'usage', label: 'Usage' }],
        data: [{ id: 1, usage: 'snapshot' }],
        rowKey: 'id'
      },
      slots: {
        'cell-usage': '<div data-test="usage-cell">snapshot</div>'
      }
    })

    expect(viewport.style.width).toBe('320px')
    expect(wrapper.findAll('[data-field="usage"]')).toHaveLength(1)
    expect(wrapper.find('[data-field="ollama_cloud_usage"]').exists()).toBe(false)
    const field = wrapper.get('[data-field="usage"]')
    expect(field.classes()).toContain('min-w-0')
    expect(field.get('div').classes()).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']))
    expect(wrapper.findAll('[data-test="usage-cell"]')).toHaveLength(1)

    wrapper.unmount()
    viewport.remove()
  })

  it('offers current-page select all in the mobile card layout', async () => {
    stubMobileMatchMedia()
    const wrapper = mount(DataTable, {
      props: {
        columns: [{ key: 'name', label: 'Name' }],
        data: [
          { id: 1, name: 'One' },
          { id: 2, name: 'Two' }
        ],
        rowKey: 'id',
        selectable: true,
        selectedKeys: [99]
      }
    })

    await wrapper.get('[data-test="select-all-mobile"]').setValue(true)

    expect(wrapper.emitted('update:selectedKeys')?.at(-1)?.[0]).toEqual([99, 1, 2])
  })

  it('stands one-line records on their own row height and says so on the table', () => {
    const columns = [{ key: 'name', label: 'Name' }]
    const data = [{ id: 1, name: 'Case' }]
    const two = mount(DataTable, { props: { columns, data } })
    expect(two.get('.table-wrapper').attributes('data-lines')).toBe('2')
    const one = mount(DataTable, { props: { columns, data, lines: 1 } })
    expect(one.get('.table-wrapper').attributes('data-lines')).toBe('1')
  })

  it.each([false, true])('says a list could not be read and offers one retry, on cards %s', async (cards) => {
    const wrapper = mount(DataTable, {
      props: { cards, columns: [{ key: 'name', label: 'Name' }], data: [], error: 'Could not load the list' },
      slots: { empty: '<p data-test="empty">Nothing yet</p>' }
    })
    expect(wrapper.text()).toContain('Could not load the list')
    expect(wrapper.find('[data-test="empty"]').exists()).toBe(false)
    const retry = wrapper.findAll('[data-testid="empty-retry"]')
    expect(retry).toHaveLength(1)
    await retry[0].trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ error: '' })
    expect(wrapper.find('[data-test="empty"]').exists()).toBe(true)
  })

  it('wraps the values of a figure column only, on the wide table only', async () => {
    const columns = [{ key: 'name', label: 'Name' }, { key: 'cost', label: 'Cost', numeric: true }, { key: 'note', label: 'Note' }]
    const data = [{ id: 1, name: 'Case', cost: 12.5, note: 'n' }]
    const wide = mount(DataTable, { props: { columns, data } })
    expect(wide.findAll('.ag-figure')).toHaveLength(1)
    expect(wide.get('td[data-column="cost"] .ag-figure-content').text()).toBe('12.5')
    expect(wide.get('td[data-column="cost"]').attributes('data-numeric')).toBe('true')
    const cards = mount(DataTable, { props: { columns, data, cards: true } })
    expect(cards.find('.ag-figure').exists()).toBe(false)
  })
})
