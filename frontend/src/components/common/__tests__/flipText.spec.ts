import { describe, expect, it } from 'vitest'
import { flipCells } from '../flipText'

describe('flipCells', () => {
  it('flips only the characters that changed, lined up from the right', () => {
    const cells = flipCells('19,026', '19,031', true)
    expect(cells.map((cell) => cell.char).join('')).toBe('19,031')
    expect(cells.filter((cell) => cell.from !== null).map((cell) => `${cell.from}>${cell.char}`)).toEqual(['2>3', '6>1'])
  })
  it('lets new leading characters appear without a flip when a figure grows', () => {
    const cells = flipCells('999', '1,000', true)
    expect(cells.map((cell) => cell.from)).toEqual([null, null, '9', '9', '9'])
  })
  it('staggers from the right and keeps keys stable by place', () => {
    const cells = flipCells('1.18B', '1.21B', true)
    expect(cells.map((cell) => cell.key)).toEqual(['r4', 'r3', 'r2', 'r1', 'r0'])
    const flipping = cells.filter((cell) => cell.from !== null)
    expect(flipping.map((cell) => cell.delay)).toEqual([28, 0])
  })
  it('never animates when motion is off or nothing changed', () => {
    expect(flipCells('12', '34', false).every((cell) => cell.from === null)).toBe(true)
    expect(flipCells('12', '12', true).every((cell) => cell.from === null)).toBe(true)
  })
})
