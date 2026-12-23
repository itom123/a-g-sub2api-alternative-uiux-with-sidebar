import { afterEach, expect, it, vi } from 'vitest'
import { navigateOptions } from '../optionNavigation'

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
