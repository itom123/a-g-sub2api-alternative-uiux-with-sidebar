import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chart } from 'chart.js'
import { recoverChartSize, settleDeferredResize } from '../chartSizeRecovery'

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks() })

function fixture(width = 310, aspectRatio?: number) {
  const parent = document.createElement('div')
  const canvas = document.createElement('canvas')
  parent.appendChild(canvas); document.body.appendChild(parent)
  Object.defineProperties(parent, { clientWidth: { value: width }, clientHeight: { value: 240 } })
  const resize = vi.fn()
  const getMaximumSize = vi.fn(() => ({ width, height: aspectRatio ? width / aspectRatio : 240 }))
  return { canvas, resize, getMaximumSize, chart: { canvas, ctx: {}, resize,
    platform: { getMaximumSize }, options: { maintainAspectRatio: !!aspectRatio }, aspectRatio,
  } as unknown as Chart }
}

describe('stale chart size delivery', () => {
  it('reads the recovered container once on a later frame, without replaying stale dimensions', () => {
    const callbacks: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.push(callback); return callbacks.length })
    const { chart, resize } = fixture()
    recoverChartSize(chart, { width: 0, height: 240 })
    recoverChartSize(chart, { width: 0, height: 240 })
    expect(callbacks).toHaveLength(1)
    expect(resize).not.toHaveBeenCalled()
    callbacks[0](0)
    expect(resize).toHaveBeenCalledTimes(1)
    expect(resize).toHaveBeenCalledWith()
  })

  it.each([{ width: 220, height: 240 }, { width: 420, height: 240 }, { width: 310, height: 180 }])(
    'recovers an old positive observer size: %o', size => {
      let callback: FrameRequestCallback = () => {}
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation(next => { callback = next; return 1 })
      const { chart, resize } = fixture()
      recoverChartSize(chart, size)
      expect(resize).not.toHaveBeenCalled()
      callback(0)
      expect(resize).toHaveBeenCalledTimes(1)
      expect(resize).toHaveBeenCalledWith()
    },
  )

  it('respects the chart platform box model, aspect ratio and subpixel rounding', () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame')
    const { chart, canvas, getMaximumSize } = fixture(310, 2)
    recoverChartSize(chart, { width: 309.5, height: 155 })
    expect(getMaximumSize).toHaveBeenCalledWith(canvas, undefined, undefined, 2)
    expect(frame).not.toHaveBeenCalled()
  })

  it('leaves valid resizes and genuinely hidden containers alone', () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame')
    recoverChartSize(fixture().chart, { width: 310, height: 240 })
    recoverChartSize(fixture(0).chart, { width: 0, height: 240 })
    expect(frame).not.toHaveBeenCalled()
  })

  it('does not resize a removed chart', () => {
    let callback: FrameRequestCallback = () => {}
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(next => { callback = next; return 1 })
    const { chart, canvas, resize } = fixture()
    recoverChartSize(chart, { width: 0, height: 240 })
    canvas.remove()
    callback(0)
    expect(resize).not.toHaveBeenCalled()
  })
})

describe("a resize held back by an animation's last frame", () => {
  function held(width = 1087) {
    const parent = document.createElement('div')
    const canvas = document.createElement('canvas')
    parent.appendChild(canvas); document.body.appendChild(parent)
    const chart = { canvas, ctx: {}, _resizeBeforeDraw: { width, height: 260 } as { width: number; height: number } | null, draw: vi.fn() }
    chart.draw.mockImplementation(() => { chart._resizeBeforeDraw = null })
    return chart
  }

  it("applies it through Chart.js's own draw on the next frame, once", () => {
    const callbacks: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.push(callback); return callbacks.length })
    const chart = held()
    settleDeferredResize(chart as unknown as Chart)
    settleDeferredResize(chart as unknown as Chart)
    expect(callbacks).toHaveLength(1)
    expect(chart.draw).not.toHaveBeenCalled()
    callbacks[0](0)
    expect(chart.draw).toHaveBeenCalledTimes(1)
    expect(chart._resizeBeforeDraw).toBeNull()
  })

  it('does nothing when no resize is waiting, when a later draw applied it, or when the chart was removed', () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame')
    const settled = held(); settled._resizeBeforeDraw = null
    settleDeferredResize(settled as unknown as Chart)
    expect(frame).not.toHaveBeenCalled()
    frame.mockRestore()
    const callbacks: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.push(callback); return callbacks.length })
    const applied = held(), removed = held()
    settleDeferredResize(applied as unknown as Chart)
    settleDeferredResize(removed as unknown as Chart)
    applied._resizeBeforeDraw = null
    removed.canvas.remove()
    callbacks.forEach(callback => callback(0))
    expect(applied.draw).not.toHaveBeenCalled()
    expect(removed.draw).not.toHaveBeenCalled()
  })
})
