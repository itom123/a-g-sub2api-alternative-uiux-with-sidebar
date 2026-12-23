import { describe, expect, it } from 'vitest'
import { placeFloatingPanel, type FloatingBox } from '@/utils/floatingPanel'

// A screen with the 12px inset already taken off every side.
const screen = (width: number, height: number): FloatingBox => ({ left: 12, top: 12, right: width - 12, bottom: height - 12 })
const trigger = (left: number, top: number, width = 40, height = 40) => ({ left, top, right: left + width, bottom: top + height })

describe('placeFloatingPanel across', () => {
  it('places details next to a reading and switches to vertical space on a phone', () => {
    const input = { width: 280, naturalHeight: 200, bounds: screen(912, 500), preferSide: true, gap: 8 }
    expect(placeFloatingPanel({ ...input, anchor: trigger(310, 200) }))
      .toMatchObject({ left: 358, top: 120, side: 'right' })
    expect(placeFloatingPanel({ ...input, anchor: trigger(820, 460) }))
      .toMatchObject({ left: 532, top: 288, side: 'left' })
    expect(placeFloatingPanel({ ...input, bounds: screen(320, 640), anchor: trigger(244, 50) }))
      .toMatchObject({ left: 12, top: 98, side: 'bottom' })
  })

  it('lines its right edge up with the trigger when that fits', () => {
    const placement = placeFloatingPanel({ anchor: trigger(300, 100), width: 192, naturalHeight: 200, bounds: screen(390, 844) })
    expect(placement.left).toBe(340 - 192)
    expect(placement.width).toBe(192)
  })

  it('keeps the audit\'s Users column menu inside a 390px phone (it opened at x = -36)', () => {
    const placement = placeFloatingPanel({ anchor: { left: 116, right: 156, top: 165, bottom: 201 }, width: 192, naturalHeight: 400, bounds: screen(390, 844) })
    expect(placement.left).toBe(12)
    expect(placement.left + placement.width).toBeLessThanOrEqual(378)
  })

  it('moves a start-aligned panel left at the right edge instead of running off it', () => {
    const placement = placeFloatingPanel({ anchor: trigger(300, 100), width: 200, naturalHeight: 100, bounds: screen(390, 844), align: 'start' })
    expect(placement.left).toBe(378 - 200)
  })

  it('narrows a panel wider than the screen to the usable width', () => {
    const placement = placeFloatingPanel({ anchor: trigger(100, 100), width: 600, naturalHeight: 100, bounds: screen(320, 740) })
    expect(placement.width).toBe(296)
    expect(placement.left).toBe(12)
  })
})

describe('placeFloatingPanel down', () => {
  it('opens below when the whole panel fits there', () => {
    const placement = placeFloatingPanel({ anchor: trigger(100, 100), width: 200, naturalHeight: 300, bounds: screen(390, 844), gap: 4 })
    expect(placement).toMatchObject({ side: 'bottom', top: 144 })
    expect(placement.maxHeight).toBe(832 - 144)
  })

  it('opens above when only the room above holds it', () => {
    const placement = placeFloatingPanel({ anchor: trigger(100, 500), width: 200, naturalHeight: 300, bounds: screen(390, 640), gap: 4 })
    expect(placement.side).toBe('top')
    expect(placement.top).toBe(500 - 4 - 300)
  })

  it('caps a panel taller than either side to the roomier side, so the list scrolls inside it', () => {
    // The audit's short-select case: 360x480, a trigger at 205-245, a 358px list.
    const placement = placeFloatingPanel({ anchor: trigger(15, 205, 200, 40), width: 200, naturalHeight: 358, bounds: screen(360, 480), gap: 4 })
    expect(placement).toMatchObject({ side: 'bottom', top: 249, maxHeight: 219 })
    expect(placement.top + placement.maxHeight).toBeLessThanOrEqual(468)
  })

  it('caps the Users filter menu (898px of filters) to the screen', () => {
    const placement = placeFloatingPanel({ anchor: { left: 69, right: 105, top: 165, bottom: 201 }, width: 240, naturalHeight: 898, bounds: screen(390, 844), maxHeight: 480, gap: 4 })
    expect(placement.maxHeight).toBe(480)
    expect(placement.top + placement.maxHeight).toBeLessThanOrEqual(832)
    expect(placement.left).toBeGreaterThanOrEqual(12)
  })

  it('covers the trigger when neither side has a usable band', () => {
    const placement = placeFloatingPanel({ anchor: trigger(100, 80), width: 200, naturalHeight: 300, bounds: screen(390, 200), gap: 4 })
    expect(placement.side).toBe('over')
    expect(placement.maxHeight).toBe(176)
    expect(placement.top).toBe(12)
  })

  it('keeps a panel on screen when its trigger has scrolled below the fold', () => {
    const placement = placeFloatingPanel({ anchor: trigger(100, 900), width: 200, naturalHeight: 300, bounds: screen(390, 844), gap: 4 })
    expect(placement.top).toBeGreaterThanOrEqual(12)
    expect(placement.top + Math.min(300, placement.maxHeight)).toBeLessThanOrEqual(832)
  })
})
