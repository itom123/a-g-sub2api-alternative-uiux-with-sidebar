import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chart } from 'chart.js'
import { recoverChartSize } from '../chartSizeRecovery'

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks() })

function fixture(width = 310) {
  const parent = document.createElement('div')
  const canvas = document.createElement('canvas')
  parent.appendChild(canvas); document.body.appendChild(parent)
  Object.defineProperties(parent, { clientWidth: { value: width }, clientHeight: { value: 240 } })
  const resize = vi.fn()
  return { canvas, resize, chart: { canvas, ctx: {}, resize } as unknown as Chart }
}

describe('stale zero-size chart delivery', () => {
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
