import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { observeFieldHints } from '../fieldHints'

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect

describe('field hints', () => {
  let stop: () => void
  beforeEach(() => { stop = observeFieldHints() })
  afterEach(() => { stop(); document.body.innerHTML = ''; vi.restoreAllMocks() })

  function field(hintWidth: number, extra = '') {
    document.body.innerHTML = `<div id="f"><label>Name</label>${extra}<input><p class="input-hint">Words</p></div>`
    const [box, label, input, hint] = ['#f', 'label', 'input', '.input-hint'].map(s => document.querySelector<HTMLElement>(s)!)
    box.getBoundingClientRect = () => rect(0, 0, 400, 72)
    label.getBoundingClientRect = () => rect(0, 0, 400, 24)
    input.getBoundingClientRect = () => rect(0, 32, 400, 40)
    hint.getBoundingClientRect = () => rect(400 - hintWidth, 0, hintWidth, 24)
    Range.prototype.getBoundingClientRect = () => rect(0, 0, 60, 24)
    return { input, hint }
  }

  it('stands beside the name when it fits, and hangs when it does not', () => {
    const short = field(200)
    short.input.focus()
    expect(short.hint.hasAttribute('data-beside')).toBe(true)
    const long = field(330)
    long.input.focus()
    expect(long.hint.hasAttribute('data-beside')).toBe(false)
  })

  it('leaves the line to whatever else stands in it', () => {
    const { input, hint } = field(200, '<button>Language</button>')
    document.querySelector('button')!.getBoundingClientRect = () => rect(300, 0, 100, 24)
    input.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(hint.hasAttribute('data-beside')).toBe(false)
  })
})
