import { afterEach, expect, it, vi } from 'vitest'
import { focusChoice, navigateOptions } from '../optionNavigation'

afterEach(() => { document.body.replaceChildren() })

function group(role: 'tab' | 'radio') {
  const parent = document.createElement('div')
  parent.setAttribute('role', role === 'tab' ? 'tablist' : 'radiogroup')
  const options = ['First', 'Disabled', 'Last'].map((text, i) => {
    const button = document.createElement('button')
    button.setAttribute('role', role)
    button.textContent = text
    button.disabled = i === 1
    button.tabIndex = i ? -1 : 0
    parent.append(button)
    return button
  })
  document.body.append(parent)
  parent.addEventListener('keydown', navigateOptions)
  options[0].focus()
  const press = (key: string, init: KeyboardEventInit = {}) =>
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  return { options, press }
}

it('wraps at both ends of a tab list, skipping disabled options', () => {
  const { options, press } = group('tab')
  const open = vi.fn()
  options[2].addEventListener('click', open)
  expect(press('ArrowRight')).toBe(false)
  expect(document.activeElement).toBe(options[2])
  expect(open).toHaveBeenCalledOnce()
  press('ArrowRight')
  expect(document.activeElement).toBe(options[0])
  press('ArrowLeft')
  expect(document.activeElement).toBe(options[2])
  press('Home')
  expect(document.activeElement).toBe(options[0])
  expect(press('ArrowDown')).toBe(true)
  expect(press('ArrowRight', { altKey: true })).toBe(true)
  expect(press('End', { isComposing: true })).toBe(true)
  expect(document.activeElement).toBe(options[0])
})

it('allows both arrow directions for radio choices and leaves Tab alone', () => {
  const { options, press } = group('radio')
  press('ArrowDown')
  expect(document.activeElement).toBe(options[2])
  press('ArrowLeft')
  expect(document.activeElement).toBe(options[0])
  press('End')
  expect(document.activeElement).toBe(options[2])
  expect(press('Tab')).toBe(true)
})

it('moves through a segmented control without changing its value', () => {
  const group = document.createElement('div')
  group.className = 'ag-segmented'
  document.body.append(group)
  group.addEventListener('keydown', focusChoice)
  const select = vi.fn()
  const buttons = ['true', 'false', 'false'].map((pressed, i) => {
    const button = document.createElement('button')
    button.setAttribute('aria-pressed', pressed)
    button.addEventListener('click', select)
    button.getBoundingClientRect = () => new DOMRect(i * 110, 0, 100, 38)
    group.append(button)
    return button
  })
  const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }))
  buttons[0].focus()
  press('ArrowRight')
  expect(document.activeElement).toBe(buttons[1])
  press('End')
  expect(document.activeElement).toBe(buttons[2])
  press('Home')
  expect(document.activeElement).toBe(buttons[0])
  expect(select).not.toHaveBeenCalled()
})

it('moves across provider rows after a resize without changing a selection', () => {
  const grid = document.createElement('div')
  grid.className = 'ag-platform-grid'
  document.body.append(grid)
  grid.addEventListener('keydown', focusChoice)
  const select = vi.fn()
  let columns = 3
  const buttons = Array.from({ length: 7 }, (_, i) => {
    const row = document.createElement('div')
    const button = document.createElement('button')
    button.className = 'ag-choice'
    button.setAttribute('aria-pressed', String(!i))
    button.addEventListener('click', select)
    button.getBoundingClientRect = () => new DOMRect(i % columns * 110, Math.floor(i / columns) * 60, 100, 50)
    row.append(button)
    grid.append(row)
    return button
  })
  const press = (key: string, init: KeyboardEventInit = {}) => document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init })
  )
  buttons[0].focus()
  buttons[1].disabled = true
  press('ArrowRight')
  expect(document.activeElement).toBe(buttons[2])
  press('ArrowDown')
  expect(document.activeElement).toBe(buttons[5])
  press('ArrowDown')
  expect(document.activeElement).toBe(buttons[6])
  press('Home')
  columns = 2
  press('ArrowDown')
  expect(document.activeElement).toBe(buttons[2])
  expect(press('ArrowDown', { isComposing: true })).toBe(true)
  expect(press('ArrowUp', { altKey: true })).toBe(true)
  expect(press('Tab')).toBe(true)
  expect(document.activeElement).toBe(buttons[2])
  press('End')
  expect(document.activeElement).toBe(buttons[6])
  expect(select).not.toHaveBeenCalled()
})
