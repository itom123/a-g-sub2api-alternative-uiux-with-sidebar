import { afterEach, describe, expect, it, vi } from 'vitest'
import { ICON_ONLY_ATTRIBUTE, isIconOnlyButton, markIconOnlyButtons, observeIconOnlyButtons } from '../iconOnlyButtons'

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
