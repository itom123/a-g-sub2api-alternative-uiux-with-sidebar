import { describe, expect, it } from 'vitest'
import { WORDS } from '../belt'
import { Grid, tallness } from '../grid'
import { createAir } from '../sky'
import type { View } from '../view'
import zh from '@/i18n/locales/zh/landing'
import en from '@/i18n/locales/en/landing'

const desk: View = { width: 1440, height: 696, cx: 720, cy: 220, radius: 154, room: { left: 440, right: 1000, top: 410, bottom: 690 } }

describe('the page behind the earth', () => {
  const grid = new Grid()
  grid.resize(desk.width, desk.height, 6, 10.5)
  const air = createAir()
  air.step(grid, desk, 0)
  air.draw(grid, desk)
  const before = grid.data.slice()
  grid.hush(desk.room)
  const weight = (data: Uint8Array, col: number, row: number) => data[(row * grid.cols + col) * 4 + 1]!

  it('leaves the lines behind the IP check as a breath, never as an empty field', () => {
    let [seen, loud] = [0, 0]
    grid.each(480, 450, 960, 650, (col, row) => { if (weight(grid.data, col, row)) seen++; loud = Math.max(loud, weight(grid.data, col, row)) })
    expect(seen).toBeGreaterThan(100)
    expect(loud).toBeLessThan(40)
    expect(weight(grid.data, 10, 10)).toBe(weight(before, 10, 10))
  })
  it('keeps the earth and its ring free', () => {
    let drawn = 0
    grid.each(desk.cx - 130, desk.cy - 130, desk.cx + 130, desk.cy + 130, (col, row) => { drawn += weight(before, col, row) })
    expect(drawn).toBe(0)
  })
  it('makes a cell a whole number of dots on every screen, both ways', () => {
    for (const sharpness of [0.75, 1, 1.25, 1.5, 2, 2.625]) for (const cw of [4.9, 6, 9]) {
      const ratio = Math.max(3, Math.round(cw * sharpness)) / cw
      const dots = tallness(cw, sharpness) * ratio
      expect(dots).toBeCloseTo(Math.round(dots), 9)
    }
  })
})

it('has every slogan in both languages, in two halves', () => {
  for (const locale of [zh, en]) for (const key of WORDS) {
    const { big, small } = (locale.home.journey as unknown as Record<string, { big: string; small: string }>)[key]!
    expect([big, small].map((text) => text.split('\n').filter(Boolean).length)).toEqual([2, 2])
  }
  expect(JSON.stringify(zh.home.journey)).not.toContain('英国')
})
