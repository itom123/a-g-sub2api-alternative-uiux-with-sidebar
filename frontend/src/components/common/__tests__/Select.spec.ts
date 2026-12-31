import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import Select from '../Select.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

const originalInnerWidth = window.innerWidth
const originalInnerHeight = window.innerHeight
let unmountWrapper: (() => void) | undefined

const setViewport = (width: number, height = originalInnerHeight) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
}

const mockTriggerRect = (left: number, width: number, top = 20, height = 40) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: left,
    y: top,
    top,
    right: left + width,
    bottom: top + height,
    left,
    width,
    height,
    toJSON: () => ({}),
  })
}

// jsdom does no layout: give the list its drawn size (the panel, and the options list inside it).
const mockListBox = ({ width = 200, panelHeight = 120, listHeight = 80, listContent = listHeight } = {}) => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('select-dropdown-portal') ? width : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('select-dropdown-portal') ? panelHeight : 0
  })
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('select-options') ? listHeight : 0
  })
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('select-options') ? listContent : 0
  })
}

const openSelect = async () => {
  const wrapper = mount(Select, {
    props: {
      modelValue: null,
      options: [
        {
          value: 'example',
          label: 'very-long-unbroken-option-value-that-must-not-overflow',
        },
      ],
    },
  })
  unmountWrapper = () => wrapper.unmount()

  await wrapper.get('button').trigger('click')
  await nextTick()

  return document.body.querySelector<HTMLElement>('.select-dropdown-portal')
}

afterEach(() => {
  unmountWrapper?.()
  unmountWrapper = undefined
  document.body.innerHTML = ''
  setViewport(originalInnerWidth, originalInnerHeight)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// The list is teleported to body and kept 12px inside the visible screen (narrow-view audit, 6 December).
describe('Select dropdown viewport constraints', () => {
  it('names the trigger with the field and choice and keeps the help text separate', async () => {
    const wrapper = mount(Select, {
      props: { id: 'scope', modelValue: 'group', options: [{ value: 'group', label: 'Research' }], ariaDescribedby: 'terms' },
    })
    try {
      const value = wrapper.get('.select-value')
      expect(value.text()).toBe('Research')
      const trigger = wrapper.get('.select-trigger')
      expect(trigger.attributes('aria-labelledby')).toBe('scope ' + value.attributes('id'))
      expect(trigger.attributes('aria-describedby')).toBe('terms')
      await wrapper.setProps({ ariaDescribedby: undefined })
      expect(trigger.attributes('aria-describedby')).toBeUndefined()
      expect(trigger.attributes('aria-labelledby')).toBe('scope ' + value.attributes('id'))
      await wrapper.setProps({ ariaLabelledby: 'bulk-label' })
      expect(trigger.attributes('aria-labelledby')).toBe('bulk-label ' + value.attributes('id'))
      await trigger.trigger('click')
      expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-labelledby')).toBe('bulk-label')
    } finally {
      wrapper.unmount()
    }
  })

  it('takes the width of its trigger and hangs on the same axis when there is room', async () => {
    setViewport(1024)
    mockTriggerRect(20, 80)
    mockListBox({ width: 80 })

    const dropdown = await openSelect()

    expect(dropdown).not.toBeNull()
    expect(dropdown?.style.position).toBe('fixed')
    expect(dropdown?.style.left).toBe('20px')
    expect(dropdown?.style.minWidth).toBe('80px')
    expect(dropdown?.style.maxWidth).toBe('1000px')
  })

  it('moves the list left near the right edge instead of squeezing it', async () => {
    setViewport(320)
    mockTriggerRect(220, 80)
    mockListBox({ width: 200 })

    const dropdown = await openSelect()

    expect(dropdown?.style.minWidth).toBe('80px')
    expect(dropdown?.style.maxWidth).toBe('296px')
    expect(dropdown?.style.left).toBe('108px')
  })

  it('clamps a trigger left of the viewport to the inset', async () => {
    setViewport(320)
    mockTriggerRect(-20, 80)
    mockListBox({ width: 200 })

    const dropdown = await openSelect()

    expect(dropdown?.style.left).toBe('12px')
    expect(dropdown?.style.minWidth).toBe('80px')
    expect(dropdown?.style.maxWidth).toBe('296px')
  })

  it('hangs a list that is wider than its field by the left edge', async () => {
    setViewport(1024)
    mockTriggerRect(400, 80)
    mockListBox({ width: 200 })

    const dropdown = await openSelect()

    expect(dropdown?.style.left).toBe('400px')
  })

  it('hangs a list that is wider than its room on the axis of the room', async () => {
    setViewport(1024)
    mockTriggerRect(400, 80)
    mockListBox({ width: 200 })
    const room = document.createElement('div')
    room.className = 'ag-title-side'
    document.body.append(room)
    const wrapper = mount(Select, { attachTo: room, props: { modelValue: 'a', options: [{ value: 'a', label: 'A' }] } })
    unmountWrapper = () => wrapper.unmount()
    await wrapper.get('button').trigger('click')
    await nextTick()

    // Axis 440, list 200 wide: 340 to 540.
    expect(document.querySelector<HTMLElement>('.select-dropdown-portal')?.style.left).toBe('340px')
  })

  it('keeps the list of an offscreen-right trigger inside the screen', async () => {
    setViewport(320)
    mockTriggerRect(400, 80)
    mockListBox({ width: 200 })

    const dropdown = await openSelect()

    expect(dropdown?.style.left).toBe('108px')
    expect(dropdown?.style.maxWidth).toBe('296px')
  })

  it('caps the list to the room below on a short screen, search row included', async () => {
    // The audit's case: 360x480, a trigger at 205-245 and a 358px list (search row and options).
    setViewport(360, 480)
    mockTriggerRect(15, 200, 205, 40)
    mockListBox({ width: 200, panelHeight: 358, listHeight: 316, listContent: 316 })

    const dropdown = await openSelect()

    expect(dropdown?.dataset.side).toBe('bottom')
    // The list shares the field's lower border: 245 less that one pixel.
    expect(dropdown?.style.top).toBe('244px')
    expect(dropdown?.style.maxHeight).toBe('224px')
  })

  it('opens above the trigger when only the room above holds the list', async () => {
    setViewport(390, 640)
    mockTriggerRect(20, 200, 500, 40)
    mockListBox({ width: 200, panelHeight: 300, listHeight: 260, listContent: 260 })

    const dropdown = await openSelect()

    expect(dropdown?.dataset.side).toBe('top')
    expect(dropdown?.style.top).toBe('201px')
    expect(dropdown?.style.maxHeight).toBe('489px')
  })
})

describe('Select remote search', () => {
  const mountRemoteSelect = (props: Record<string, unknown> = {}) => {
    const wrapper = mount(Select, {
      props: {
        modelValue: null,
        remote: true,
        options: [
          { value: 'alpha', label: 'Alpha account' },
          { value: 'beta', label: 'Beta account' },
        ],
        ...props,
      },
    })
    unmountWrapper = () => wrapper.unmount()
    return wrapper
  }

  const openDropdown = async () => {
    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown-portal')
    expect(dropdown).not.toBeNull()
    return dropdown as HTMLElement
  }

  const typeSearchQuery = async (query: string) => {
    const dropdown = await openDropdown()
    const input = dropdown.querySelector<HTMLInputElement>('.select-search-input')
    expect(input).not.toBeNull()
    input!.value = query
    input!.dispatchEvent(new Event('input'))
    await nextTick()
  }

  it('emits debounced search events and skips local filtering in remote mode', async () => {
    vi.useFakeTimers()
    const wrapper = mountRemoteSelect()
    await wrapper.get('button').trigger('click')
    await nextTick()

    await typeSearchQuery('zzz')

    // 防抖窗口内不触发。
    expect(wrapper.emitted('search')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.emitted('search')).toEqual([['zzz']])
    // 远程模式不做本地过滤：无命中的 query 下选项仍完整展示（由父组件更新 options）。
    const dropdown = await openDropdown()
    const labels = [...dropdown.querySelectorAll('.select-option-label')].map((el) => el.textContent)
    expect(labels).toContain('Alpha account')
    expect(labels).toContain('Beta account')
  })

  it('does not emit search when the dropdown closes and the query resets', async () => {
    vi.useFakeTimers()
    const wrapper = mountRemoteSelect()
    await wrapper.get('button').trigger('click')
    await nextTick()

    await typeSearchQuery('hidden')

    // 关闭下拉：排队中的防抖定时器应被取消，也不应因 query 重置而尾随 emit。
    await wrapper.get('button').trigger('click')
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.emitted('search')).toBeUndefined()
  })

  it('shows the loading text instead of empty text while loading with no options', async () => {
    const wrapper = mountRemoteSelect({ options: [], loading: true })
    await wrapper.get('button').trigger('click')
    await nextTick()

    const dropdown = await openDropdown()
    expect(dropdown.querySelector('.select-empty')?.textContent).toContain('common.loading')
  })

  it('keeps local filtering and emits nothing when remote is not set', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Select, {
      props: {
        modelValue: null,
        searchable: true,
        options: [
          { value: 'alpha', label: 'Alpha account' },
          { value: 'beta', label: 'Beta account' },
        ],
      },
    })
    unmountWrapper = () => wrapper.unmount()
    await wrapper.get('button').trigger('click')
    await nextTick()

    await typeSearchQuery('alpha')
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.emitted('search')).toBeUndefined()
    const dropdown = await openDropdown()
    const labels = [...dropdown.querySelectorAll('.select-option-label')].map((el) => el.textContent)
    expect(labels).toEqual(['Alpha account'])
  })
})

describe('Select creatable and value search', () => {
  it('renders search input and creates custom option even when options list is empty', async () => {
    const wrapper = mount(Select, {
      props: {
        modelValue: '',
        options: [],
        creatable: true,
        creatablePrefix: 'Use model',
        valueKey: 'id',
        labelKey: 'display_name',
      },
    })
    unmountWrapper = () => wrapper.unmount()

    await wrapper.get('button').trigger('click')
    await nextTick()

    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown-portal')
    expect(dropdown).not.toBeNull()
    const input = dropdown!.querySelector<HTMLInputElement>('.select-search-input')
    expect(input).not.toBeNull()

    input!.value = 'gpt-image-2.6-sunburst'
    input!.dispatchEvent(new Event('input'))
    await nextTick()

    const option = dropdown!.querySelector<HTMLElement>('.select-option')
    expect(option).not.toBeNull()
    expect(option!.textContent).toContain('Use model "gpt-image-2.6-sunburst"')

    option!.click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')).toEqual([['gpt-image-2.6-sunburst']])
  })

  it('matches string option values when display labels use spaces', async () => {
    const wrapper = mount(Select, {
      props: {
        modelValue: '',
        searchable: true,
        creatable: true,
        creatablePrefix: 'Use model',
        valueKey: 'id',
        labelKey: 'display_name',
        options: [
          { id: 'gpt-image-2.6-sunburst', display_name: 'GPT Image 2.6 Sunburst' },
          { id: 'gpt-5.6-sol', display_name: 'GPT-5.6 Sol' },
        ],
      },
    })
    unmountWrapper = () => wrapper.unmount()

    await wrapper.get('button').trigger('click')
    await nextTick()

    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown-portal')!
    const input = dropdown.querySelector<HTMLInputElement>('.select-search-input')!
    input.value = 'gpt-image-2.6-sunburst'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    const labels = [...dropdown.querySelectorAll('.select-option-label')].map((el) => el.textContent)
    expect(labels).toEqual([
      'Use model "gpt-image-2.6-sunburst"',
      'GPT Image 2.6 Sunburst',
    ])
  })
})
