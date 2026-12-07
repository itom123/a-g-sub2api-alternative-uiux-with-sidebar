import { describe, expect, it } from 'vitest'
import { isStacked, segmentLayout } from '../segmentedFit'

// Owner, 6 December 2026: a segmented label never breaks onto two lines; the control takes more rows instead.
describe('segmentLayout', () => {
  it('keeps one row when every label fits', () => {
    expect(segmentLayout(5, 50, 300)).toBeNull()
  })

  it('puts seven date ranges in balanced rows, the short last row spanning the width', () => {
    // 264px wide, widest label 86px: three fit, so 3 + 3 + 1, the last one across all three columns.
    expect(segmentLayout(7, 86, 264)).toEqual({ columns: 3, spans: [1, 1, 1, 1, 1, 1, 3] })
  })

  it('lowers the column count while the rows stay the same', () => {
    // Three fit, but four segments need two rows either way: two and two.
    expect(segmentLayout(4, 95, 300)).toEqual({ columns: 2, spans: [1, 1, 1, 1] })
  })

  it('shares a shorter last row across the whole width', () => {
    // Four fit: 4 + 3 becomes 12 tracks, full rows spanning 3 and the last row 4.
    expect(segmentLayout(7, 70, 300)).toEqual({ columns: 12, spans: [3, 3, 3, 3, 4, 4, 4] })
  })
})

describe('isStacked', () => {
  // Owner, 7 December 2026: "huge horizontal bars … too big, but does little" — a layout of one segment per row is
  // never used; the control falls back to caption labels, then to one scrollable row.
  it('recognises a layout that would put every segment on its own row', () => {
    expect(isStacked(segmentLayout(2, 200, 242), 2)).toBe(true)
    expect(isStacked(segmentLayout(4, 95, 300), 4)).toBe(false)
    expect(isStacked(segmentLayout(2, 50, 300), 2)).toBe(false)
  })
})
