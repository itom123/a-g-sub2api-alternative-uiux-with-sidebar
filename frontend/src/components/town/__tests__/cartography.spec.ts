import { describe, expect, it } from 'vitest'
import { SETTLEMENT_SYMBOLS, cellDistance, dealingsOf, distanceText, gridRef, panView, project, settlementMark, settlementSymbol, symbolSize, viewAt } from '../cartography'

describe('county cartography', () => {
  it('names squares across then down, A–H and 1–8', () => {
    expect(gridRef(0, 0, 48)).toBe('A1')
    expect(gridRef(47, 47, 48)).toBe('H8')
    expect(gridRef(13, 40, 48)).toBe('C7')
  })

  it('measures in cells, never kilometres', () => {
    expect(cellDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(distanceText(9.44)).toBe('9.4')
    expect(distanceText(12.6)).toBe('13')
  })

  it('keeps the zoomed window in the field, or a rim past it, and projects towns into it', () => {
    expect(viewAt(48, 1, 10, 10)).toEqual({ side: 48, x: 0, y: 0 })
    const zoomed = viewAt(48, 2, 0, 47, 2)
    expect(zoomed).toEqual({ side: 24, x: -2, y: 26 })
    expect(panView(zoomed, 48, 100, -100, 2)).toEqual({ side: 24, x: -2, y: 26 })
    expect(project(zoomed, 10, 38)).toEqual({ left: 50, top: 50, inside: true })
    expect(project(zoomed, 40, 38).inside).toBe(false)
  })

  it('draws the latest dealings between towns on the map, once per pair and kind', () => {
    const towns = [{ id: 'a', name: '甲' }, { id: 'b', name: '乙' }] as never
    const news = [
      { at: '', kind: 'aidSent', from: '甲', to: '乙' },
      { at: '', kind: 'aidSent', from: '甲', to: '乙' },
      { at: '', kind: 'barter', from: '乙', to: '甲' },
      { at: '', kind: 'tradeSent', from: '甲', to: '丙' },
    ] as never
    expect(dealingsOf({ towns, news }).map((d) => `${d.from}${d.to}${d.kind}`)).toEqual(['abaid', 'babarter'])
  })

  it('signs settlements by tier', () => {
    expect([0, 1, 2, 3].map(settlementSymbol)).toEqual(['hamlet', 'village', 'town', 'city'])
    // Twelve levels, each its own sign; past 城市 a mark inside the city's frame, larger with each level.
    const all = Array.from({ length: 12 }, (_, i) => settlementSymbol(i))
    expect(new Set(all).size).toBe(12)
    expect(all).toEqual([...SETTLEMENT_SYMBOLS])
    expect(settlementSymbol(99)).toBe('ultimate')
    for (let tier = 0; tier < 4; tier++) expect(settlementMark(tier, 7, 7, 11)).toBe('')
    const marks = Array.from({ length: 8 }, (_, i) => settlementMark(i + 4, 7, 7, 11))
    expect(marks.every((d) => d.startsWith('M'))).toBe(true)
    expect(new Set(marks).size).toBe(8)
    for (let tier = 1; tier < 12; tier++) expect(symbolSize(tier)).toBeGreaterThan(symbolSize(tier - 1))
  })
})
