import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GlitchValue from '../GlitchValue.vue'
import { GLITCH_VALUE_MS, glitchFrames } from '../glitchValue'

describe('glitchFrames', () => {
  it('draws nothing when the value did not change', () => {
    expect(glitchFrames('¥12.40', '¥12.40')).toEqual([])
  })

  it('slips the old value, scrambles only the changed characters, and resolves to the new value', () => {
    const frames = glitchFrames('¥12.40', '¥12.95')
    expect(frames.map((frame) => frame.kind)).toEqual(['slice', 'scramble', 'scramble', 'scramble', 'slice-back'])
    expect(frames[0]!.cells.map((cell) => cell.char).join('')).toBe('¥12.40')
    const scramble = frames[1]!.cells
    // Lined up from the right: only the last two digits changed, and only they turn to signs.
    expect(scramble.map((cell) => cell.noise)).toEqual([false, false, false, false, true, true])
    expect(scramble.slice(0, 4).map((cell) => cell.char).join('')).toBe('¥12.')
    for (const cell of scramble.filter((cell) => cell.noise)) expect('~!@#$%^').toContain(cell.char)
    // Resolving from the left: half the changed characters settle before the last frame.
    expect(frames[3]!.cells.map((cell) => cell.noise)).toEqual([false, false, false, false, false, true])
    expect(frames[4]!.cells.map((cell) => cell.char).join('')).toBe('¥12.95')
    expect(frames.reduce((sum, frame) => sum + frame.ms, 0)).toBe(GLITCH_VALUE_MS.reduce((a, b) => a + b, 0))
  })

  it('treats new leading characters as changed and never turns a space into noise', () => {
    const frames = glitchFrames('9 h', '12 h')
    expect(frames[1]!.cells.map((cell) => cell.noise)).toEqual([true, true, false, false])
  })
})

describe('GlitchValue', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps the real value as its only text while the glitch layer plays, and clears the layer afterwards', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const wrapper = mount(GlitchValue, { props: { value: '¥12.40' } })
    expect(wrapper.find('.ag-gv-noise').exists()).toBe(false)
    await wrapper.setProps({ value: '¥12.95' })
    expect(wrapper.get('.ag-gv').attributes('data-frame')).toBe('slice')
    // The noise is drawn from data attributes, so the element's text is always exactly the value.
    expect(wrapper.text()).toBe('¥12.95')
    expect(wrapper.get('.ag-gv-noise').attributes('aria-hidden')).toBe('true')
    vi.advanceTimersByTime(400)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.ag-gv-noise').exists()).toBe(false)
    expect(wrapper.get('.ag-gv').attributes('data-frame')).toBeUndefined()
  })

  it('changes at once with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const wrapper = mount(GlitchValue, { props: { value: 3 } })
    await wrapper.setProps({ value: 4 })
    expect(wrapper.find('.ag-gv-noise').exists()).toBe(false)
    expect(wrapper.text()).toBe('4')
  })
})
