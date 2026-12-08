import { describe, expect, it, vi } from 'vitest'
import type { Chart, Scale } from 'chart.js'
import { createGutterGroup, fitGutter, fitValueLabels, gutterWidth, leaveGutter } from '../chartGutters'

const chart = (width = 800) => ({ width, canvas: { isConnected: true }, ctx: {}, update: vi.fn() }) as unknown as Chart & { update: ReturnType<typeof vi.fn> }
const axis = (owner: Chart, measured: number) => ({ chart: owner, width: measured }) as unknown as Scale

describe('measured value-axis gutters', () => {
  it('gives every chart of a group the widest measured label, never less than the floor', () => {
    const group = createGutterGroup()
    const a = chart()
    const b = chart()
    const first = axis(a, 40)
    fitGutter(group, first, 56)
    expect(first.width).toBe(56)
    // `200.00M` in the interface face measures about 71px with its tick and padding: the whole group widens.
    const wide = axis(b, 71)
    fitGutter(group, wide, 56)
    expect(wide.width).toBe(71)
    expect(gutterWidth(group, 56, 800)).toBe(71)
    // …and the chart laid out with the narrower gutter is laid out again.
    return new Promise<void>((resolve) => requestAnimationFrame(() => { expect(a.update).toHaveBeenCalledWith('none'); expect(b.update).not.toHaveBeenCalled(); resolve() }))
  })

  it('keeps the entire measured label on a narrow chart, and forgets destroyed charts', () => {
    const group = createGutterGroup()
    const small = chart(120)
    const label = axis(small, 90)
    fitGutter(group, label, 30)
    expect(label.width).toBe(90)
    leaveGutter(group, small)
    expect(gutterWidth(group, 30, 800)).toBe(30)
  })

  it('retains the full text need when the chart library already constrained the fitted scale', () => {
    const group = createGutterGroup()
    const owner = chart(300)
    const fitted = Object.assign(axis(owner, 100), {
      options: { ticks: { padding: 6 }, grid: { tickLength: 8 } },
      _getLabelSizes: () => ({ widest: { width: 180 } }),
    })
    fitGutter(group, fitted, 56)
    expect(fitted.width).toBe(200)
  })

  it('protects standalone labels while leaving deliberately hidden ticks alone', () => {
    const fitted = Object.assign(axis(chart(280), 100), {
      options: { ticks: { padding: 6, display: true }, grid: { tickLength: 8 } },
      _getLabelSizes: () => ({ widest: { width: 180 } }),
    })
    fitValueLabels(fitted)
    expect(fitted.width).toBe(200)
    fitted.width = 0
    fitted.options.ticks.display = false
    fitValueLabels(fitted)
    expect(fitted.width).toBe(0)
  })
})
