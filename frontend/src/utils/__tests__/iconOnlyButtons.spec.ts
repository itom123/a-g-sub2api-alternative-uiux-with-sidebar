import { afterEach, describe, expect, it, vi } from 'vitest'
import { ICON_ONLY_ATTRIBUTE, isIconOnlyButton, markIconOnlyButtons } from '../iconButtonSizing'
import { observeIconOnlyButtons } from '../iconOnlyButtons'
import * as segmentedFit from '../segmentedFit'

const SVG = '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>'

function mount(html: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('icon-only button marks', () => {
  it('coalesces initial font readiness and later font completions through the existing layout pass', async () => {
    let ready!: () => void
    const fonts = new EventTarget()
    Object.defineProperty(fonts, 'ready', { value: new Promise<void>(resolve => { ready = resolve }) })
    const previous = Object.getOwnPropertyDescriptor(document, 'fonts')
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.push(callback); return frames.length })
    const fit = vi.spyOn(segmentedFit, 'fitSegmentedControls')
    const stop = observeIconOnlyButtons(mount(''))
    try {
      expect(fit).toHaveBeenCalledTimes(1)
      ready(); await Promise.resolve()
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(frames).toHaveLength(1)
      frames.shift()!(0)
      expect(fit).toHaveBeenCalledTimes(2)
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(frames).toHaveLength(1)
      frames.shift()!(0)
      expect(fit).toHaveBeenCalledTimes(3)
      stop()
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(frames).toHaveLength(0)
    } finally {
      stop(); fit.mockRestore()
      if (previous) Object.defineProperty(document, 'fonts', previous)
      else Reflect.deleteProperty(document, 'fonts')
    }
  })

  it('ignores pending font readiness after cleanup and cancels a queued font pass', async () => {
    let ready!: () => void
    const fonts = new EventTarget()
    Object.defineProperty(fonts, 'ready', { value: new Promise<void>(resolve => { ready = resolve }) })
    const previous = Object.getOwnPropertyDescriptor(document, 'fonts')
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
    const queue = vi.fn(() => 17)
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', queue)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const fit = vi.spyOn(segmentedFit, 'fitSegmentedControls')
    const stop = observeIconOnlyButtons(mount(''))
    try {
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(queue).toHaveBeenCalledTimes(1)
      stop()
      expect(cancel).toHaveBeenCalledWith(17)
      ready(); await Promise.resolve()
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(queue).toHaveBeenCalledTimes(1)
      expect(fit).toHaveBeenCalledTimes(1)
    } finally {
      stop(); fit.mockRestore()
      if (previous) Object.defineProperty(document, 'fonts', previous)
      else Reflect.deleteProperty(document, 'fonts')
    }
  })

  it('marks a .btn that holds only an icon', () => {
    const root = mount(`<button class="btn btn-secondary" title="Refresh">${SVG}</button>`)
    markIconOnlyButtons(root)
    expect(root.querySelector('button')!.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(true)
  })

  it('leaves icon-and-label buttons, text buttons and stretched buttons unmarked', () => {
    const root = mount(`
      <button class="btn btn-secondary">${SVG} Refresh</button>
      <button class="btn btn-primary">Save</button>
      <button class="btn btn-primary w-full">${SVG}</button>
      <button class="btn btn-primary flex-1">${SVG}</button>
      <button class="btn btn-ghost"><span>${SVG}</span></button>
      <button class="ghost-only">${SVG}</button>`)
    markIconOnlyButtons(root)
    expect(root.querySelectorAll(`[${ICON_ONLY_ATTRIBUTE}]`)).toHaveLength(0)
  })

  it('treats whitespace as no label', () => {
    const root = mount(`<button class="btn">\n  ${SVG}\n  </button>`)
    expect(isIconOnlyButton(root.querySelector('button')!)).toBe(true)
  })

  it('includes inline canonical-icon actions and releases them when a label becomes visible', () => {
    const root = mount('<button title="Copy"><svg class="ag-icon"/></button><button><svg class="ag-icon"/>Copy</button><button><svg class="chart-data"/></button>')
    const [copy, named, chart] = Array.from(root.querySelectorAll('button'))
    markIconOnlyButtons(root)
    expect(copy.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(true)
    expect(named.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)
    expect(chart.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)
    copy.append(document.createTextNode('Copy'))
    markIconOnlyButtons(root)
    expect(copy.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)
  })

  it('treats a label that is not displayed or is sr-only as no label', () => {
    const root = mount(`
      <button class="btn" id="hidden-label">${SVG}<span style="display: none">Columns</span></button>
      <button class="btn" id="sr-label">${SVG}<span class="sr-only">Close</span></button>
      <button class="btn" id="shown-label">${SVG}<span>Columns</span></button>`)
    expect(isIconOnlyButton(root.querySelector('#hidden-label')!)).toBe(true)
    expect(isIconOnlyButton(root.querySelector('#sr-label')!)).toBe(true)
    expect(isIconOnlyButton(root.querySelector('#shown-label')!)).toBe(false)
  })

  it('rescans when the window is resized', () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
    const root = mount(`<button class="btn">${SVG}<span>Columns</span></button>`)
    const stop = observeIconOnlyButtons(root)
    const button = root.querySelector('button')!
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)

    // A breakpoint hides the label; the style change itself is not a DOM mutation, the resize is.
    ;(button.querySelector('span') as HTMLElement).style.display = 'none'
    window.dispatchEvent(new Event('resize'))
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(true)
    stop()
  })

  it('follows buttons that appear later and labels that are added or removed', async () => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
    const root = mount('')
    const stop = observeIconOnlyButtons(root)

    root.innerHTML = `<button class="btn">${SVG}</button>`
    await Promise.resolve()
    const button = root.querySelector('button')!
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(true)

    button.append(document.createTextNode(' Refresh'))
    await Promise.resolve()
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)

    button.lastChild!.remove()
    await Promise.resolve()
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(true)

    stop()
    root.innerHTML = `<button class="btn">${SVG}</button>`
    await Promise.resolve()
    expect(root.querySelector('button')!.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)
  })
})

describe('updates to one control', () => {
  it('skips counter changes and keeps the accessible name of an edited button current', async () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const root = mount('<span>102</span><button><span>Refresh</span></button>')
    const stop = observeIconOnlyButtons(root)
    try {
      const button = root.querySelector('button')!
      const scan = vi.spyOn(root, 'querySelectorAll')
      root.querySelector('span')!.textContent = '103'
      await Promise.resolve()
      expect(frames).toHaveLength(0)
      button.firstChild!.firstChild!.textContent = 'Refreshing…'
      await Promise.resolve()
      expect(frames).toHaveLength(1)
      frames.shift()!(0)
      expect(button.getAttribute('aria-label')).toBe('Refreshing…')
      expect(scan).not.toHaveBeenCalled()
    } finally {
      stop()
    }
  })

  it('clears obsolete marks and ignores controls removed before the next frame', async () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const root = mount('<button><svg class="ag-icon"></svg></button>')
    const stop = observeIconOnlyButtons(root)
    const button = root.querySelector('button')!
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(true)
    button.replaceChildren()
    const removed = document.createElement('button')
    removed.textContent = 'Refresh'
    root.appendChild(removed)
    await Promise.resolve()
    removed.remove()
    frames.shift()!(0)
    expect(button.hasAttribute(ICON_ONLY_ATTRIBUTE)).toBe(false)
    expect(removed.hasAttribute('data-ag-refresh-only')).toBe(false)
    stop()
  })
})
