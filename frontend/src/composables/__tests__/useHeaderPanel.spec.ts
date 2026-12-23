import { effectScope, nextTick, shallowRef } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useHeaderPanel } from '../useHeaderPanel'

const scopes = new Set<ReturnType<typeof effectScope>>()

function setupPanel() {
  const scope = effectScope()
  scopes.add(scope)
  const container = shallowRef<HTMLElement | null>(document.createElement('div'))
  const panel = scope.run(() => useHeaderPanel(container))!
  return { ...panel, container, stop: () => scope.stop() }
}

afterEach(() => {
  for (const scope of scopes) scope.stop()
  scopes.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('header panels', () => {
  it('attaches document and resize handlers only when open and releases pending work on disposal', () => {
    // JSDOM installs its own mouseover and mouseout handlers on the first selector query.
    document.body.closest('header')
    vi.useFakeTimers()
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const sizes = vi.spyOn(window, 'addEventListener')
    const release = vi.spyOn(window, 'removeEventListener')
    const panel = setupPanel()
    expect(add).not.toHaveBeenCalled()
    expect(sizes).not.toHaveBeenCalled()
    panel.enter()
    panel.enter()
    expect(add.mock.calls.map(([event]) => event).sort()).toEqual(['click', 'focusin', 'keydown'])
    expect(sizes).toHaveBeenCalledTimes(1)
    expect(sizes.mock.calls[0][0]).toBe('resize')
    panel.close()
    expect(remove.mock.calls).toEqual(add.mock.calls)
    expect(release.mock.calls).toEqual(sizes.mock.calls)
    panel.enter()
    panel.leave()
    expect(vi.getTimerCount()).toBe(1)
    panel.stop()
    expect(remove.mock.calls).toEqual(add.mock.calls)
    expect(release.mock.calls).toEqual(sizes.mock.calls)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('respects a pinned panel, switches on activation and clears state when the control disappears', async () => {
    const cash = setupPanel()
    const rate = setupPanel()
    cash.enter({ pointerType: 'touch' } as PointerEvent)
    expect(cash.open.value).toBe(false)
    cash.enter()
    rate.enter()
    expect(cash.open.value).toBe(false)
    expect(rate.open.value).toBe(true)
    rate.toggle()
    cash.enter()
    expect(rate.pinned.value).toBe(true)
    expect(cash.open.value).toBe(false)
    cash.toggle()
    expect(rate.open.value).toBe(false)
    expect(cash.open.value).toBe(true)
    cash.container.value = null
    await nextTick()
    expect(cash.open.value).toBe(false)
  })
})
