import { describe, expect, it } from 'vitest'
import { balancedColumns } from '../useToolbarFit'

describe('balancedColumns', () => {
  it.each([
    [6, 4, 3], // six filters where four fit: two rows of three, not four and two
    [4, 4, 4],
    [4, 3, 2], // four buttons where three fit: two rows of two
    [7, 4, 4], // seven: four and three (the last row shares its width)
    [6, 2, 2],
    [5, 1, 1],
    [3, 0, 1], // nothing fits: one per row
  ])('lays %i boxes on %i columns that fit as %i columns', (count, fit, expected) => {
    expect(balancedColumns(count, fit)).toBe(expected)
  })
})
