/**
 * The land plan (地形布局): the town's land drawn into the town itself, on one level (owner, 9 December 2026:
 * "landscape should be part of the city, not just ornaments outside the plain fields"; "the biggest problem
 * is the ratio"; "keep [the same level simple design] but include thinking of 水陆空 on that basis").
 *
 * From the town's geography (`geography.ts`) this module lays out, cell by cell over the 64 × 64 square, a
 * river with its banks and bridges, the sea with its shallows, beach and harbour, ridge traces of rock with
 * woods at their foot, knolls ringed by terraces, dunes and a dry wadi, marsh pools and reed beds, woods,
 * fields and shelterbelts, a canal, and the town's terminals: a jetty, wharf or port on navigable water, and
 * an airstrip where a level strip of dry land is free. It writes the plan into the game world itself: open
 * water is water, a ridge, a dune, a reed bed, a beach or the airstrip is ground nothing is built on, a
 * bridge or a quay is road, woods are trees and a ridge's foot has stone to quarry. So the official (and the
 * player) builds only where the land lets them, and reaches a far bank over a bridge.
 *
 * Ratios, chosen for the game (1 cell ≈ 9.8 m, `iso.ts`): a home is 1–2 cells, a street 1, a city block
 * 4–6; a river 5 cells wide on a river plain (a 50 m river, as wide as a block) or 3 for a stream, with
 * 1-cell banks; a mountain valley floor 20–26 cells between ridge traces that fill the rest of the square;
 * a knoll 6–12 across with 3 cells of terraces; a dune field's crests 3–8 apart; a pool 2–6; a grove 6–20; a
 * field 6 × 4; a quay 3 (a jetty), 7 (a wharf) or 12 (a port); a breakwater 6 out and as long as its quay; an
 * airstrip 28 × 2 (a 270 m grass strip for a light aircraft). The viewer draws craft and the runways past the
 * core at the same scale.
 *
 * Nothing already built moves: homes, buildings, parks, fields, ruins and roads stay, with a cell of
 * clearance around buildings and two between the sea and anything built; a river that meets a road passes
 * under it (a bridge); a ridge, dune or reed bed that meets a road leaves it as a pass. The plan is made once
 * (again only when the town's land changes) and kept in the save (`agLand`), so the viewer draws what the
 * engine plays; its terminals grow with the town's tier. Original AG design, in game units.
 */
import type { Snapshot } from "../inkline/src/game/headless.ts"
import { GRID } from "../inkline/src/game/world/iso.ts"
import { GROWN, ROCK_AMOUNT } from "../inkline/src/game/content/index.ts"
import type { Geography, LandKind } from "./geography.ts"
import { berthManoeuvres, waysFor } from "./manoeuvre.ts"

export const LAND_PLAN_VERSION = 1

/** One character a cell. */
export const C = {
  open: ".", bank: "b", road: "+", river: "~", bridge: "=", lake: "l", canal: "c", sea: "s", shallows: "h", beach: "y", quay: "q",
  breakwater: "w", rock: "r", wood: "f", dune: "d", pool: "m", reed: "e", field: "g", terrace: "t", strip: "a", apron: "p"
} as const
export type Code = (typeof C)[keyof typeof C]

/** Ground nothing stands on (the mask's "2"); off the land (its "0"); water; road; trees. */
export const VOID: ReadonlySet<string> = new Set([C.rock, C.dune, C.reed, C.beach, C.strip, C.apron])
export const SEA: ReadonlySet<string> = new Set([C.sea, C.shallows, C.breakwater])
export const WATER: ReadonlySet<string> = new Set([C.river, C.pool, C.canal, C.shallows])
export const ROADS: ReadonlySet<string> = new Set([C.bridge, C.quay, C.road])
/** Ground a new road (or anything) may take. */
const SOFT: ReadonlySet<string> = new Set([C.open, C.bank, C.field, C.terrace, C.wood])

export type Line = ReadonlyArray<readonly [number, number]>
export interface PlanPoint {
  readonly x: number
  readonly y: number
}

export interface LandFeatures {
  readonly kind: LandKind
  /** Seeds the land's noise (woods, dunes, marsh, fields). */
  readonly noise: number
  /** The fields' grid and the dunes' wind, in radians. */
  readonly grain: number
  /** The town hall's middle, in cells. */
  readonly hall: readonly [number, number]
  /** The river's centre line (cells; it runs on past the square), its width in cells, and whether barges use it. */
  readonly river?: { readonly line: Line; readonly width: number; readonly navigable: boolean; readonly spine?: Line }
  readonly canal?: { readonly line: Line; readonly width: number; readonly spine?: Line }
  /** A desert's dry bed of sand, crossed by fords. */
  readonly wadi?: { readonly line: Line; readonly width: number; readonly spine?: Line }
  /** The sea's side (1 north, 2 east, 4 south, 8 west) and how deep the sea reaches in from that edge. */
  readonly coast?: { readonly side: number; readonly depth: number; readonly phase: number }
  /** A mountain valley: its axis through the hall at `angle`, its floor's half-width. */
  readonly valley?: { readonly angle: number; readonly half: number; readonly phase: number }
  readonly knolls?: ReadonlyArray<{ readonly x: number; readonly y: number; readonly r: number }>
}

export interface Berth {
  readonly x: number
  readonly y: number
  /** The way a vessel lying here points, in radians on the grid (0 along +x). */
  readonly heading: number
}
export interface WaterTerminal {
  /** 渡口 a landing (5 cells of quay), 码头 a wharf (8), 港区 a port (13). */
  readonly kind: "jetty" | "wharf" | "port"
  readonly on: "river" | "sea"
  /** On the riverside or shore past the core's land, reached by road from the core. */
  readonly outer: boolean
  readonly quay: ReadonlyArray<PlanPoint>
  readonly berths: ReadonlyArray<Berth>
  /** The vessel it takes: length and beam, in cells. */
  readonly vessel: { readonly length: number; readonly beam: number }
  /** The way out by water from the first berth to the square's edge (cell centres), and its narrowest width in cells. */
  readonly fairway: Line
  readonly narrowest: number
  readonly breakwater?: ReadonlyArray<PlanPoint>
}
export interface AirTerminal {
  /** 简易机场 a grass airstrip in or by the core; 机场 an airfield past it. */
  readonly kind: "airstrip" | "airfield"
  readonly outer: boolean
  /** The runway's centre line, end to end, in cells. */
  readonly from: readonly [number, number]
  readonly to: readonly [number, number]
  readonly width: number
  readonly apron: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  /** The aircraft it takes: span and length, in cells. */
  readonly aircraft: { readonly span: number; readonly length: number }
}
export interface Terminals {
  readonly water: WaterTerminal | null
  readonly air: AirTerminal | null
  /** Why there is none: no water by the town, water too narrow for barges, or no free shore. */
  readonly waterWhy?: "noWater" | "notNavigable" | "noRoom"
  /** Why there is none: the town is too small yet, its land will not take a strip, or no strip is free. */
  readonly airWhy?: "tier" | "land" | "room"
}

export interface LandPlan {
  readonly version: typeof LAND_PLAN_VERSION
  /** What the plan was made from: a new key replaces the plan. */
  readonly key: string
  /** GRID × GRID codes (`C`), row by row. */
  readonly cells: string
  /** The land mask before any plan. */
  readonly base: string
  readonly features: LandFeatures
  readonly terminals: Terminals
  /** Where stone was set out to quarry. */
  readonly quarries: ReadonlyArray<PlanPoint>
  /** The tier the terminals were last planned for. */
  readonly tier: number
}

export interface LandSummary {
  readonly kind: LandKind
  /** Share of the town's land nothing can be built on (water, ridges, dunes, reeds, beach, airstrip). */
  readonly blocked: number
  /** The town's land, cell by cell, by what the plan made of it (lakes were there before it). */
  readonly cells: { readonly land: number; readonly river: number; readonly bridge: number; readonly lake: number; readonly pool: number; readonly canal: number; readonly sea: number; readonly ridge: number; readonly dune: number; readonly reed: number; readonly beach: number; readonly airstrip: number; readonly terrace: number; readonly wood: number; readonly field: number }
  readonly river: { readonly width: number; readonly navigable: boolean } | null
  readonly coast: boolean
  readonly bridges: number
  readonly water: { readonly kind: WaterTerminal["kind"]; readonly on: WaterTerminal["on"]; readonly berths: number; readonly quay: number; readonly outer: boolean; readonly narrowest: number; readonly vessel: number } | null
  readonly air: { readonly kind: AirTerminal["kind"]; readonly length: number; readonly outer: boolean } | null
  readonly waterWhy?: Terminals["waterWhy"]
  readonly airWhy?: Terminals["airWhy"]
}

// ── Numbers from the seed ────────────────────────────────────────────────

const h2 = (seed: number, x: number, y: number) => {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const smooth = (t: number) => t * t * (3 - 2 * t)
const lattice = (seed: number, x: number, y: number) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0)
  const a = h2(seed, x0, y0), b = h2(seed, x0 + 1, y0), c = h2(seed, x0, y0 + 1), d = h2(seed, x0 + 1, y0 + 1)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
/** Smooth noise in [0, 1] over cells, features about `scale` cells across. */
export const landNoise = (seed: number, x: number, y: number, scale: number) =>
  0.62 * lattice(seed, x / scale, y / scale) + 0.38 * lattice(seed + 7, x / (scale * 0.43), y / (scale * 0.43))

// ── Geometry ─────────────────────────────────────────────────────────────

const segment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
  const t = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
/** Segments of a line in 8-cell buckets, so a nearby distance looks at a few segments, not all. */
const BUCKET = 8
const buckets = new WeakMap<Line, Map<number, Array<number>>>()
const bucketsOf = (line: Line) => {
  let index = buckets.get(line)
  if (index) return index
  index = new Map()
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!
    for (let by = Math.floor(Math.min(a[1], b[1]) / BUCKET); by <= Math.floor(Math.max(a[1], b[1]) / BUCKET); by++)
      for (let bx = Math.floor(Math.min(a[0], b[0]) / BUCKET); bx <= Math.floor(Math.max(a[0], b[0]) / BUCKET); bx++) {
        const k = (by + 4096) * 8192 + (bx + 4096)
        const list = index.get(k)
        if (list) list.push(i)
        else index.set(k, [i])
      }
  }
  buckets.set(line, index)
  return index
}

/**
 * The distance from a point to a line of points; with a `cap`, any distance past it may come back as the cap
 * (a quick look at the segments nearby only).
 */
export const lineDistance = (line: Line, px: number, py: number, cap = Infinity) => {
  if (Number.isFinite(cap)) {
    const index = bucketsOf(line), r = Math.ceil(cap / BUCKET)
    const bx = Math.floor(px / BUCKET), by = Math.floor(py / BUCKET)
    let best = cap
    for (let y = by - r; y <= by + r; y++) for (let x = bx - r; x <= bx + r; x++) {
      for (const i of index.get((y + 4096) * 8192 + (x + 4096)) ?? []) {
        const a = line[i - 1]!, b = line[i]!
        best = Math.min(best, segment(px, py, a[0], a[1], b[0], b[1]))
      }
    }
    return best
  }
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!
    // Skip segments plainly too far to matter.
    if (Math.abs(a[0] - px) > best + 2 && Math.abs(b[0] - px) > best + 2) continue
    if (Math.abs(a[1] - py) > best + 2 && Math.abs(b[1] - py) > best + 2) continue
    best = Math.min(best, segment(px, py, a[0], a[1], b[0], b[1]))
  }
  return best
}
/** The way a line runs at its point nearest (px, py), in radians. */
export const lineHeading = (line: Line, px: number, py: number) => {
  let best = Infinity, at = 1
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, d = segment(px, py, a[0], a[1], b[0], b[1])
    if (d < best) { best = d; at = i }
  }
  const a = line[at - 1]!, b = line[at]!
  return Math.atan2(b[1] - a[1], b[0] - a[0])
}
const chaikin = (points: Array<[number, number]>, rounds: number) => {
  let out = points
  for (let r = 0; r < rounds; r++) {
    if (out.length < 3) break
    const next: Array<[number, number]> = [out[0]!]
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i]!, b = out[i + 1]!
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    next.push(out.at(-1)!)
    out = next
  }
  return out
}
const key = (x: number, y: number) => y * GRID + x
const inSquare = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID
const N4: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const N8: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]]
/** The unit step inward from a side (1 north, 2 east, 4 south, 8 west). */
const inward = (side: number): readonly [number, number] => (side === 1 ? [0, 1] : side === 2 ? [-1, 0] : side === 4 ? [0, -1] : [1, 0])

// ── The world as the plan reads it ───────────────────────────────────────

type Use = "" | "building" | "house" | "road" | "park" | "field" | "ruin" | "water" | "tree" | "rock"
interface Ground {
  readonly base: string
  readonly use: ReadonlyArray<Use>
  readonly hall: readonly [number, number]
}

const useOf = (components: Record<string, unknown>): Use =>
  components["Town/Building"] !== undefined ? "building"
    : components["Town/House"] !== undefined ? "house"
      : components["Town/Road"] !== undefined ? "road"
        : components["Town/Park"] !== undefined ? "park"
          : components["Town/Field"] !== undefined ? "field"
            : components["Town/Ruin"] !== undefined ? "ruin"
              : components["Town/Water"] !== undefined ? "water"
                : components["Town/Tree"] !== undefined ? "tree"
                  : components["Town/Rock"] !== undefined ? "rock" : ""

interface TileOf { readonly x: number; readonly y: number; readonly size: number }
const groundOf = (s: Snapshot, base: string): Ground => {
  const use: Array<Use> = new Array(GRID * GRID).fill("")
  let hall: readonly [number, number] = [GRID / 2, GRID / 2]
  for (const e of s.entities) {
    const t = e.components["Town/Tile"] as TileOf | undefined
    if (!t) continue
    const u = useOf(e.components)
    if (!u) continue
    for (let dy = 0; dy < t.size; dy++) for (let dx = 0; dx < t.size; dx++) if (inSquare(t.x + dx, t.y + dy)) use[key(t.x + dx, t.y + dy)] = u
    if (e.components["Town/TownHall"] !== undefined) hall = [t.x + t.size / 2, t.y + t.size / 2]
  }
  return { base, use, hall }
}
const BUILT: ReadonlySet<Use> = new Set(["building", "house", "park", "field", "ruin"])
/** The clearing kept open round the town hall (as the map generator keeps it). */
const CLEARING = 7.5

/** Cells nothing of the plan may take (what is built, and a cell round each building), and cells kept from the sea. */
const keepsOf = (g: Ground) => {
  const built = new Uint8Array(GRID * GRID), margin = new Uint8Array(GRID * GRID), shore = new Uint8Array(GRID * GRID)
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const u = g.use[key(x, y)]!
      if (BUILT.has(u)) built[key(x, y)] = 1
      if (BUILT.has(u) || u === "road") {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inSquare(x + dx, y + dy)) shore[key(x + dx, y + dy)] = 1
      }
      if (u === "building" || u === "house") for (const [dx, dy] of N8) if (inSquare(x + dx, y + dy)) margin[key(x + dx, y + dy)] = 1
      if (Math.hypot(x + 0.5 - g.hall[0], y + 0.5 - g.hall[1]) < CLEARING) margin[key(x, y)] = 1
    }
  }
  return { built, margin, shore }
}

// ── The land's shape, anywhere ───────────────────────────────────────────

const seaAt = (c: NonNullable<LandFeatures["coast"]>, px: number, py: number) => {
  // How far in from the sea's edge of the square, and along that edge.
  const depth = c.side === 1 ? py : c.side === 2 ? GRID - px : c.side === 4 ? GRID - py : px
  const along = c.side === 1 || c.side === 4 ? px : py
  return depth < c.depth + 2.6 * Math.sin(along / 9 + c.phase) + 1.2 * Math.sin(along / 3.7 + c.phase * 2)
}

/**
 * What the land is at a cell, from the plan's features alone (`linear` false leaves out the river, canal and
 * wadi, which the plan routes round what stands): used inside the square before routing, and for all the
 * land the viewer draws beyond it.
 */
export const landAt = (f: LandFeatures, x: number, y: number, linear = true): Code => {
  const px = x + 0.5, py = y + 0.5
  if (f.coast && seaAt(f.coast, px, py)) return C.sea
  if (linear) {
    if (f.river && lineDistance(f.river.line, px, py, f.river.width) < f.river.width / 2) return C.river
    if (f.canal && lineDistance(f.canal.line, px, py, f.canal.width) < f.canal.width / 2) return C.canal
    if (f.wadi && lineDistance(f.wadi.line, px, py, f.wadi.width) < f.wadi.width / 2) return C.dune
  }
  const hx = px - f.hall[0], hy = py - f.hall[1], fromHall = Math.hypot(hx, hy)
  switch (f.kind) {
    case "mountain": {
      const m = mountainAt(f, px, py)
      if (m.t < 0) return C.open
      // The foot of the slope: pines (deeper on the shaded side), and terraced fields (梯田) where the noise opens them.
      const woods = m.side * Math.cos(f.valley!.phase * 5) > 0 ? 5 : 2.5
      if (m.t < woods) return landNoise(f.noise + 5, px, py, 5) > 0.56 ? C.terrace : C.wood
      // Over the crest, the next valley: woods, then its floor of fields.
      if (m.t > m.crest * 2 - 3) return m.t > m.crest * 2 ? C.field : C.wood
      return C.rock
    }
    case "hills": {
      for (const k of f.knolls ?? []) {
        const d = Math.hypot(px - k.x, py - k.y)
        if (d < k.r) return C.rock
        if (d < k.r + 3) return C.terrace
      }
      return landNoise(f.noise, px, py, 7) > 0.62 && fromHall > 10 ? C.wood : C.open
    }
    case "forest":
      return landNoise(f.noise, px, py, 9) > 0.47 && fromHall > 9 ? C.wood : C.open
    case "desert": {
      // Crests across the wind: the noise stretched along it.
      const u = px * Math.cos(f.grain) + py * Math.sin(f.grain), w = -px * Math.sin(f.grain) + py * Math.cos(f.grain)
      const n = 0.6 * lattice(f.noise, u / 5, w / 15) + 0.4 * landNoise(f.noise + 3, px, py, 11)
      return n > 0.55 && fromHall > 11 ? C.dune : C.open
    }
    case "marsh": {
      const n = landNoise(f.noise, px, py, 7)
      if (fromHall < 8.5) return C.open
      return n > 0.66 ? C.pool : n > 0.54 ? C.reed : C.open
    }
    default: {
      // Fields in a patchwork of 6 × 4 parcels, on the land's grain, with shelterbelts every third parcel on a plain.
      const u = px * Math.cos(f.grain) + py * Math.sin(f.grain), w = -px * Math.sin(f.grain) + py * Math.cos(f.grain)
      const pu = Math.floor(u / 6), pw = Math.floor(w / 4)
      if ((f.kind === "plain" || f.kind === "farmland") && fromHall > 9 && ((u % 18) + 18) % 18 < 1) return C.wood
      const share = f.kind === "farmland" ? 0.72 : f.kind === "riverPlain" ? 0.62 : f.kind === "coast" ? 0.38 : 0.42
      return fromHall > 9 && h2(f.noise, pu, pw) < share ? C.field : C.open
    }
  }
}

/** Cells from a valley's floor to the crest of its ridge (about 180 m of slope); past it, the next valley. */
export const RIDGE = 20

/**
 * Where a cell lies on a mountain valley's slopes: `t` cells up from the floor's edge (negative on the floor),
 * and the unit step uphill. Ridges run along the valley; spurs reach into the floor every 17 cells, on
 * alternate sides, so the street winds between them.
 */
export const mountainAt = (f: LandFeatures, px: number, py: number) => {
  const v = f.valley!, ax = Math.cos(v.angle), ay = Math.sin(v.angle)
  const hx = px - f.hall[0], hy = py - f.hall[1]
  const along = hx * ax + hy * ay
  // The valley wanders, and is wider on one side than the other.
  const across = -hx * ay + hy * ax - 3.2 * Math.sin(along / 23 + v.phase * 3) * Math.min(1, Math.abs(along) / 14)
  const side = across >= 0 ? 1 : -1
  const lean = 1 + 0.18 * side * Math.cos(v.phase * 5)
  const half = (v.half + 2.2 * Math.sin(along / 13 + v.phase) + 1.1 * Math.sin(along / 5.1 + v.phase * 2)) * lean
  // Spurs: every 15 to 21 cells, on alternate sides, reaching 6 to 9 cells into the floor, so the street turns round them.
  const pitch = 18, k = Math.floor((along + 400) / pitch), within = (((along + 400) % pitch) + pitch) % pitch
  const jitter = h2(f.noise, k, 77), reach = 6 + 3 * jitter, centre = pitch / 2 + (jitter - 0.5) * 6
  const spur = (k % 2 === 0) === across > 0 && Math.abs(along) > 9 ? Math.max(0, 1 - Math.abs(within - centre) / 3.4) ** 0.7 * reach : 0
  // The crest rises and falls along the ridge; the ground is rough.
  const crest = RIDGE + 4 * Math.sin(along / 17 + v.phase * 4)
  const t = Math.abs(across) - (half - spur) + 1.4 * (landNoise(f.noise + 11, px, py, 4) - 0.5)
  return { t, up: [-ay * side, ax * side] as const, crest, side }
}

/**
 * Which way the ground rises at a cell, and how far up it is, for the drawing's hachures: up a mountain's
 * slope to its crest (`t` from 0 at the foot to `RIDGE`), or up a knoll to its crown. Null on level land.
 */
export const riseAt = (f: LandFeatures, x: number, y: number): { readonly up: readonly [number, number]; readonly t: number; readonly crest: number } | null => {
  const px = x + 0.5, py = y + 0.5
  if (f.kind === "mountain" && f.valley) {
    const m = mountainAt(f, px, py)
    if (m.t < 0 || m.t > m.crest * 2) return null
    // Past the crest the ground falls away to the next valley.
    return m.t <= m.crest ? { up: m.up, t: m.t, crest: m.crest } : { up: [-m.up[0], -m.up[1]], t: m.crest * 2 - m.t, crest: m.crest }
  }
  if (f.kind === "hills") {
    for (const k of f.knolls ?? []) {
      const d = Math.hypot(px - k.x, py - k.y)
      if (d < k.r + 3) return { up: d > 0 ? [(k.x - px) / d, (k.y - py) / d] : [1, 0], t: k.r + 3 - d, crest: k.r + 3 }
    }
  }
  return null
}

// ── Designing the land ───────────────────────────────────────────────────

const meander = (cx: number, cy: number, dir: readonly [number, number], offset: number, amplitude: number, seed: number): Line => {
  const p1 = h2(seed, 31, 1) * Math.PI * 2, p2 = h2(seed, 31, 2) * Math.PI * 2
  const line: Array<[number, number]> = []
  for (let t = -150; t <= 150; t++) {
    const lateral = offset + amplitude * Math.sin(t / 10 + p1) + amplitude * 0.35 * Math.sin(t / 4.3 + p2)
    line.push([cx + dir[0] * t - dir[1] * lateral, cy + dir[1] * t + dir[0] * lateral])
  }
  return line
}

/** The land's features as designed (before routing round what stands): for drawing a town that has no plan yet. */
export const featuresFor = (g: Geography, seed: number, hall: readonly [number, number]): LandFeatures => designOf(g, seed, hall)

const designOf = (g: Geography, seed: number, hall: readonly [number, number]): LandFeatures => {
  const f = g.facts
  const r = (salt: number) => h2(seed, salt, 0x51ab)
  const pick = (bits: number | undefined, salt: number) => {
    const list = [1, 2, 4, 8].filter((b) => ((bits ?? 0) & b) !== 0)
    return list.length ? list[Math.floor(r(salt) * list.length)]! : [1, 2, 4, 8][Math.floor(r(salt) * 4)]!
  }
  const grain = Math.floor(r(1) * 4) * (Math.PI / 4)
  const noise = Math.floor(r(2) * 1e6)
  const [cx, cy] = hall
  const side = r(8) < 0.5 ? -1 : 1
  const valley = g.kind === "mountain" ? { angle: Math.floor(r(3) * 6) * (Math.PI / 6), half: 11 + r(4) * 2, phase: r(5) * Math.PI * 2 } : undefined
  const coast = f.coast || g.kind === "coast" ? { side: pick(f.seaSides, 6), depth: g.kind === "coast" ? 17 : 12, phase: r(7) * Math.PI * 2 } : undefined
  let river: LandFeatures["river"]
  if (f.river || g.kind === "riverPlain") {
    const width = g.kind === "riverPlain" ? 5 : g.kind === "marsh" ? 4 : 3
    let dir: readonly [number, number]
    if (valley) dir = [Math.cos(valley.angle), Math.sin(valley.angle)]
    else if (coast) dir = inward(coast.side).map((v) => -v) as unknown as readonly [number, number]
    else dir = inward(pick(f.riverSides, 9))
    // A valley's stream keeps to one side of its floor; a plain's river passes a short walk from the hall.
    const offset = valley ? side * (4 + r(10) * 2) : side * (10.5 + r(10) * 2.5)
    const amplitude = valley ? 2.2 : g.kind === "riverPlain" ? 4.5 : 3.2
    river = { line: meander(cx, cy, dir, offset, amplitude, seed), width, navigable: width >= 4 }
  }
  const canal = g.kind === "farmland" && !river
    ? { line: meander(cx, cy, Math.round(grain / (Math.PI / 2)) % 2 === 0 ? [1, 0] : [0, 1], side * 12.5, 0.4, seed + 1), width: 2 }
    : undefined
  const wadi = g.kind === "desert" && !river ? { line: meander(cx, cy, inward(pick(0, 11)), side * 13, 3.5, seed + 2), width: 3 } : undefined
  let knolls: Array<{ x: number; y: number; r: number }> | undefined
  if (g.kind === "hills") {
    knolls = []
    for (let j = -5; j <= 8; j++) {
      for (let i = -5; i <= 8; i++) {
        if (h2(seed, i, j + 400) > 0.72) continue
        const x = i * 18 + h2(seed, i, j + 500) * 14, y = j * 18 + h2(seed, i, j + 600) * 14
        if (Math.hypot(x - cx, y - cy) < 13) continue
        knolls.push({ x, y, r: 3 + h2(seed, i, j + 700) * 3 })
      }
    }
  }
  return {
    kind: g.kind, noise, grain, hall,
    ...(river ? { river } : {}), ...(canal ? { canal } : {}), ...(wadi ? { wadi } : {}), ...(coast ? { coast } : {}),
    ...(valley ? { valley } : {}), ...(knolls ? { knolls } : {})
  }
}

/**
 * A river (or canal or wadi) routed through the square round what stands: the cheapest way along its
 * designed course, never through a building, a home, a park, a field, a ruin or the hall's clearing, and
 * across a road only square on (where it will be bridged). Beyond the square it keeps its designed course.
 */
const routed = (line: Line, g: Ground, keeps: ReturnType<typeof keepsOf>): { line: Line; spine: Line } => {
  const M = 8, E = GRID + 2 * M
  const inBox = (p: readonly [number, number]) => p[0] >= -M + 0.5 && p[1] >= -M + 0.5 && p[0] < GRID + M - 0.5 && p[1] < GRID + M - 0.5
  const first = line.findIndex(inBox)
  let last = -1
  for (let i = line.length - 1; i >= 0; i--) if (inBox(line[i]!)) { last = i; break }
  if (first < 0 || last <= first) return { line, spine: [] }
  const ideal = new Float32Array(E * E)
  for (let y = 0; y < E; y++) for (let x = 0; x < E; x++) ideal[y * E + x] = Math.min(8, lineDistance(line, x - M + 0.5, y - M + 0.5, 8))
  const blocked = (x: number, y: number) => {
    if (!inSquare(x, y)) return false
    const k = key(x, y)
    return g.base[k] === "1" && (keeps.built[k] === 1 || keeps.margin[k] === 1)
  }
  const cost = (x: number, y: number) => {
    let c = 1 + 0.45 * ideal[(y + M) * E + (x + M)]! ** 2
    if (inSquare(x, y)) {
      const k = key(x, y)
      if (g.use[k] === "road") c += 9
      if (g.base[k] !== "1") c += 1.5
    }
    return c
  }
  const at = (p: readonly [number, number]) => [Math.floor(p[0]), Math.floor(p[1])] as const
  const [sx, sy] = at(line[first]!), [ex, ey] = at(line[last]!)
  const dist = new Float64Array(E * E).fill(Infinity), back = new Int32Array(E * E).fill(-1)
  const start = (sy + M) * E + (sx + M), end = (ey + M) * E + (ex + M)
  dist[start] = 0
  // A small binary heap of [cost, index].
  const heap: Array<[number, number]> = [[0, start]]
  const push = (item: [number, number]) => {
    heap.push(item)
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p]![0] < item[0] || (heap[p]![0] === item[0] && heap[p]![1] <= item[1])) break
      heap[i] = heap[p]!; i = p
    }
    heap[i] = item
  }
  const pop = () => {
    const top = heap[0]!, tail = heap.pop()!
    if (heap.length) {
      let i = 0
      for (;;) {
        const l = i * 2 + 1, r = l + 1
        let m = i
        const better = (a: number, b: [number, number]) => heap[a]![0] < b[0] || (heap[a]![0] === b[0] && heap[a]![1] < b[1])
        let item = tail
        if (l < heap.length && better(l, item)) { m = l; item = heap[l]! }
        if (r < heap.length && better(r, item)) { m = r }
        if (m === i) break
        heap[i] = heap[m]!; i = m
      }
      heap[i] = tail
    }
    return top
  }
  while (heap.length) {
    const [d, i] = pop()
    if (d > dist[i]!) continue
    if (i === end) break
    const x = (i % E) - M, y = Math.floor(i / E) - M
    for (const [dx, dy] of N8) {
      const nx = x + dx, ny = y + dy
      if (nx < -M || ny < -M || nx >= GRID + M || ny >= GRID + M || blocked(nx, ny)) continue
      // Diagonals only between open cells, so a river never squeezes between two corners.
      if (dx !== 0 && dy !== 0 && (blocked(x + dx, y) || blocked(x, y + dy))) continue
      // Roads are crossed square on: never along one, never diagonally.
      if (inSquare(nx, ny) && g.use[key(nx, ny)] === "road" && dx !== 0 && dy !== 0) continue
      const n = (ny + M) * E + (nx + M)
      const step = (cost(x, y) + cost(nx, ny)) * 0.5 * (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1)
      if (d + step < dist[n]!) {
        dist[n] = d + step
        back[n] = i
        push([d + step, n])
      }
    }
  }
  if (!Number.isFinite(dist[end]!)) return { line, spine: [] }
  const path: Array<[number, number]> = []
  for (let i = end; i !== -1; i = back[i]!) path.push([(i % E) - M, Math.floor(i / E) - M])
  path.reverse()
  // The spine: the same cells, 4-connected (a diagonal step goes through whichever side cell is not a road),
  // so the channel it carries never breaks at a corner.
  const spine: Array<[number, number]> = []
  for (const [i, c] of path.entries()) {
    const prev = path[i - 1]
    if (prev && prev[0] !== c[0] && prev[1] !== c[1]) {
      const a: [number, number] = [c[0], prev[1]], b: [number, number] = [prev[0], c[1]]
      const road = (q: [number, number]) => inSquare(q[0], q[1]) && g.use[key(q[0], q[1])] === "road"
      spine.push(blocked(a[0], a[1]) || road(a) ? b : a)
    }
    spine.push(c)
  }
  const centres = path.map(([x, y]) => [x + 0.5, y + 0.5] as [number, number])
  return { line: [...line.slice(0, first), ...chaikin(centres, 2), ...line.slice(last + 1)], spine }
}

// ── The plan in the square ───────────────────────────────────────────────

interface Draft {
  readonly codes: Array<string>
  readonly features: LandFeatures
  readonly g: Ground
  readonly keeps: ReturnType<typeof keepsOf>
}

const draftOf = (geo: Geography, seed: number, g: Ground): Draft => {
  const keeps = keepsOf(g)
  let features = designOf(geo, seed, g.hall)
  // Route the river, canal and wadi round what stands.
  if (features.river) features = { ...features, river: { ...features.river, ...routed(features.river.line, g, keeps) } }
  if (features.canal) features = { ...features, canal: { ...features.canal, ...routed(features.canal.line, g, keeps) } }
  if (features.wadi) features = { ...features, wadi: { ...features.wadi, ...routed(features.wadi.line, g, keeps) } }
  const codes: Array<string> = new Array(GRID * GRID)
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const k = key(x, y)
      if (g.base[k] !== "1") { codes[k] = landAt(features, x, y); continue }
      const u = g.use[k]!
      if (u === "water") { codes[k] = C.lake; continue }
      const c = landAt(features, x, y, false)
      if (keeps.built[k] || u === "road") codes[k] = C.open
      else if (c === C.sea) codes[k] = keeps.shore[k] ? C.open : C.sea
      else if (keeps.margin[k] && c !== C.wood && c !== C.field && c !== C.terrace) codes[k] = C.open
      else codes[k] = c
    }
  }
  // Linear water and the wadi, from their routed lines.
  const lay = (line: Line, width: number, code: Code, spine: Line = []) => {
    const put = (x: number, y: number, force: boolean) => {
      const k = key(x, y)
      if (g.base[k] !== "1") { if (codes[k] !== C.sea && codes[k] !== C.shallows) codes[k] = code; return }
      if (codes[k] === C.lake || codes[k] === C.sea || codes[k] === C.shallows || keeps.built[k]) return
      if (g.use[k] === "road") { codes[k] = code === C.dune ? C.open : C.bridge; return }
      if (!force && keeps.margin[k]) return
      codes[k] = code
    }
    // The spine is always laid (the router kept it off anything built), so the channel is continuous.
    for (const [x, y] of spine) if (inSquare(x, y)) put(x, y, true)
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const k = key(x, y)
        if (lineDistance(line, x + 0.5, y + 0.5, Math.max(0.75, width / 2)) >= Math.max(0.75, width / 2)) continue
        if (g.base[k] !== "1") { if (codes[k] !== C.sea) codes[k] = code; continue }
        if (codes[k] === C.lake || codes[k] === C.sea || keeps.built[k]) continue
        if (g.use[k] === "road") { codes[k] = code === C.dune ? C.open : C.bridge; continue }
        if (keeps.margin[k] && code === C.dune) continue
        if (keeps.margin[k] && Math.hypot(x + 0.5 - g.hall[0], y + 0.5 - g.hall[1]) < CLEARING) continue
        codes[k] = code
      }
    }
  }
  if (features.wadi) lay(features.wadi.line, features.wadi.width, C.dune, features.wadi.spine)
  if (features.canal) lay(features.canal.line, features.canal.width, C.canal, features.canal.spine)
  if (features.river) lay(features.river.line, features.river.width, C.river, features.river.spine)
  // Banks: a cell of open ground along every river and canal.
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const k = key(x, y)
      if (g.base[k] !== "1" || keeps.built[k] || g.use[k] === "road" || [C.river, C.canal, C.bridge, C.lake, C.sea].includes(codes[k] as never)) continue
      if (N4.some(([dx, dy]) => inSquare(x + dx, y + dy) && [C.river, C.canal, C.bridge].includes(codes[key(x + dx, y + dy)] as never))) codes[k] = C.bank
    }
  }
  // The sea's edge: shallows two cells out from the shore, a beach a cell in.
  if (features.coast) {
    const land = (k: number) => g.base[k] === "1" && !SEA.has(codes[k]!)
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const k = key(x, y)
        if (codes[k] !== C.sea) continue
        let near = false
        for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2 && !near; dx++) if (inSquare(x + dx, y + dy) && land(key(x + dx, y + dy))) near = true
        if (near) codes[k] = C.shallows
      }
    }
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const k = key(x, y)
        if (!land(k) || keeps.built[k] || keeps.margin[k] || g.use[k] === "road" || ![C.open, C.field, C.wood, C.bank].includes(codes[k] as never)) continue
        if (N4.some(([dx, dy]) => inSquare(x + dx, y + dy) && SEA.has(codes[key(x + dx, y + dy)]!))) codes[k] = C.beach
      }
    }
  }
  return { codes, features, g, keeps }
}

/** Cells a new road (or terminal) may take. */
const free = (d: Draft, x: number, y: number) => {
  if (!inSquare(x, y)) return false
  const k = key(x, y)
  return d.g.base[k] === "1" && !d.keeps.built[k] && d.g.use[k] !== "road" && SOFT.has(d.codes[k]!)
}
const isRoad = (d: Draft, x: number, y: number) => inSquare(x, y) && (d.g.use[key(x, y)] === "road" || ROADS.has(d.codes[key(x, y)]!))

/** The shortest way over free ground from a cell to the road (at most `limit` steps), or null. */
const linkToRoad = (d: Draft, from: PlanPoint, limit = 28): Array<PlanPoint> | null => {
  if (isRoad(d, from.x, from.y)) return []
  const seen = new Map<number, number>([[key(from.x, from.y), -1]])
  let frontier = [from]
  for (let step = 0; step < limit && frontier.length; step++) {
    const next: Array<PlanPoint> = []
    for (const c of frontier) {
      for (const [dx, dy] of N4) {
        const n = { x: c.x + dx, y: c.y + dy }
        if (!inSquare(n.x, n.y) || seen.has(key(n.x, n.y))) continue
        if (isRoad(d, n.x, n.y)) {
          const path: Array<PlanPoint> = []
          for (let k = key(c.x, c.y); k !== -1; k = seen.get(k)!) path.push({ x: k % GRID, y: Math.floor(k / GRID) })
          return path.reverse()
        }
        if (!free(d, n.x, n.y)) continue
        seen.set(key(n.x, n.y), key(c.x, c.y))
        next.push(n)
      }
    }
    frontier = next
  }
  return null
}

/** A bridge where the river passes nearest the hall, if no road crosses it near the town yet, with its approach. */
const bridgeOver = (d: Draft) => {
  const river = d.features.river
  if (!river) return
  const [hx, hy] = d.g.hall
  const cells: Array<PlanPoint> = []
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (d.codes[key(x, y)] === C.river && d.g.base[key(x, y)] === "1") cells.push({ x, y })
  if (cells.some((c) => d.codes[key(c.x, c.y)] === C.bridge)) return
  const bridged = d.codes.some((c, k) => c === C.bridge && Math.hypot((k % GRID) + 0.5 - hx, Math.floor(k / GRID) + 0.5 - hy) < 22)
  if (bridged) return
  cells.sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy) || a.y - b.y || a.x - b.x)
  for (const c of cells.slice(0, 60)) {
    const heading = lineHeading(river.line, c.x + 0.5, c.y + 0.5)
    // Cross square to the way the river runs here.
    const axis: readonly [number, number] = Math.abs(Math.cos(heading)) > Math.abs(Math.sin(heading)) ? [0, 1] : [1, 0]
    const walk = (s: number) => {
      const span: Array<PlanPoint> = []
      let x = c.x, y = c.y
      while (inSquare(x, y) && [C.river].includes(d.codes[key(x, y)] as never)) { span.push({ x, y }); x += axis[0] * s; y += axis[1] * s }
      return { span, end: { x, y } }
    }
    const a = walk(-1), b = walk(1)
    const span = [...a.span.reverse(), ...b.span.slice(1)]
    if (span.length > river.width + 2 || !free(d, a.end.x, a.end.y) || !free(d, b.end.x, b.end.y)) continue
    const [near, far] = Math.hypot(a.end.x - hx, a.end.y - hy) <= Math.hypot(b.end.x - hx, b.end.y - hy) ? [a.end, b.end] : [b.end, a.end]
    const approach = linkToRoad(d, near)
    if (!approach) continue
    for (const p of approach) if (!isRoad(d, p.x, p.y)) d.codes[key(p.x, p.y)] = C.road
    if (!isRoad(d, near.x, near.y)) d.codes[key(near.x, near.y)] = C.road
    for (const p of span) d.codes[key(p.x, p.y)] = C.bridge
    // The far bank's road runs on a few cells, for the town to grow from.
    const out = { x: Math.sign(far.x - near.x), y: Math.sign(far.y - near.y) }
    for (let i = 0; i < 4; i++) {
      const p = { x: far.x + out.x * i, y: far.y + out.y * i }
      if (!free(d, p.x, p.y)) break
      d.codes[key(p.x, p.y)] = C.road
    }
    return near
  }
  return
}

/** A street along the near bank from the bridgehead, `reach` cells each way: the river's front. */
const bankStreet = (d: Draft, from: PlanPoint, reach: number): Array<PlanPoint> => {
  const street: Array<PlanPoint> = []
  const riverside = (x: number, y: number) => N4.some(([dx, dy]) => inSquare(x + dx, y + dy) && d.codes[key(x + dx, y + dy)] === C.river)
  for (const first of N4) {
    let at = { x: from.x, y: from.y }, dir: readonly [number, number] = first
    for (let i = 0; i < reach; i++) {
      const options = [dir, ...N4.filter((n) => n !== dir && !(n[0] === -dir[0] && n[1] === -dir[1]))]
      const next = options.map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy, dir: [dx, dy] as const }))
        .find((n) => (free(d, n.x, n.y) || d.codes[key(n.x, n.y)] === C.bank) && d.codes[key(n.x, n.y)] === C.bank && riverside(n.x, n.y) && !street.some((s) => s.x === n.x && s.y === n.y))
      if (!next) break
      street.push({ x: next.x, y: next.y })
      at = next
      dir = next.dir
    }
  }
  return street
}

// ── Terminals: 水 and 空 ──────────────────────────────────────────────────

/** The quay a terminal needs, in cells: a landing for a sampan or ferry, a wharf for a barge, a port for a coaster. */
const QUAY: Record<WaterTerminal["kind"], number> = { jetty: 5, wharf: 8, port: 13 }
/** The vessel that lies at each: length and beam, in cells (a barge 37 m × 8 m; a coastal freighter 69 m × 12 m). */
const VESSEL: Record<WaterTerminal["on"], Record<WaterTerminal["kind"], { length: number; beam: number }>> = {
  river: { jetty: { length: 1.6, beam: 0.6 }, wharf: { length: 3.8, beam: 0.8 }, port: { length: 3.8, beam: 0.8 } },
  sea: { jetty: { length: 2.4, beam: 0.8 }, wharf: { length: 5.2, beam: 1.0 }, port: { length: 7, beam: 1.2 } }
}
const ORDER: ReadonlyArray<WaterTerminal["kind"]> = ["jetty", "wharf", "port"]
const waterKindFor = (tier: number): WaterTerminal["kind"] => (tier >= 4 ? "port" : tier >= 2 ? "wharf" : "jetty")
/** The airstrip in or by the core (a light aircraft), and the airfield past it (a twin-engined freighter). */
const STRIP = 28
const AIRFIELD = 48
const AIRCRAFT = { airstrip: { span: 1.6, length: 1.1 }, airfield: { span: 3.3, length: 2.4 } } as const
/** Lands that take an airstrip in the core: level and dry enough. Any land may have an airfield past it, if one fits. */
const AIR_LANDS: ReadonlySet<LandKind> = new Set(["plain", "farmland", "desert", "riverPlain", "coast", "hills"])
const AIR_TIER = 2
const AIRFIELD_TIER = 4

/** Water a vessel can lie on or pass through (bridges pass, they are not berths). */
const wetCode = (c: string | undefined) => c === C.river || c === C.canal || c === C.lake || c === C.shallows || c === C.sea
/** Ground a quay or a terminal's road can take: free core land, or open land past the core. */
const takes = (d: Draft, x: number, y: number) => {
  if (!inSquare(x, y)) return false
  const k = key(x, y), c = d.codes[k]!
  if (d.g.base[k] === "1") return !d.keeps.built[k] && (SOFT.has(c) || c === C.beach || c === C.quay || (d.g.use[k] === "road" && !ROADS.has(c) && c !== C.bridge))
  return SOFT.has(c) || c === C.beach || c === C.quay || c === C.road
}
const outerCell = (d: Draft, x: number, y: number) => inSquare(x, y) && d.g.base[key(x, y)] !== "1"

/**
 * The shortest way over ground a road may take, from a cell to the town's roads (at most `limit` steps),
 * crossing a river or canal square on where it must, on a bridge no longer than `span` cells.
 */
const linkAnywhere = (d: Draft, from: PlanPoint, limit = 40, span = 7): { path: Array<PlanPoint>; bridges: Array<PlanPoint> } | null => {
  if (isRoad(d, from.x, from.y) && !outerCell(d, from.x, from.y)) return { path: [], bridges: [] }
  const seen = new Map<number, { from: number; over: Array<PlanPoint> }>([[key(from.x, from.y), { from: -1, over: [] }]])
  let frontier = [from]
  const channel = (x: number, y: number) => inSquare(x, y) && (d.codes[key(x, y)] === C.river || d.codes[key(x, y)] === C.canal)
  for (let step = 0; step < limit && frontier.length; step++) {
    const next: Array<PlanPoint> = []
    for (const c of frontier) {
      for (const [dx, dy] of N4) {
        let n = { x: c.x + dx, y: c.y + dy }
        const over: Array<PlanPoint> = []
        while (channel(n.x, n.y) && over.length <= span) { over.push(n); n = { x: n.x + dx, y: n.y + dy } }
        if (over.length > span || !inSquare(n.x, n.y) || seen.has(key(n.x, n.y))) continue
        if (isRoad(d, n.x, n.y) && !outerCell(d, n.x, n.y)) {
          const path: Array<PlanPoint> = [], bridges: Array<PlanPoint> = [...over]
          for (let k = key(c.x, c.y); k !== -1; k = seen.get(k)!.from) { path.push({ x: k % GRID, y: Math.floor(k / GRID) }); bridges.push(...seen.get(k)!.over) }
          return { path: path.reverse(), bridges }
        }
        if (!takes(d, n.x, n.y) || d.codes[key(n.x, n.y)] === C.quay) continue
        seen.set(key(n.x, n.y), { from: key(c.x, c.y), over })
        next.push(n)
      }
    }
    frontier = next
  }
  return null
}
/** Lays a link: its road, and a bridge wherever it crosses water. */
const layLink = (d: Draft, link: { path: ReadonlyArray<PlanPoint>; bridges: ReadonlyArray<PlanPoint> }) => {
  for (const p of link.path) if (!isRoad(d, p.x, p.y) || outerCell(d, p.x, p.y)) d.codes[key(p.x, p.y)] = C.road
  for (const p of link.bridges) d.codes[key(p.x, p.y)] = C.bridge
}

/** Water across a cell of a channel, perpendicular to the way it runs: the channel's width there, in cells. */
const across = (d: Draft, x: number, y: number, along: readonly [number, number]) => {
  const perp: readonly [number, number] = [-along[1], along[0]]
  const wet = (cx: number, cy: number) => (inSquare(cx, cy) ? wetCode(d.codes[key(cx, cy)]) || d.codes[key(cx, cy)] === C.bridge : true)
  if (!wet(x, y)) return 0
  let n = 1
  for (const s of [1, -1]) for (let i = 1; i <= 3 && wet(x + perp[0] * i * s, y + perp[1] * i * s); i++) n += 1
  return n
}

/**
 * The way a river vessel leaves: along the river's spine from the cell nearest the berth to the square's
 * edge, whichever way stays wider, with the narrowest width on it.
 */
const riverFairway = (d: Draft, bx: number, by: number) => {
  const spine = (d.features.river?.spine ?? []).filter(([x, y]) => x >= -1 && y >= -1 && x <= GRID && y <= GRID)
  if (spine.length < 2) return null
  let at = 0, best = Infinity
  for (const [i, [x, y]] of spine.entries()) { const dd = Math.hypot(x + 0.5 - bx, y + 0.5 - by); if (dd < best) { best = dd; at = i } }
  const way = (dir: 1 | -1) => {
    const cells: Array<readonly [number, number]> = []
    let narrowest = Infinity
    for (let i = at; i >= 0 && i < spine.length; i += dir) {
      const [x, y] = spine[i]!, next = spine[i + dir] ?? spine[i - dir]!
      cells.push([x + 0.5, y + 0.5])
      if (!inSquare(x, y)) break
      narrowest = Math.min(narrowest, across(d, x, y, [Math.sign(next[0] - x), Math.sign(next[1] - y)]))
    }
    return { cells, narrowest: Number.isFinite(narrowest) ? narrowest : 0 }
  }
  const a = way(1), b = way(-1)
  return a.narrowest >= b.narrowest ? a : b
}

/** Rows of water a vessel takes beside a quay: one for a narrow hull, two for a wide one. */
const rowsOf = (v: { readonly beam: number }) => (v.beam > 0.85 ? 2 : 1)

/** Whether a hull of `beam` cells swept along a course keeps every sampled point where `ok` holds. */
const sweep = (course: ReadonlyArray<readonly [number, number]>, beam: number, ok: (px: number, py: number) => boolean) => {
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1]!, b = course[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l === 0) continue
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l
    for (let t = 0; t <= l; t += 0.25) for (const w of [-beam / 2 - 0.15, 0, beam / 2 + 0.15]) {
      const px = a[0] + ux * t - uy * w, py = a[1] + uy * t + ux * w
      if (inSquare(Math.floor(px), Math.floor(py)) && !ok(px, py)) return false
    }
  }
  return true
}

interface Frontage {
  /** The quay's cells in order along the shore (4-connected; a diagonal bank is a staircase). */
  readonly cells: ReadonlyArray<PlanPoint>
  readonly outer: boolean
}

/**
 * The shores a quay could follow: chains of ground a road may take with berthable water beside every cell,
 * each the longest way through one connected stretch of shore.
 */
const frontagesOf = (d: Draft, wet: (x: number, y: number) => boolean): Array<Frontage> => {
  const shore = (x: number, y: number) => takes(d, x, y) && N4.some(([dx, dy]) => wet(x + dx, y + dy))
  const seen = new Uint8Array(GRID * GRID)
  const out: Array<Frontage> = []
  const farthest = (from: PlanPoint, within: ReadonlySet<number>) => {
    const parent = new Map<number, number>([[key(from.x, from.y), -1]])
    const queue = [key(from.x, from.y)]
    for (let h = 0; h < queue.length; h++) {
      const c = queue[h]!, x = c % GRID, y = Math.floor(c / GRID)
      for (const [dx, dy] of N4) {
        const n = key(x + dx, y + dy)
        if (!inSquare(x + dx, y + dy) || parent.has(n) || !within.has(n)) continue
        parent.set(n, c)
        queue.push(n)
      }
    }
    return { end: queue.at(-1)!, parent }
  }
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (seen[key(x, y)] || !shore(x, y)) continue
      const group = new Set<number>([key(x, y)])
      const stack = [key(x, y)]
      seen[key(x, y)] = 1
      while (stack.length) {
        const c = stack.pop()!, cx = c % GRID, cy = Math.floor(c / GRID)
        for (const [dx, dy] of N4) {
          const nx = cx + dx, ny = cy + dy
          if (!inSquare(nx, ny) || seen[key(nx, ny)] || !shore(nx, ny)) continue
          seen[key(nx, ny)] = 1
          group.add(key(nx, ny))
          stack.push(key(nx, ny))
        }
      }
      if (group.size < 3) continue
      // The longest way through the stretch: from one end of it to the other.
      const any = [...group][0]!
      const a = farthest({ x: any % GRID, y: Math.floor(any / GRID) }, group).end
      const { end, parent } = farthest({ x: a % GRID, y: Math.floor(a / GRID) }, group)
      const cells: Array<PlanPoint> = []
      for (let k = end; k !== -1; k = parent.get(k)!) cells.push({ x: k % GRID, y: Math.floor(k / GRID) })
      out.push({ cells, outer: cells.filter((c) => outerCell(d, c.x, c.y)).length * 2 > cells.length })
    }
  }
  return out
}

/**
 * The water terminal: the best stretch of shore on navigable water, graded down to what it holds. A berth
 * counts only if its vessel lies wholly on open water (at sea with three cells more to turn in), and a
 * river terminal only if the channel stays at least two cells wide from its berth to the square's edge.
 * In a full core it goes to the riverside or shore past it, on a road from the core.
 */
const waterOf = (d: Draft, tier: number, previous: WaterTerminal | null): { water: WaterTerminal | null; why?: Terminals["waterWhy"] } => {
  const f = d.features
  const on: WaterTerminal["on"] | null = f.coast ? "sea" : f.river ? "river" : null
  if (!on) return { water: null, why: "noWater" }
  if (on === "river" && !f.river!.navigable) return { water: null, why: "notNavigable" }
  const [hx, hy] = d.g.hall
  const berthable = (x: number, y: number) => inSquare(x, y) && (on === "sea" ? d.codes[key(x, y)] === C.shallows || d.codes[key(x, y)] === C.sea : d.codes[key(x, y)] === C.river)
  const floats = (px: number, py: number) => {
    const x = Math.floor(px), y = Math.floor(py)
    return inSquare(x, y) ? berthable(x, y) : true
  }
  const wanted = previous ? ORDER[Math.max(ORDER.indexOf(previous.kind), ORDER.indexOf(waterKindFor(tier)))]! : waterKindFor(tier)
  const options: Array<{ score: number; plan: () => WaterTerminal | null }> = []
  for (const fr of frontagesOf(d, berthable)) {
    for (const kind of [...ORDER].reverse()) {
      if (ORDER.indexOf(kind) > ORDER.indexOf(wanted)) continue
      const need = QUAY[kind]
      if (fr.cells.length < need) continue
      const vessel = VESSEL[on][kind]
      // The window of `need` cells whose middle is nearest the hall.
      let start = 0, near = Infinity
      for (let i = 0; i + need <= fr.cells.length; i++) {
        const m = fr.cells[i + Math.floor(need / 2)]!, dd = Math.hypot(m.x + 0.5 - hx, m.y + 0.5 - hy)
        if (dd < near) { near = dd; start = i }
      }
      const quay = fr.cells.slice(start, start + need)
      const span = Math.ceil(vessel.length)
      // A berth along quay cells i..i+span: the vessel lies a cell off them, along the shore, wholly afloat.
      const berthAt = (i: number): Berth | null => {
        const run = quay.slice(i, i + span)
        if (run.length < span) return null
        const wetSide = run.map((q) => N4.find(([dx, dy]) => berthable(q.x + dx, q.y + dy))).filter((n): n is readonly [number, number] => n !== undefined)
        if (wetSide.length < run.length) return null
        const nx = wetSide.reduce((a, n) => a + n[0], 0) / wetSide.length, ny = wetSide.reduce((a, n) => a + n[1], 0) / wetSide.length
        const nl = Math.hypot(nx, ny) || 1, ox = nx / nl, oy = ny / nl
        const first = run[0]!, last = run.at(-1)!
        const heading = Math.atan2(last.y - first.y, last.x - first.x) || Math.atan2(-ox, oy)
        const off = 0.5 + vessel.beam / 2 + 0.1
        const cx = (first.x + last.x) / 2 + 0.5 + ox * off, cy = (first.y + last.y) / 2 + 0.5 + oy * off
        const ax = Math.cos(heading), ay = Math.sin(heading)
        // At sea, room beyond the hull to swing it round: half its length and a cell more.
        const reach = on === "sea" ? Math.ceil(vessel.length / 2) + 1 : 0
        for (let t = -vessel.length / 2; t <= vessel.length / 2 + 1e-9; t += 0.25)
          for (let w = -vessel.beam / 2; w <= vessel.beam / 2 + reach + 1e-9; w += 0.25)
            if (!floats(cx + ax * t + ox * w, cy + ay * t + oy * w)) return null
        return { x: cx, y: cy, heading }
      }
      const berths: Array<Berth> = []
      for (let i = 1; i + span <= quay.length && berths.length < (kind === "port" ? 3 : kind === "wharf" ? 2 : 1); i++) {
        const b = berthAt(i)
        if (b) { berths.push(b); i += span }
      }
      if (!berths.length) continue
      const b0 = berths[0]!
      let fairway: { cells: Array<readonly [number, number]>; narrowest: number } | null
      if (on === "river") {
        fairway = riverFairway(d, b0.x, b0.y)
        if (!fairway || fairway.narrowest < 2) continue
      } else {
        // Out to sea from the berth: open water three cells wide all the way past the square's edge.
        const wx = -Math.sin(b0.heading), wy = Math.cos(b0.heading)
        const side = floats(b0.x + wx * 1.5, b0.y + wy * 1.5) ? 1 : -1
        const cells: Array<readonly [number, number]> = []
        let ok = true
        for (let t = 0; t < GRID * 1.5; t += 1) {
          const px = b0.x + wx * side * t, py = b0.y + wy * side * t
          cells.push([px, py])
          if (!inSquare(Math.floor(px), Math.floor(py))) break
          for (const s of [-1, 0, 1]) if (!floats(px + Math.cos(b0.heading) * s, py + Math.sin(b0.heading) * s)) ok = false
        }
        if (!ok) continue
        fairway = { cells, narrowest: 3 }
      }
      const score = (ORDER.indexOf(wanted) - ORDER.indexOf(kind)) * 12 + near / 6 + (fr.outer ? 4 : 0)
      const fw = fairway
      options.push({
        score, plan: () => {
          const saved = d.codes.slice()
          const middle = quay[Math.floor(quay.length / 2)]!
          const landward = N4.map(([dx, dy]) => ({ x: middle.x + dx, y: middle.y + dy })).find((p) => takes(d, p.x, p.y) && !berthable(p.x, p.y) && !quay.some((q) => q.x === p.x && q.y === p.y))
          const link = landward ? linkAnywhere(d, landward, 60) : null
          if (!landward || link === null) return null
          for (const p of quay) d.codes[key(p.x, p.y)] = C.quay
          if (!isRoad(d, landward.x, landward.y) || outerCell(d, landward.x, landward.y)) d.codes[key(landward.x, landward.y)] = C.road
          layLink(d, link)
          let breakwater: Array<PlanPoint> | undefined
          let course: ReadonlyArray<readonly [number, number]> = fw.cells
          if (on === "sea" && kind !== "jetty") {
            // A mole out from the quay's far end, past the turning room, then back along it, open at the near end:
            // the course leaves the berth along the basin to that opening, then goes straight out. Kept only if a
            // vessel of this beam sweeps through clear of the mole and the land the whole way.
            const end = quay.at(-1)!, first = quay[0]!
            const ax = Math.sign(end.x - first.x), ay = Math.sign(end.y - first.y)
            const wx = Math.round(-Math.sin(b0.heading)), wy = Math.round(Math.cos(b0.heading))
            const side = floats(end.x + 0.5 + wx * 1.5, end.y + 0.5 + wy * 1.5) ? 1 : -1
            // Far enough out to leave a basin the vessel can swing round in.
            const out = Math.ceil(vessel.beam) + Math.ceil(vessel.length / 2) + 4
            const mole: Array<PlanPoint> = []
            for (let o = 1; o <= out; o++) mole.push({ x: end.x + ax + wx * side * o, y: end.y + ay + wy * side * o })
            for (let s = 1; s <= Math.floor(quay.length * 0.6); s++) mole.push({ x: end.x + ax - ax * s + wx * side * out, y: end.y + ay - ay * s + wy * side * out })
            const kept = mole.filter((p) => inSquare(p.x, p.y) && (d.codes[key(p.x, p.y)] === C.sea || d.codes[key(p.x, p.y)] === C.shallows))
            const blocks = new Set(kept.map((p) => key(p.x, p.y)))
            const mid = out - 2.5
            const opening: readonly [number, number] = [first.x + 0.5 - ax * 1 + wx * side * mid, first.y + 0.5 - ay * 1 + wy * side * mid]
            const away: Array<readonly [number, number]> = [[b0.x, b0.y], [b0.x + wx * side * (mid - (rowsOf(vessel) === 2 ? 1.1 : 0.95)), b0.y + wy * side * (mid - (rowsOf(vessel) === 2 ? 1.1 : 0.95))], opening]
            for (let t = 1; t <= GRID * 1.5; t++) {
              const px = opening[0] + wx * side * t, py = opening[1] + wy * side * t
              away.push([px, py])
              if (!inSquare(Math.floor(px), Math.floor(py))) break
            }
            const clear = sweep(away, vessel.beam, (px, py) => floats(px, py) && !blocks.has(key(Math.floor(px), Math.floor(py))))
            if (clear && kept.length) {
              breakwater = kept
              course = away
              for (const p of kept) d.codes[key(p.x, p.y)] = C.breakwater
            }
          }
          // The vessel must actually get out: crab off, turn with room for its whole hull, and follow the way,
          // every pose afloat (`manoeuvre.ts`); it lies bow-out. Else this quay is not the town's.
          const wetCodes = on === "sea" ? [C.sea, C.shallows] : [C.river, C.bridge, C.lake, C.canal]
          const wet = (x: number, y: number) => (wetCodes as ReadonlyArray<string>).includes(inSquare(x, y) ? d.codes[key(x, y)]! : landAt(f, x, y))
          const ways = waysFor(on, berths[0]!, f.river?.line ?? [], course)
          const moves = berthManoeuvres(berths[0]!, vessel, ways, wet, on === "sea" ? 0.6 : 0.35)
          if (!moves.manoeuvres.length) {
            for (let k = 0; k < GRID * GRID; k++) d.codes[k] = saved[k]!
            return null
          }
          const flip = Math.cos(moves.berth.heading - berths[0]!.heading) < 0
          const lying = flip ? berths.map((b) => ({ ...b, heading: b.heading + Math.PI })) : berths
          return { kind, on, outer: fr.outer, quay, vessel, berths: lying, fairway: course, narrowest: fw.narrowest, ...(breakwater?.length ? { breakwater } : {}) }
        }
      })
    }
  }
  options.sort((a, b) => a.score - b.score)
  for (const o of options) {
    const made = o.plan()
    if (made) return { water: made }
  }
  return { water: null, why: "noRoom" }
}

/**
 * An airstrip: a straight 28 × 2 strip of level, dry, free ground with an apron beside its middle, 12 to 26
 * cells out from the hall, in the core if it has room, else on open land past it.
 */
const stripOf = (d: Draft): AirTerminal | null => {
  const [hx, hy] = d.g.hall
  const ok = (x: number, y: number) => {
    if (!inSquare(x, y)) return false
    const k = key(x, y), c = d.codes[k]!
    if (d.g.base[k] === "1") return !d.keeps.built[k] && !d.keeps.margin[k] && d.g.use[k] !== "road" && SOFT.has(c) && c !== C.bank
    return SOFT.has(c) && c !== C.bank
  }
  let best: { air: AirTerminal; score: number } | null = null
  for (const vertical of [false, true]) {
    for (let a = 1; a < GRID - 2; a++) {
      for (let b = 0; b + STRIP <= GRID; b++) {
        const cell = (i: number, j: number) => (vertical ? { x: a + j, y: b + i } : { x: b + i, y: a + j })
        let fits = true, outer = 0
        for (let i = 0; i < STRIP && fits; i++) for (let j = 0; j < 2 && fits; j++) { const c = cell(i, j); if (!ok(c.x, c.y)) fits = false; else if (outerCell(d, c.x, c.y)) outer += 1 }
        if (!fits) continue
        const mid = cell(STRIP / 2, 1)
        const dist = Math.hypot(mid.x - hx, mid.y - hy)
        if (dist < 12 || dist > 30) continue
        const toward = vertical ? Math.sign(hx - (a + 1)) || 1 : Math.sign(hy - (a + 1)) || 1
        const apron = vertical
          ? { x: toward > 0 ? a + 2 : a - 3, y: b + STRIP / 2 - 2, w: 3, h: 4 }
          : { x: b + STRIP / 2 - 2, y: toward > 0 ? a + 2 : a - 3, w: 4, h: 3 }
        let apronOk = true
        for (let y = apron.y; y < apron.y + apron.h && apronOk; y++) for (let x = apron.x; x < apron.x + apron.w && apronOk; x++) if (!ok(x, y)) apronOk = false
        if (!apronOk) continue
        const score = Math.abs(dist - 17) + outer / 4
        if (!best || score < best.score) {
          best = { score, air: {
            kind: "airstrip", outer: outer * 2 > STRIP * 2, width: 2, apron, aircraft: AIRCRAFT.airstrip,
            from: vertical ? [a + 1, b + 0.5] : [b + 0.5, a + 1], to: vertical ? [a + 1, b + STRIP - 0.5] : [b + STRIP - 0.5, a + 1]
          } }
        }
      }
    }
  }
  return best?.air ?? null
}

/**
 * An airfield past the core: a 48 × 3 runway (a 470 m strip for a twin-engined freighter) with an 8 × 4
 * apron, on level open land 40 to 70 cells from the hall, the first of eight bearings that holds it.
 */
const airfieldOf = (d: Draft): AirTerminal | null => {
  const f = d.features, [hx, hy] = d.g.hall
  const code = (x: number, y: number) => (inSquare(x, y) ? d.codes[key(x, y)]! : landAt(f, x, y))
  const soft = (x: number, y: number) => { const c = code(x, y); return SOFT.has(c) || c === C.open || ROADS.has(c) }
  // Only land the town can reach from its island over ground a road may take (a channel of up to six cells bridged).
  const reach = new Set<number>()
  const rid = (x: number, y: number) => (y + 512) * 2048 + (x + 512)
  {
    const queue: Array<[number, number]> = []
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      if (d.g.base[key(x, y)] !== "1") continue
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy
        if ((inSquare(nx, ny) && d.g.base[key(nx, ny)] === "1") || reach.has(rid(nx, ny)) || !soft(nx, ny)) continue
        reach.add(rid(nx, ny)); queue.push([nx, ny])
      }
    }
    for (let h = 0; h < queue.length; h++) {
      const [x, y] = queue[h]!
      for (const [dx, dy] of N4) {
        let nx = x + dx, ny = y + dy, span = 0
        while ((code(nx, ny) === C.river || code(nx, ny) === C.canal) && span <= 6) { nx += dx; ny += dy; span += 1 }
        if (span > 6 || Math.abs(nx - hx) > 96 || Math.abs(ny - hy) > 96 || (inSquare(nx, ny) && d.g.base[key(nx, ny)] === "1")) continue
        if (reach.has(rid(nx, ny)) || !soft(nx, ny)) continue
        reach.add(rid(nx, ny)); queue.push([nx, ny])
      }
    }
  }
  const open = (x: number, y: number) => soft(x, y) && reach.has(rid(x, y))
  const first = Math.floor(h2(f.noise, 77, 1) * 8)
  for (const distance of [46, 56, 66]) {
    for (let i = 0; i < 16; i++) {
      const bearing = ((first + (i >> 1)) % 8) * (Math.PI / 4)
      const cx = hx + Math.cos(bearing) * distance, cy = hy + Math.sin(bearing) * distance
      // Runway square to the bearing first (it lies across the town's edge), then along it (down a valley).
      const square = (i & 1) === 0
      const ux = Math.round(square ? -Math.sin(bearing) : Math.cos(bearing)), uy = Math.round(square ? Math.cos(bearing) : Math.sin(bearing))
      const ax = ux === 0 && uy === 0 ? 1 : ux, ay = ux === 0 && uy === 0 ? 0 : uy
      const horizontal = Math.abs(ax) >= Math.abs(ay)
      const x0 = Math.round(cx - (horizontal ? AIRFIELD / 2 : 1.5)), y0 = Math.round(cy - (horizontal ? 1.5 : AIRFIELD / 2))
      const w = horizontal ? AIRFIELD : 3, h = horizontal ? 3 : AIRFIELD
      let fits = true
      for (let y = y0 - 1; y < y0 + h + 1 && fits; y++) for (let x = x0 - 1; x < x0 + w + 1 && fits; x++) if ((inSquare(x, y) && d.g.base[key(x, y)] === "1") || !open(x, y)) fits = false
      if (!fits) continue
      const toward = horizontal ? Math.sign(hy - cy) || 1 : Math.sign(hx - cx) || 1
      const apron = horizontal ? { x: Math.round(cx) - 4, y: toward > 0 ? y0 + h + 1 : y0 - 5, w: 8, h: 4 } : { x: toward > 0 ? x0 + w + 1 : x0 - 5, y: Math.round(cy) - 4, w: 4, h: 8 }
      let apronOk = true
      for (let y = apron.y; y < apron.y + apron.h && apronOk; y++) for (let x = apron.x; x < apron.x + apron.w && apronOk; x++) if ((inSquare(x, y) && d.g.base[key(x, y)] === "1") || !open(x, y)) apronOk = false
      if (!apronOk) continue
      return {
        kind: "airfield", outer: true, width: 3, apron, aircraft: AIRCRAFT.airfield,
        from: horizontal ? [x0 + 0.5, y0 + 1.5] : [x0 + 1.5, y0 + 0.5], to: horizontal ? [x0 + w - 0.5, y0 + 1.5] : [x0 + 1.5, y0 + h - 0.5]
      }
    }
  }
  return null
}

const terminalsOf = (d: Draft, tier: number, previous: Terminals | null): Terminals => {
  const head = d.features.river && !d.features.coast ? bridgeOver(d) : undefined
  const w = waterOf(d, tier, previous?.water ?? null)
  // The riverfront: a street along the near bank from the bridgehead (滨河路), past the quay.
  if (head) for (const p of bankStreet(d, head, 7)) if (free(d, p.x, p.y)) d.codes[key(p.x, p.y)] = C.road
  // Air: an airstrip from the town (城镇) up where the land takes one; an airfield past the core from the large city (大城市) up.
  let air: AirTerminal | null = previous?.air ?? null
  let airWhy: Terminals["airWhy"]
  if (tier >= AIRFIELD_TIER && air?.kind !== "airfield") air = airfieldOf(d) ?? air
  if (!air) {
    if (tier < AIR_TIER) airWhy = "tier"
    else if (!AIR_LANDS.has(d.features.kind)) airWhy = "land"
    else {
      air = stripOf(d)
      if (!air) airWhy = "room"
    }
  }
  if (air?.kind === "airstrip") {
    const [x0, x1] = [Math.min(air.from[0], air.to[0]), Math.max(air.from[0], air.to[0])], [y0, y1] = [Math.min(air.from[1], air.to[1]), Math.max(air.from[1], air.to[1])]
    for (let y = Math.floor(y0 - (air.from[1] === air.to[1] ? 1 : 0)); y <= Math.floor(y1 - (air.from[1] === air.to[1] ? 0 : 0)); y++)
      for (let x = Math.floor(x0 - (air.from[0] === air.to[0] ? 1 : 0)); x <= Math.floor(x1); x++)
        if (inSquare(x, y) && d.codes[key(x, y)] !== C.road) d.codes[key(x, y)] = C.strip
    for (let y = air.apron.y; y < air.apron.y + air.apron.h; y++) for (let x = air.apron.x; x < air.apron.x + air.apron.w; x++) if (inSquare(x, y)) d.codes[key(x, y)] = C.apron
    const start = linkStartOf(d, air)
    const link = linkAnywhere(d, start, 60)
    if (link) {
      layLink(d, link)
      if (takes(d, start.x, start.y) || outerCell(d, start.x, start.y)) d.codes[key(start.x, start.y)] = C.road
    }
  }
  return { water: w.water, air, ...(w.why && !w.water ? { waterWhy: w.why } : {}), ...(airWhy && !air ? { airWhy } : {}) }
}

/** Where the apron's road leaves it: the middle of its side nearest the hall, away from the strip. */
const linkStartOf = (d: Draft, air: AirTerminal): PlanPoint => {
  const a = air.apron, [hx, hy] = d.g.hall
  const sides = [
    { x: a.x + Math.floor(a.w / 2), y: a.y - 1 }, { x: a.x + Math.floor(a.w / 2), y: a.y + a.h },
    { x: a.x - 1, y: a.y + Math.floor(a.h / 2) }, { x: a.x + a.w, y: a.y + Math.floor(a.h / 2) }
  ].filter((p) => inSquare(p.x, p.y) && d.codes[key(p.x, p.y)] !== C.strip && d.codes[key(p.x, p.y)] !== C.apron)
  sides.sort((p, q) => Math.hypot(p.x - hx, p.y - hy) - Math.hypot(q.x - hx, q.y - hy))
  return sides[0] ?? { x: a.x, y: a.y }
}

/**
 * Gates: on each side where the country past the island will take a road, a road from the town's network
 * out to the island's edge along its middle line (or the nearest free line beside it), so what lies past the
 * core (its districts, an outer quay or airfield) is reached on real streets. Only through free ground.
 */
const gatesOf = (d: Draft) => {
  const [hx, hy] = d.g.hall
  for (const [dx, dy] of N4) {
    for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      // Walk out along the line to the island's last cell.
      let x = Math.floor(hx) + (dy !== 0 ? offset : 0), y = Math.floor(hy) + (dx !== 0 ? offset : 0)
      let edge: PlanPoint | null = null
      while (inSquare(x, y)) {
        if (d.g.base[key(x, y)] === "1") edge = { x, y }
        else if (edge) break
        x += dx; y += dy
      }
      if (!edge) continue
      // The country past the edge must take a road for a while.
      let open = 0
      for (let i = 1; i <= 6; i++) { const c = landAt(d.features, edge.x + dx * i, edge.y + dy * i); if (SOFT.has(c) || c === C.open) open += 1 }
      if (open < 6) break
      if (isRoad(d, edge.x, edge.y)) break
      if (!free(d, edge.x, edge.y)) continue
      const link = linkToRoad(d, edge, 36)
      if (!link) continue
      for (const p of link) if (!isRoad(d, p.x, p.y)) d.codes[key(p.x, p.y)] = C.road
      d.codes[key(edge.x, edge.y)] = C.road
      break
    }
  }
}

/** Stone to quarry at a ridge's foot (mountains) or a knoll's edge (hills): about one cell in seven along it. */
const quarriesOf = (d: Draft): Array<PlanPoint> => {
  if (d.features.kind !== "mountain" && d.features.kind !== "hills") return []
  const out: Array<PlanPoint> = []
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const k = key(x, y)
      if (d.codes[k] !== C.rock || d.g.base[k] !== "1" || d.g.use[k] !== "") continue
      if (!N4.some(([dx, dy]) => inSquare(x + dx, y + dy) && [C.open, C.wood, C.terrace, C.field].includes(d.codes[key(x + dx, y + dy)] as never))) continue
      if (h2(d.features.noise, x, y + 9000) < 0.15) out.push({ x, y })
    }
  }
  return out
}

/** What the plan was made from: the land's facts and kind, and this module's version. */
export const planKey = (geo: Geography) => JSON.stringify([LAND_PLAN_VERSION, geo.kind, geo.facts])

/**
 * The town's land plan: kept from `previous` while the land is the same (its terminals growing with the
 * tier), made afresh otherwise from the world as it stands.
 */
export const landPlanOf = (geo: Geography, seed: number, s: Snapshot, tier: number, previous?: LandPlan | null): LandPlan => {
  const mask = (s.resources["Town/Land"] as { mask: string }).mask
  const key_ = planKey(geo)
  const same = previous && previous.version === LAND_PLAN_VERSION && previous.key === key_
  const base = previous?.base && previous.base.length === GRID * GRID ? previous.base : mask
  const g = groundOf(s, base)
  if (same && previous.tier >= tier) return previous
  const draft = draftOf(geo, seed, g)
  if (same) {
    // Same land, a higher tier: keep every cell as planned, and grow the terminals.
    for (let k = 0; k < GRID * GRID; k++) draft.codes[k] = previous.cells[k]!
    const d: Draft = { ...draft, features: previous.features }
    const terminals = terminalsOf(d, tier, previous.terminals)
    return { ...previous, cells: d.codes.join(""), terminals, tier }
  }
  const terminals = terminalsOf(draft, tier, null)
  gatesOf(draft)
  const quarries = quarriesOf(draft)
  return { version: LAND_PLAN_VERSION, key: key_, cells: draft.codes.join(""), base, features: draft.features, terminals, quarries, tier }
}

/**
 * Writes a plan into a world: the mask (sea "0", ground nothing stands on "2"), water where the plan has
 * open water, road on bridges, quays and the plan's new streets, trees in its woods, stone at its quarries;
 * natural things where the plan has none are cleared. A previous plan of other land is undone first (its
 * water taken up, its mask restored). Never touches anything built.
 */
export const applyLand = (s: Snapshot, plan: LandPlan, previous?: LandPlan | null) => {
  const land = s.resources["Town/Land"] as { mask: string }
  const tileAt = new Map<number, { id: number; use: Use; size: number }>()
  const index = () => {
    tileAt.clear()
    for (const e of s.entities) {
      const t = e.components["Town/Tile"] as TileOf | undefined
      if (!t) continue
      const u = useOf(e.components)
      for (let dy = 0; dy < t.size; dy++) for (let dx = 0; dx < t.size; dx++) if (inSquare(t.x + dx, t.y + dy)) tileAt.set(key(t.x + dx, t.y + dy), { id: e.id, use: u, size: t.size })
    }
  }
  const drop = (ids: ReadonlySet<number>) => {
    if (!ids.size) return
    s.entities = s.entities.filter((e) => !ids.has(e.id))
    for (const [name, rows] of Object.entries(s.relations)) s.relations[name] = rows.filter(([from]) => !ids.has(from)).map(([from, to]) => [from, to.filter((id) => !ids.has(id))])
  }
  index()
  if (previous && previous.key !== plan.key) {
    const gone = new Set<number>()
    for (let k = 0; k < GRID * GRID; k++) {
      const t = tileAt.get(k)
      if (t?.use === "water" && WATER.has(previous.cells[k]!)) gone.add(t.id)
    }
    drop(gone)
    index()
  }
  const base = plan.base
  const mask = Array.from({ length: GRID * GRID }, (_, k) => {
    const b = base[k] ?? "0"
    if (b !== "1") return b
    const c = plan.cells[k]!
    return SEA.has(c) ? "0" : VOID.has(c) ? "2" : "1"
  }).join("")
  land.mask = mask
  // Clear natural things where the plan has ground nothing stands on, open sea, or other water.
  const gone = new Set<number>()
  for (let k = 0; k < GRID * GRID; k++) {
    const t = tileAt.get(k)
    if (!t || (t.use !== "tree" && t.use !== "rock" && t.use !== "water")) continue
    const c = plan.cells[k]!
    const wanted = WATER.has(c) ? "water" : c === C.lake ? "water" : ROADS.has(c) ? "road" : null
    if (VOID.has(c) || (SEA.has(c) && c !== C.shallows) || (wanted && wanted !== t.use) || (t.use === "water" && !WATER.has(c) && c !== C.lake)) gone.add(t.id)
  }
  drop(gone)
  index()
  const add = (x: number, y: number, components: Record<string, unknown>) => {
    s.entities.push({ id: s.nextEntity, components: { "Town/Tile": { x, y, size: 1 }, ...components } })
    tileAt.set(key(x, y), { id: s.nextEntity, use: useOf(components), size: 1 })
    s.nextEntity += 1
  }
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const k = key(x, y), c = plan.cells[k]!
      if (tileAt.has(k)) continue
      if (WATER.has(c) && (base[k] === "1" || c === C.shallows)) add(x, y, { "Town/Water": { fished: -1_000_000 } })
      else if (ROADS.has(c) && base[k] === "1") add(x, y, { "Town/Road": {} })
      else if (c === C.wood && base[k] === "1") add(x, y, { "Town/Tree": { growth: GROWN.tree } })
    }
  }
  for (const q of plan.quarries) {
    const k = key(q.x, q.y)
    if (!tileAt.has(k) && plan.cells[k] === C.rock) add(q.x, q.y, { "Town/Rock": { ore: false, amount: ROCK_AMOUNT } })
  }
}

/** The plan in brief, for the town's summary and page. */
export const landSummary = (plan: LandPlan): LandSummary => {
  let island = 0, blocked = 0, bridges = 0
  for (let k = 0; k < GRID * GRID; k++) {
    if (plan.base[k] !== "1") continue
    island += 1
    const c = plan.cells[k]!
    if (VOID.has(c) || SEA.has(c) || WATER.has(c) || c === C.lake) blocked += 1
    if (c === C.bridge) bridges += 1
  }
  const w = plan.terminals.water, a = plan.terminals.air
  // A bridge is a run of bridge cells.
  const seen = new Set<number>()
  let runs = 0
  for (let k = 0; k < GRID * GRID; k++) {
    if (plan.cells[k] !== C.bridge || seen.has(k)) continue
    runs += 1
    const stack = [k]
    seen.add(k)
    while (stack.length) {
      const c = stack.pop()!
      for (const [dx, dy] of N4) {
        const x = (c % GRID) + dx, y = Math.floor(c / GRID) + dy
        if (!inSquare(x, y) || seen.has(key(x, y)) || plan.cells[key(x, y)] !== C.bridge) continue
        seen.add(key(x, y))
        stack.push(key(x, y))
      }
    }
  }
  void bridges
  const count = (codes: string) => { let n = 0; for (let k = 0; k < GRID * GRID; k++) if (plan.base[k] === "1" && codes.includes(plan.cells[k]!)) n += 1; return n }
  return {
    kind: plan.features.kind,
    blocked: island > 0 ? Math.round((blocked / island) * 1000) / 1000 : 0,
    cells: {
      land: island, river: count(C.river), bridge: count(C.bridge), lake: count(C.lake), pool: count(C.pool), canal: count(C.canal), sea: count(C.sea + C.shallows + C.breakwater),
      ridge: count(C.rock), dune: count(C.dune), reed: count(C.reed), beach: count(C.beach), airstrip: count(C.strip + C.apron), terrace: count(C.terrace), wood: count(C.wood), field: count(C.field)
    },
    river: plan.features.river ? { width: plan.features.river.width, navigable: plan.features.river.navigable } : null,
    coast: plan.features.coast !== undefined,
    bridges: runs,
    water: w ? { kind: w.kind, on: w.on, berths: w.berths.length, quay: w.quay.length, outer: w.outer, narrowest: w.narrowest, vessel: w.vessel.length } : null,
    air: a ? { kind: a.kind, length: Math.round(Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]) + 1), outer: a.outer } : null,
    ...(plan.terminals.waterWhy ? { waterWhy: plan.terminals.waterWhy } : {}),
    ...(plan.terminals.airWhy ? { airWhy: plan.terminals.airWhy } : {})
  }
}
