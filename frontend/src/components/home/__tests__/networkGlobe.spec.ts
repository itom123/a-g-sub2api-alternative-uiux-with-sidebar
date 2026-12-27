import { describe, expect, it, vi } from 'vitest'
import { arc, circle, CITIES, createGlobe, facing, LINES } from '../networkGlobe'
import { landMask, landRows } from '../landDots'

const at = (mask: Uint8Array, lat: number, lon: number) => mask[Math.floor(90 - lat) * 360 + Math.floor(lon + 180)]

describe('the turning earth', () => {
  it('knows land from sea', () => {
    const mask = landMask()
    // Sahara, Kansas, Siberia, the outback; then four oceans.
    expect([[23, 10], [38.5, -98], [62, 100], [-25, 133]].map(([lat, lon]) => at(mask, lat!, lon!))).toEqual([1, 1, 1, 1])
    expect([[0, -30], [0, -150], [-30, 80], [85, 0]].map(([lat, lon]) => at(mask, lat!, lon!))).toEqual([0, 0, 0, 0])
  })

  it('draws the land as twelve thousand dots, a third of the globe', () => {
    const dots = landRows().reduce((sum, row) => sum + row.turns.length / 2, 0)
    const all = Array.from({ length: 180 }, (_, i) => Math.round(360 * Math.cos(((89.5 - i) * Math.PI) / 180))).reduce((a, b) => a + b, 0)
    expect(dots / all).toBeGreaterThan(0.27)
    expect(dots / all).toBeLessThan(0.33)
  })

  it('connects the six planned cities, each of them, and names no host', () => {
    expect(CITIES.map((city) => city.code).sort()).toEqual(['AMS', 'LAX', 'LON', 'OSA', 'SHA', 'SIN'])
    const linked = new Set(LINES.flat())
    expect([...linked].sort()).toEqual(['AMS', 'LAX', 'LON', 'OSA', 'SHA', 'SIN'])
    expect(JSON.stringify([CITIES, LINES])).not.toMatch(/\d+\.\d+\.\d+\.\d+|https?:|getag/)
  })

  it('draws a plan of its own, also when two of its places are one', () => {
    const calls: string[] = []
    vi.stubGlobal('Path2D', class { moveTo() {} arc() {} })
    const context = new Proxy({} as Record<string, unknown>, {
      get: (_, name) => (name === 'measureText' ? (text: string) => ({ width: text.length * 7 }) : (...values: unknown[]) => {
        if (name === 'fillText') calls.push(String(values[0]))
        for (const value of values) if (typeof value === 'number') expect(Number.isNaN(value)).toBe(false)
      }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D
    const draw = createGlobe({
      cities: [{ code: 'YOU', lat: 51.51, lon: -0.13, main: true, note: '203.0.113.24' }, { code: 'LON', lat: 51.51, lon: -0.13 }, { code: 'NYC', lat: 40.71, lon: -74.01 }],
      lines: [['LON', 'YOU'], ['NYC', 'YOU']],
    })
    draw(context, 960, 480, 1, { ink: '', paper: '', line: '', ghostA: '', ghostB: '', font: '' }, { time: 2, phase: 'rest', tick: 0, still: true, ...facing(51.51, -0.13) })
    expect(calls).toEqual(expect.arrayContaining(['YOU', '203.0.113.24', 'LON']))
    vi.unstubAllGlobals()
  })

  it('leaves the ground to the graphics card when that draws it, and tells it which signals have arrived', () => {
    const calls = { names: [] as string[], paths: 0 }
    vi.stubGlobal('Path2D', class { constructor() { calls.paths++ } moveTo() {} arc() {} })
    const context = new Proxy({} as Record<string, unknown>, {
      get: (_, name) => (name === 'measureText' ? (text: string) => ({ width: text.length * 7 }) : (...values: unknown[]) => { if (name === 'fillText') calls.names.push(String(values[0])) }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D
    const ink = { ink: '', paper: '', line: '', ghostA: '', ghostB: '', font: '' }
    const draw = createGlobe()
    const arrived = Array.from({ length: 60 }, (_, i) => draw(context, 960, 480, 1, ink, { time: i / 6, phase: 'rest', tick: 0, still: true, deep: true, turn: 0, tilt: 0.4, quakes: [{ angle: 1, front: 40, power: 1 }] })).flat()
    expect(calls.paths).toBe(0)
    expect(calls.names).toContain('LON')
    expect(arrived.length).toBeGreaterThan(0)
    for (const { at: [x, y, z], age } of arrived) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(1)
      expect(age).toBeGreaterThanOrEqual(0)
      expect(age).toBeLessThanOrEqual(1)
    }
    draw(context, 960, 480, 1, ink, { time: 1, phase: 'rest', tick: 0, still: true })
    expect(calls.paths).toBeGreaterThan(0)
    vi.unstubAllGlobals()
  })

  it('never lets a city cover the mark of the visitor, near any of the six cities', () => {
    vi.stubGlobal('Path2D', class { moveTo() {} arc() {} })
    const six = [['LON', 51.51, -0.13], ['NYC', 40.71, -74.01], ['PAO', 37.44, -122.14], ['TYO', 35.68, 139.77], ['SIN', 1.35, 103.82], ['SAO', -23.55, -46.63]] as const
    for (const [near, lat, lon] of six) for (const reach of [100, 350]) for (const [wide, size] of [[960, 480], [358, 280]] as const) {
      const marks: number[][] = []
      const names: string[] = []
      let colour = ''
      const context = new Proxy({} as Record<string, unknown>, {
        get: (_, name) => (name === 'measureText' ? (text: string) => ({ width: text.length * 7 }) : (...values: number[]) => {
          if (name === 'fillText') names.push(String(values[0]))
          // Every mark stands on its own patch of paper, and nothing else is filled with paper.
          if (name === 'fillRect' && colour === 'paper') marks.push(values)
        }),
        set: (_, name, value) => { if (name === 'fillStyle') colour = value; return true },
      }) as unknown as CanvasRenderingContext2D
      createGlobe({ cities: [{ code: 'YOU', lat: lat + 0.4, lon, main: true, reach }, ...six.map(([code, a, b]) => ({ code, lat: a, lon: b }))], lines: [] })(
        context, wide, size, 1, { ink: 'ink', paper: 'paper', line: 'line', ghostA: '', ghostB: '', font: '' }, { time: 2, phase: 'rest', tick: 0, still: true, ...facing(lat, lon) })
      const you = marks.at(-1)!
      for (const other of marks.slice(0, -1)) {
        const apart = other[0]! + other[2]! <= you[0]! || you[0]! + you[2]! <= other[0]! || other[1]! + other[3]! <= you[1]! || you[1]! + you[3]! <= other[1]!
        expect(apart, `${near} ${reach} ${wide}`).toBe(true)
      }
      expect(names, `${near} keeps its name`).toContain(near)
    }
    vi.unstubAllGlobals()
  })

  it('draws a circle whose every point is as far away as it says', () => {
    for (const [lat, lon, reach] of [[40.4, -97.1, 2250], [-33.4, 137.3, 2050], [80, 10, 1500]] as const) {
      const at = [Math.cos(lat * Math.PI / 180) * Math.sin(lon * Math.PI / 180), Math.sin(lat * Math.PI / 180), Math.cos(lat * Math.PI / 180) * Math.cos(lon * Math.PI / 180)]
      for (const point of circle(lat, lon, reach)) expect(6371 * Math.acos(point[0] * at[0]! + point[1] * at[1]! + point[2] * at[2]!)).toBeCloseTo(reach, 3)
    }
  })

  it('lifts a line off the ground and lands it in both cities', () => {
    const points = arc([1, 0, 0], [0, 0, 1], 20)
    const height = points.map(([x, y, z]) => Math.hypot(x, y, z))
    expect(height[0]).toBeCloseTo(1)
    expect(height[20]).toBeCloseTo(1)
    expect(Math.max(...height)).toBe(height[10])
    expect(height[10]).toBeGreaterThan(1.05)
  })
})
