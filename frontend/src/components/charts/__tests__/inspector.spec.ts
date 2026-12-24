import { describe, expect, it } from 'vitest'

import { pairedLines, seriesLine } from '../inspector'

const plain = (line: string) => line.replace(/\u00a0/g, '_')

describe('chart inspector', () => {
  it('ends the figures of a moment on one edge, so the names start on one edge', () => {
    const dataPoints = [120000, 64000, 501].map((y) => ({ parsed: { y } }))
    const lines = dataPoints.map((point, index) =>
      seriesLine({ ...point, dataset: { label: `user-${index}` }, chart: { tooltip: { dataPoints } } }, (value) => value.toLocaleString('en')))
    expect(lines.map(plain)).toEqual(['120,000_ user-0', '_64,000_ user-1', '____501_ user-2'])
  })

  it('reads a series alone where no inspector is open, and an absent value as nothing used', () => {
    expect(plain(seriesLine({ parsed: { y: null }, dataset: { label: 'model' } }, String))).toBe('0_ model')
    expect(plain(seriesLine({ parsed: { y: 7 }, dataset: {} }, String))).toBe('7_ ')
  })

  it('sets names and figures under each other', () => {
    expect(pairedLines([['Actual', '¥9.2500'], ['Standard', '¥12.3300']]).map(plain)).toEqual(['Actual__ _¥9.2500', 'Standard ¥12.3300'])
  })
})
