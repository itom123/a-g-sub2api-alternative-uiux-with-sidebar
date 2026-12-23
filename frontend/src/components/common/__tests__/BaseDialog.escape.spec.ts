import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import BaseDialog from '../BaseDialog.vue'

enableAutoUnmount(afterEach)
const pressEscape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

describe('stacked dialog Escape handling', () => {
  it('closes only the most recently opened dialog, then allows the parent to close', async () => {
    const parent = mount(BaseDialog, { props: { show: true, title: 'Parent' } })
    const child = mount(BaseDialog, { props: { show: true, title: 'Child' } })
    pressEscape()
    expect(child.emitted('close')).toHaveLength(1)
    expect(parent.emitted('close')).toBeUndefined()
    await child.setProps({ show: false })
    pressEscape()
    expect(parent.emitted('close')).toHaveLength(1)
  })

  it('does not dismiss a parent behind a child that disallows Escape', () => {
    const parent = mount(BaseDialog, { props: { show: true, title: 'Parent' } })
    const child = mount(BaseDialog, { props: { show: true, title: 'Child', closeOnEscape: false } })
    pressEscape()
    expect(child.emitted('close')).toBeUndefined()
    expect(parent.emitted('close')).toBeUndefined()
    child.unmount()
    pressEscape()
    expect(parent.emitted('close')).toHaveLength(1)
  })
})

it('releases the keyboard listener and restores focus for an on-demand dialog', async () => {
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const add = vi.spyOn(document, 'addEventListener')
  const remove = vi.spyOn(document, 'removeEventListener')
  try {
    const dialog = mount(BaseDialog, { props: { show: false, title: 'Details' } })
    expect(add.mock.calls.some(([event]) => event === 'keydown')).toBe(false)
    await dialog.setProps({ show: true })
    await dialog.vm.$nextTick()
    const listener = add.mock.calls.find(([event]) => event === 'keydown')?.[1]
    expect(listener).toBeTypeOf('function')
    expect(document.activeElement?.closest('[role="dialog"]')).toBeTruthy()
    dialog.unmount()
    expect(remove).toHaveBeenCalledWith('keydown', listener)
    expect(document.activeElement).toBe(trigger)
  } finally {
    trigger.remove()
    add.mockRestore()
    remove.mockRestore()
  }
})
