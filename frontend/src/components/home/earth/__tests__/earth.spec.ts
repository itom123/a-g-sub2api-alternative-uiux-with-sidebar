import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROUND, STEP } from '../../journey/belt'
import { PLAN, STRIKES, strikes } from '../../journey/strikes'
import { landMask, landRows } from '../../landDots'
import { reachOf, STAY } from '..'
import { LANDS, readable, SEAS } from '../lands'
import { lights } from '../lights'
import { FIRE, ROOM, SIGNS, WATER, WAVE } from '../matisse'
import { CITIES } from '../../networkGlobe'
import { place, sunAt } from '../sun'

const HOME = resolve(__dirname, '../..')
const km = (a: number[], b: number[]) => 6371 * Math.acos(Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!))
const degrees = ([x, y, z]: number[]) => [Math.asin(y!) * 180 / Math.PI, Math.atan2(x!, z!) * 180 / Math.PI]

describe('the earth keeps everybody incognito', () => {
  const files = [...readdirSync(resolve(HOME, 'earth')).filter((name) => name.endsWith('.ts')).map((name) => `earth/${name}`), 'journey/strikes.ts', 'NetworkGlobe.vue', 'EarthJourney.vue']
  it.each(files)('%s asks nobody, keeps nothing and reads nothing back', (file) => {
    const code = readFileSync(resolve(HOME, file), 'utf8')
    // No request, no storage, no place of the reader, no name or picture of the graphics card (that is how browsers are told apart).
    expect(code).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|https?:|localStorage|sessionStorage|indexedDB|\.cookie|geolocation|getTimezoneOffset|resolvedOptions|navigator\.|readPixels|toDataURL|toBlob|getImageData|UNMASKED|debug_renderer/)
    // And nothing of ours: the API of this site is not asked either.
    expect(code).not.toMatch(/@\/api|useApiStatus|\/api\//)
  })
  it('lights the cities of the whole world alike', () => {
    const all = lights()
    expect(all.length / 3).toBe(1800)
    for (let i = 0; i < all.length; i += 3) {
      expect(Math.abs(all[i]!)).toBeLessThanOrEqual(72)
      expect(Math.abs(all[i + 1]!)).toBeLessThanOrEqual(180)
    }
    const near = (lat: number, lon: number) => { for (let i = 0; i < all.length; i += 3) if (km(place(all[i]!, all[i + 1]!), place(lat, lon)) < 60) return true; return false }
    for (const [lat, lon] of [[31.2, 121.5], [51.5, -0.1], [-23.5, -46.6], [6.5, 3.4], [28.6, 77.2], [-33.9, 151.2]] as const) expect(near(lat, lon)).toBe(true)
  })
})

describe('the strikes', () => {
  it('fall in the open sea, far from every coast and every city', () => {
    const land = landRows().flatMap(({ sin, cos, turns }) => Array.from({ length: turns.length / 2 }, (_, i) => [cos * turns[i * 2]!, sin, cos * turns[i * 2 + 1]!]))
    const all = lights()
    const cities = Array.from({ length: all.length / 3 }, (_, i) => place(all[i * 3]!, all[i * 3 + 1]!))
    for (const { at, lat, lon } of STRIKES) {
      expect(Math.min(...land.map((dot) => km(dot, at))), `land near ${lat} ${lon}`).toBeGreaterThan(900)
      expect(Math.min(...cities.map((city) => km(city, at))), `a city near ${lat} ${lon}`).toBeGreaterThan(1100)
    }
  })
  it('come between two slogans, near the rim, in pairs left and right', () => {
    expect(new Set(STRIKES.map(({ when }) => when % STEP < 1e-9 || STEP - (when % STEP) < 1e-9))).toEqual(new Set([true]))
    for (const { away } of PLAN) expect(Math.abs(away)).toBeGreaterThan(50)
    expect(PLAN.filter(({ away }) => away > 0)).toHaveLength(PLAN.length / 2)
  })
  it('are the same in every round, fall before they hit, and end', () => {
    const { when, life } = STRIKES[0]!
    expect(strikes(when - 0.5)[0]!.age).toBeCloseTo(-0.5)
    expect(strikes(when + 1)[0]!.age).toBeCloseTo(1)
    expect(strikes(when + 1 + ROUND)[0]!.age).toBeCloseTo(1)
    expect(strikes(when + life + STAY + 0.1).some(({ at }) => at === STRIKES[0]!.at)).toBe(false)
    for (let at = 0; at < ROUND; at += 0.1) expect(strikes(at).length).toBeLessThanOrEqual(3)
    const run = [0, 1, 3, 6].map((age) => reachOf({ stage: 3, age, life: 10 }))
    expect(run.map(({ front }) => front)).toEqual([...run.map(({ front }) => front)].sort((a, b) => a - b))
    expect(reachOf({ stage: 3, age: 9.9, life: 10 }).power).toBe(0)
  })
})

describe('the sun', () => {
  it('stands where it really is, from the time alone', () => {
    const at = (time: string) => degrees(sunAt(Date.parse(time) / 1000))
    const [summer, winter, spring] = [at('2026-06-21T12:00:00Z'), at('2026-12-21T12:00:00Z'), at('2026-03-20T14:46:00Z')]
    expect(summer[0]).toBeCloseTo(23.4, 0)
    expect(winter[0]).toBeCloseTo(-23.4, 0)
    expect(Math.abs(spring[0]!)).toBeLessThan(0.3)
    // At noon in Greenwich it stands over Greenwich, within the few degrees of the equation of time.
    for (const [, lon] of [summer, winter]) expect(Math.abs(lon!)).toBeLessThan(1.5)
    expect(at('2026-06-21T00:00:00Z')[1]! * Math.sign(at('2026-06-21T00:00:00Z')[1]!)).toBeGreaterThan(178)
  })
})

describe('the signs of EVA Matisse', () => {
  it('are pictures of what the earth writes, and never the font', () => {
    const asked = [FIRE, WATER, WAVE, ...LANDS, ...Object.values(SEAS), ...CITIES.map(({ name }) => name!)].join('')
    for (const sign of asked) expect(SIGNS, sign).toContain(sign)
    expect(new Set(SIGNS).size).toBe([...SIGNS].length)
    expect(ROOM).toHaveLength([...SIGNS].length * 2)
    // Owner's licence, one PC: neither the file nor its name in a style may come into the site.
    const all = (at: string): string[] => readdirSync(at, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? all(resolve(at, one.name)) : [resolve(at, one.name)]))
    expect(all(resolve(HOME, '../../../public')).concat(all(HOME)).filter((file) => /matisse.*\.(ttf|otf|woff2?|ttc)$/i.test(file))).toEqual([])
  })
  it('names a place where it is, and nothing where people disagree', () => {
    const called = readable(landMask())
    const at = (lat: number, lon: number) => { const i = Math.floor(90 - lat) * 360 + Math.floor(lon + 180); return LANDS[called[i * 2]!] || SEAS[called[i * 2 + 1]!] || '' }
    expect([at(35, 105), at(40, -100), at(-10, -55), at(62, 100), at(47, 2), at(-25, 133), at(27, 17)]).toEqual(['中国', 'アメリカ', 'ブラジル', 'ロシア', 'フランス', 'オーストラリア', 'リビア'])
    expect([at(0, -150), at(-10, -20), at(-20, 80), at(85, 0)]).toEqual(['太平洋', '大西洋', 'インド洋', '北極海'])
    for (const [lat, lon] of [[23.5, 121], [45.2, 34.5], [34, 76], [28, 94], [31.5, 35], [15, 114], [25, -13]] as const) expect(at(lat, lon), `${lat} ${lon}`).toBe('')
    expect(LANDS.join()).not.toMatch(/台湾|香港|マカオ|領|共和国/)
  })
})
