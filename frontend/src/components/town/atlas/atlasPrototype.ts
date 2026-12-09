/**
 * PROTOTYPE world for review (owner, 7 December 2026: "构想一个更巨大的地图，玩家在里面有距离和时间概念 … 沙漠 大海 大江
 * 山多 石头 森林 … 各种资源"). Deterministic: one fixed seed, so every reviewer sees the same world. It stands in for the
 * server's WorldProfile (docs/fork/HAMLET-WORLD-ATLAS.md) and shows how the contract would draw; it is not live game
 * state, it never reaches a customer, and every number in it is a demonstration parameter, not a calibrated rule.
 *
 * Shape: a continent of 96 × 96 cells with mountains towards the west and sea around it. The original 48-cell county is
 * embedded at the centre as the legacy core: its towns keep their county cells (plus the county's origin) and the
 * ground around each stays buildable. Rivers run from the high ground by steepest descent to the sea or a lake.
 */
import type { AtlasDeposit, AtlasPolicy, AtlasRoute, AtlasTown, AtlasWeather, Knowledge, QuantityBand, ResourceKind, Terrain, WorldAtlas } from './atlasContract'
import { BANDS } from './atlasContract'

export const PROTOTYPE_SIZE = 96
export const LEGACY_ORIGIN: [number, number] = [24, 24]
export const LEGACY_SIZE = 48
const SEED = 'ag-atlas-prototype-v1'

function hashText(text: string): number {
  let h = 2166136261
  for (const ch of text) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** mulberry32: a small deterministic generator. */
export function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function lattice(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const smooth = (t: number) => t * t * (3 - 2 * t)

function noise(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = smooth(x - x0)
  const fy = smooth(y - y0)
  const a = lattice(seed, x0, y0)
  const b = lattice(seed, x0 + 1, y0)
  const c = lattice(seed, x0, y0 + 1)
  const d = lattice(seed, x0 + 1, y0 + 1)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

function fbm(seed: number, x: number, y: number): number {
  let total = 0
  let weight = 0.5
  let scale = 1 / 24
  let norm = 0
  for (let octave = 0; octave < 4; octave++) {
    total += noise(seed + octave * 1013, x * scale, y * scale) * weight
    norm += weight
    weight /= 2
    scale *= 2
  }
  return total / norm
}

const NEIGHBOURS: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

const SYNTHETIC_NAMES = ['青溪', '白桥', '柳湾', '石门', '东岗', '杏花岭', '马家沟', '三河', '北坪', '南塘', '大槐', '西山', '黄土坡', '新开河', '龙王庙', '红石', '桑湖', '碧川', '银山', '石原', '芦苇荡', '鹰嘴', '盐池', '沙井', '松林', '铁岭', '渔湾', '烟墩']
const SUFFIX = ['屯', '村', '镇', '市']

export interface PrototypeOptions { policy?: AtlasPolicy; godView?: boolean }

/** The prototype world: terrain, rivers, counties, synthetic towns and the deposits the chosen town would know of. */
export function prototypeAtlas(options: PrototypeOptions = {}): WorldAtlas {
  const size = PROTOTYPE_SIZE
  const seed = hashText(SEED)
  const elevation: number[] = []
  const moisture: number[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // A continent: land in the middle, sea at the rim; a ridge raises the west.
      const dx = (x - size / 2) / (size / 2)
      const dy = (y - size / 2) / (size / 2)
      const rim = 1 - Math.min(1, Math.hypot(dx * 0.95, dy * 1.05))
      const ridge = Math.max(0, 1 - Math.abs(x - size * 0.24) / (size * 0.16)) * 0.22
      elevation.push(Math.min(1, 0.5 * fbm(seed, x, y) + 0.62 * rim + ridge - 0.12))
      moisture.push(0.65 * fbm(seed + 77, x, y) + 0.35 * (x / size))
    }
  }
  const index = (x: number, y: number) => y * size + x
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size
  const terrain: Terrain[] = elevation.map((e, i) => {
    const m = moisture[i]!
    if (e < 0.3) return 'sea'
    if (e > 0.8) return 'rock'
    if (e > 0.69) return 'mountain'
    if (e > 0.58) return m > 0.6 ? 'forest' : 'hills'
    if (e < 0.33 && m > 0.62) return 'marsh'
    if (m < 0.3) return 'desert'
    if (m > 0.62) return 'forest'
    return 'plain'
  })

  // Rivers: from the highest high ground, down the steepest way to the sea; a pit becomes a lake.
  const river = new Set<number>()
  const rivers: Array<Array<[number, number]>> = []
  const sources = elevation.map((e, i) => ({ e, i })).filter(({ i }) => terrain[i] === 'mountain').sort((a, b) => b.e - a.e)
  const chosen: number[] = []
  for (const source of sources) {
    const [sx, sy] = [source.i % size, Math.floor(source.i / size)]
    if (chosen.some((c) => Math.hypot(c % size - sx, Math.floor(c / size) - sy) < 16)) continue
    chosen.push(source.i)
    if (chosen.length >= 4) break
  }
  for (const start of chosen) {
    let x = start % size
    let y = Math.floor(start / size)
    const path: Array<[number, number]> = []
    const seen = new Set<number>()
    for (let step = 0; step < 400; step++) {
      path.push([x, y])
      seen.add(index(x, y))
      if (terrain[index(x, y)] === 'sea' || terrain[index(x, y)] === 'lake') break
      let best: [number, number] | null = null
      let lowest = Infinity
      for (const [ox, oy] of NEIGHBOURS) {
        const nx = x + ox
        const ny = y + oy
        if (!inside(nx, ny) || seen.has(index(nx, ny))) continue
        const e = elevation[index(nx, ny)]! + (ox && oy ? 0.002 : 0)
        if (e < lowest) { lowest = e; best = [nx, ny] }
      }
      if (!best) break
      if (lowest > elevation[index(x, y)]! + 0.015) {
        // A pit: the water gathers into a small lake and stops here.
        for (const [ox, oy] of [[0, 0], ...NEIGHBOURS]) if (inside(x + ox!, y + oy!) && terrain[index(x + ox!, y + oy!)] !== 'sea') terrain[index(x + ox!, y + oy!)] = 'lake'
        break
      }
      x = best[0]
      y = best[1]
    }
    if (path.length > 6) {
      rivers.push(path)
      path.forEach(([px, py]) => river.add(index(px, py)))
    }
  }
  // Plains beside a river are farmed.
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== 'plain') continue
    const x = i % size
    const y = Math.floor(i / size)
    if (NEIGHBOURS.some(([ox, oy]) => inside(x + ox * 2, y + oy * 2) && river.has(index(x + ox * 2, y + oy * 2)))) terrain[i] = 'farmland'
  }

  // Towns. The legacy county's synthetic towns keep county cells; three new counties take buildable ground.
  const towns: AtlasTown[] = []
  const draw = random(seed ^ 0x51ed)
  const buildable = (x: number, y: number) => inside(x, y) && ['plain', 'farmland', 'hills', 'forest', 'desert'].includes(terrain[index(x, y)]!)
  const place = (county: string, origin: [number, number], span: number, count: number, gap: number, legacy: boolean) => {
    for (let attempt = 0; attempt < 600 && towns.filter((t) => t.county === county).length < count; attempt++) {
      const x = origin[0] + 2 + Math.floor(draw() * (span - 4))
      const y = origin[1] + 2 + Math.floor(draw() * (span - 4))
      if (!legacy && !buildable(x, y)) continue
      if (towns.some((town) => Math.hypot(town.at[0] - x, town.at[1] - y) < gap)) continue
      const n = towns.length
      const tier = Math.min(3, Math.floor(draw() * draw() * 4.4))
      towns.push({ id: `p${n + 1}`, name: `${SYNTHETIC_NAMES[n % SYNTHETIC_NAMES.length]}${SUFFIX[tier]}`, tier, at: [x, y], county })
    }
  }
  place('legacy', LEGACY_ORIGIN, LEGACY_SIZE, 14, 5, true)
  place('north', [30, 2], 30, 4, 6, false)
  place('south', [40, 72], 26, 4, 6, false)
  place('west', [2, 36], 22, 3, 6, false)
  // The legacy core: every original town stands on buildable ground with its neighbourhood (never under water or rock).
  for (const town of towns.filter((t) => t.county === 'legacy')) {
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const x = town.at[0] + ox
      const y = town.at[1] + oy
      if (inside(x, y) && !['plain', 'farmland'].includes(terrain[index(x, y)]!)) terrain[index(x, y)] = 'plain'
    }
  }
  const mine = towns.find((t) => t.county === 'legacy')
  if (mine) mine.mine = true

  // Deposits, by what the ground holds (demonstration odds, not a design for balance).
  const odds: Array<[ResourceKind, (t: Terrain, x: number, y: number) => number, boolean]> = [
    ['coal', (t) => (t === 'mountain' || t === 'hills' ? 0.012 : 0), false],
    ['iron', (t) => (t === 'mountain' || t === 'rock' ? 0.011 : 0), false],
    ['stone', (t) => (t === 'rock' || t === 'hills' ? 0.012 : 0), false],
    ['timber', (t) => (t === 'forest' ? 0.022 : 0), true],
    ['clay', (t, x, y) => ((t === 'plain' || t === 'farmland') && NEIGHBOURS.some(([ox, oy]) => river.has(index(x + ox, y + oy))) ? 0.05 : 0), false],
    ['salt', (t, x, y) => (t === 'desert' ? 0.012 : t === 'plain' && NEIGHBOURS.some(([ox, oy]) => inside(x + ox, y + oy) && terrain[index(x + ox, y + oy)] === 'sea') ? 0.02 : 0), false],
    ['fish', (t, x, y) => ((t === 'sea' || t === 'lake') && NEIGHBOURS.some(([ox, oy]) => inside(x + ox, y + oy) && !['sea', 'lake'].includes(terrain[index(x + ox, y + oy)]!)) ? 0.03 : 0), true],
    ['grain', (t) => (t === 'farmland' ? 0.03 : 0), true],
  ]
  const roll = random(seed ^ 0xd3b0)
  const all: Array<{ id: string; kind: ResourceKind; at: [number, number]; band: QuantityBand; renews: boolean }> = []
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (const [kind, chance, renews] of odds) {
      const p = chance(terrain[index(x, y)]!, x, y)
      if (!p || roll() >= p) continue
      if (all.some((d) => d.kind === kind && Math.hypot(d.at[0] - x, d.at[1] - y) < 5)) continue
      const r = roll()
      all.push({ id: `d${all.length + 1}`, kind, at: [x, y], band: BANDS[r < 0.3 ? 1 : r < 0.62 ? 2 : r < 0.86 ? 3 : r < 0.96 ? 4 : 0]!, renews })
    }
  }

  // What the chosen town knows, by its policy (or everything, in the administrator's view of the prototype).
  const policy = options.policy ?? { explore: 'auto', trade: 'auto', reserve: 'auto' }
  const reach = policy.explore === 'none' ? 2 : policy.explore === 'far' ? 15 : 9
  const partners = mine ? nearest(towns, mine, policy.trade === 'self' ? 0 : policy.trade === 'outward' ? 6 : 3) : []
  const deposits: AtlasDeposit[] = []
  for (const deposit of all) {
    if (options.godView) {
      deposits.push({ id: deposit.id, kind: deposit.kind, knowledge: 'surveyed', at: deposit.at, band: deposit.band, renews: deposit.renews, worked: workedShare(deposit.id) })
      continue
    }
    const fromMine = mine ? Math.hypot(deposit.at[0] - mine.at[0], deposit.at[1] - mine.at[1]) : Infinity
    let knowledge: Knowledge | null = fromMine <= reach ? 'surveyed' : null
    if (!knowledge && partners.some((p) => Math.hypot(deposit.at[0] - p.at[0], deposit.at[1] - p.at[1]) <= 6)) knowledge = 'traded'
    if (!knowledge && policy.trade === 'outward' && partners.some((p) => Math.hypot(deposit.at[0] - p.at[0], deposit.at[1] - p.at[1]) <= 11)) knowledge = 'rumoured'
    if (!knowledge) continue
    if (knowledge === 'surveyed') deposits.push({ id: deposit.id, kind: deposit.kind, knowledge, at: deposit.at, band: deposit.band, renews: deposit.renews, worked: workedShare(deposit.id) })
    else {
      // Never the cell or the exact band: an area around a jittered centre, and the band ±1.
      const jitter = random(hashText(deposit.id))
      const centre: [number, number] = [deposit.at[0] + Math.round((jitter() - 0.5) * 6), deposit.at[1] + Math.round((jitter() - 0.5) * 6)]
      const at = BANDS.indexOf(deposit.band)
      deposits.push({ id: deposit.id, kind: deposit.kind, knowledge, area: { at: centre, radius: knowledge === 'traded' ? 4 : 7 }, band: knowledge === 'traded' ? [BANDS[Math.max(0, at - 1)]!, BANDS[Math.min(BANDS.length - 1, at + 1)]!] : undefined })
    }
  }
  return {
    provenance: 'prototype',
    generator: { id: SEED, version: 1 },
    size,
    unit: 'cell',
    terrain,
    elevation,
    rivers,
    counties: [
      { id: 'legacy', name: '本县', origin: LEGACY_ORIGIN, size: LEGACY_SIZE, legacy: true },
      { id: 'north', name: '北县', origin: [30, 2], size: 30, legacy: false },
      { id: 'south', name: '南县', origin: [40, 72], size: 26, legacy: false },
      { id: 'west', name: '西县', origin: [2, 36], size: 22, legacy: false },
    ],
    towns,
    deposits,
  }
}

function workedShare(id: string): number {
  return Math.round(random(hashText(`${id}:worked`))() * 70) / 100
}

function nearest(towns: AtlasTown[], from: AtlasTown, count: number): AtlasTown[] {
  return towns.filter((t) => t.id !== from.id).sort((a, b) => Math.hypot(a.at[0] - from.at[0], a.at[1] - from.at[1]) - Math.hypot(b.at[0] - from.at[0], b.at[1] - from.at[1])).slice(0, count)
}

/* Travel (demonstration parameters): hours to cross one cell on foot with a cart, by ground; rivers are forded except
   in a downpour; sea, lakes and bare rock stop a cart. Weather multiplies the time. */
export const CELL_HOURS: Record<Terrain, number> = { plain: 1, farmland: 1, desert: 2.2, forest: 1.8, hills: 2, marsh: 2.6, mountain: 4.5, rock: Infinity, sea: Infinity, lake: Infinity }
export const WEATHER_FACTOR: Record<AtlasWeather, number> = { clear: 1, rain: 1.25, downpour: 1.7, snow: 1.6, frost: 1.1, gale: 1.5, typhoon: 2 }
export const TRAVEL_MODEL = 'prototype-cart-v1'

/** Hours from one cell to every other (Dijkstra over the eight neighbours), with the way back to each. */
export function travelTimes(atlas: WorldAtlas, from: [number, number], weather: AtlasWeather): { hours: Float64Array; back: Int32Array } {
  const size = atlas.size
  const hours = new Float64Array(size * size).fill(Infinity)
  const back = new Int32Array(size * size).fill(-1)
  const river = new Set<number>()
  ;(atlas.rivers ?? []).forEach((path) => path.forEach(([x, y]) => river.add(y * size + x)))
  const cost = (i: number) => {
    const t = atlas.terrain[i]!
    let h = CELL_HOURS[t] * WEATHER_FACTOR[weather]
    if (weather === 'snow' && (t === 'mountain' || t === 'hills')) h *= 1.5
    if (river.has(i) && t !== 'sea' && t !== 'lake') h = weather === 'downpour' ? Infinity : h + 1.5
    return h
  }
  const start = from[1] * size + from[0]
  hours[start] = 0
  // A binary heap of [hours, cell].
  const heap: Array<[number, number]> = [[0, start]]
  const push = (item: [number, number]) => {
    heap.push(item)
    let i = heap.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heap[parent]![0] <= heap[i]![0]) break
      const swap = heap[parent]!
      heap[parent] = heap[i]!
      heap[i] = swap
      i = parent
    }
  }
  const pop = (): [number, number] => {
    const top = heap[0]!
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r
        if (m === i) break
        const swap = heap[m]!
        heap[m] = heap[i]!
        heap[i] = swap
        i = m
      }
    }
    return top
  }
  while (heap.length) {
    const [h, i] = pop()
    if (h > hours[i]!) continue
    const x = i % size
    const y = Math.floor(i / size)
    for (const [ox, oy] of NEIGHBOURS) {
      const nx = x + ox
      const ny = y + oy
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
      const j = ny * size + nx
      const step = ((cost(i) + cost(j)) / 2) * (ox && oy ? Math.SQRT2 : 1)
      if (!Number.isFinite(step)) continue
      if (h + step < hours[j]!) {
        hours[j] = h + step
        back[j] = i
        push([hours[j]!, j])
      }
    }
  }
  return { hours, back }
}

/** The modelled way from the origin of `times` to a cell, and its hours (null when no way is open). */
export function routeTo(atlas: WorldAtlas, times: { hours: Float64Array; back: Int32Array }, from: AtlasTown, to: AtlasTown, weather: AtlasWeather): AtlasRoute {
  const size = atlas.size
  const target = to.at[1] * size + to.at[0]
  const hours = times.hours[target]!
  const cells: Array<[number, number]> = []
  if (Number.isFinite(hours)) {
    for (let i = target; i >= 0; i = times.back[i]!) {
      cells.unshift([i % size, Math.floor(i / size)])
      if (cells.length > size * size) break
    }
  }
  return { from: from.id, to: to.id, cells, hours: Number.isFinite(hours) ? Math.round(hours * 10) / 10 : null, weather, model: TRAVEL_MODEL }
}

/** Time bands (hours) for the isochrones, nearest first. */
export const BANDS_HOURS = [8, 16, 32, 64] as const
