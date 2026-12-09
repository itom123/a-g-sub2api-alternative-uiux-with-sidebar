/**
 * The town on its land, as the viewer draws it (owner, 9 December 2026: the landscape is part of the city; on
 * one level; 水陆空 as one network). The engine's land plan (`landplan.ts`) covers the 64 × 64 square; past
 * it the plan's features run on. On that land this places the districts (片区) past the core, each on the first
 * plot in ring order the land leaves free (not on water, ridge, dune, reeds, beach or the airfield), and joins
 * every district and an airfield past the core to the town's roads by streets over ground a road may take,
 * bridging a river where it must, so a lorry has a real way and the joins read on screen. Pure: no drawing.
 */
import { GRID } from "../inkline/src/game/world/iso.ts"
import { slotRect, type DistrictPlace, type Rect } from "../inkline/src/render/pixi3d/assets/districts.ts"
import { landAt, ROADS, type LandFeatures, type LandPlan } from "./landplan.ts"
import { berthManoeuvres, waysFor } from "./manoeuvre.ts"

/** Ground a district or a street may take: open land, fields, woods (cleared), terraces and banks. */
export const SETTLES: ReadonlySet<string> = new Set([".", "g", "f", "t", "b"])
const CHANNEL: ReadonlySet<string> = new Set(["~", "c"])
const N4: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1]]

export interface LandLayoutInput {
  readonly plan: LandPlan | null
  readonly mask: string
  readonly features: LandFeatures
  readonly entities: ReadonlyArray<{ readonly components: Record<string, unknown> }>
  readonly quarters: ReadonlyArray<DistrictPlace>
}

export interface LandLayout {
  /** The plan's code at any cell, with the streets and bridges laid past the core. */
  readonly at: (x: number, y: number) => string
  /** The core's own land (the engine draws its ground, water, roads and trees). */
  readonly core: (x: number, y: number) => boolean
  /** Cells a district stands on, or the core has built on. */
  readonly built: (x: number, y: number) => boolean
  /** Each district's plot, where the land had room (null where none was found). */
  readonly rects: ReadonlyArray<Rect | null>
  /** Whether each placed district, and an airfield past the core, is joined to the town's roads. */
  readonly linked: { readonly districts: ReadonlyArray<boolean>; readonly airfield: boolean | null }
  /** A road a lorry may drive: the core's roads and the streets past it. */
  readonly road: (x: number, y: number) => boolean
  /** The way along roads from a cell to the town hall's ring (cell centres), or null. */
  readonly routeToHall: (x: number, y: number) => Array<readonly [number, number]> | null
  /** How far the land is drawn (on 16-cell blocks). */
  readonly extent: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
  readonly hall: readonly [number, number]
}

const inSquare = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID
const id = (x: number, y: number) => (y + 2048) * 8192 + (x + 2048)
const xyOf = (k: number): [number, number] => [(k % 8192) - 2048, Math.floor(k / 8192) - 2048]

export const layoutLand = (input: LandLayoutInput): LandLayout => {
  const { plan, mask, features, entities, quarters } = input
  const base = plan?.base ?? mask
  const hall = features.hall
  const cache = new Map<number, string>()
  const land = (x: number, y: number): string => {
    const k = id(x, y)
    let c = cache.get(k)
    if (c === undefined) {
      if (inSquare(x, y)) c = plan ? plan.cells[y * GRID + x]! : base[y * GRID + x] === "1" || base[y * GRID + x] === "2" ? "." : landAt(features, x, y)
      else c = landAt(features, x, y)
      cache.set(k, c)
    }
    return c
  }
  const core = (x: number, y: number) => inSquare(x, y) && base[y * GRID + x] === "1"
  // What stands in the core: its roads, and what is built (fields and woods are not drawn under it).
  const roadCell = new Uint8Array(GRID * GRID), occupied = new Uint8Array(GRID * GRID)
  for (const e of entities) {
    const c = e.components
    const t = c["Town/Tile"] as { x: number; y: number; size?: number } | undefined
    if (!t) continue
    const road = c["Town/Road"] !== undefined
    const solid = road || c["Town/Building"] !== undefined || c["Town/House"] !== undefined || c["Town/Park"] !== undefined || c["Town/Ruin"] !== undefined || c["Town/Field"] !== undefined
    if (!solid) continue
    for (let dy = 0; dy < (t.size ?? 1); dy++) for (let dx = 0; dx < (t.size ?? 1); dx++) {
      if (!inSquare(t.x + dx, t.y + dy)) continue
      occupied[(t.y + dy) * GRID + t.x + dx] = 1
      if (road) roadCell[(t.y + dy) * GRID + t.x + dx] = 1
    }
  }
  const streets = new Set<number>(), bridges = new Set<number>()
  const road = (x: number, y: number) => {
    if (inSquare(x, y) && base[y * GRID + x] === "1") return roadCell[y * GRID + x] === 1 || (plan !== null && ROADS.has(plan.cells[y * GRID + x]!))
    const k = id(x, y)
    return streets.has(k) || bridges.has(k) || ROADS.has(land(x, y))
  }
  // The town's network: every road joined to the hall's ring.
  const net = new Set<number>()
  const flood = (from: ReadonlyArray<number>) => {
    const queue = from.filter((k) => !net.has(k))
    for (const k of queue) net.add(k)
    for (let h = 0; h < queue.length; h++) {
      const [x, y] = xyOf(queue[h]!)
      for (const [dx, dy] of N4) {
        const n = id(x + dx, y + dy)
        if (net.has(n) || !road(x + dx, y + dy)) continue
        net.add(n)
        queue.push(n)
      }
    }
  }
  const ring: Array<number> = []
  for (let y = Math.floor(hall[1]) - 4; y <= Math.floor(hall[1]) + 4; y++) for (let x = Math.floor(hall[0]) - 4; x <= Math.floor(hall[0]) + 4; x++) if (road(x, y)) ring.push(id(x, y))
  flood(ring)
  const air = plan?.terminals.air ?? null
  const nearAir = (x: number, y: number) => {
    if (!air) return false
    const [x0, x1] = [Math.min(air.from[0], air.to[0]), Math.max(air.from[0], air.to[0])], [y0, y1] = [Math.min(air.from[1], air.to[1]), Math.max(air.from[1], air.to[1])]
    const w = air.width / 2 + 3
    if (x >= x0 - w && x <= x1 + w && y >= y0 - w && y <= y1 + w) return true
    const a = air.apron
    return x >= a.x - 2 && x < a.x + a.w + 2 && y >= a.y - 2 && y < a.y + a.h + 2
  }
  // The land the town can reach past its core: from the island's edge over ground a road may take, crossing a
  // channel of up to six cells on a bridge. A district (or anything) past a ridge it cannot cross is not the town's.
  const reach = new Set<number>()
  {
    const queue: Array<number> = []
    // As far as the rings the districts need (with room for some to be passed over), and no further.
    let need = 0, rings = 0
    while (need < quarters.length) { rings += 1; need += 8 * rings }
    const box = GRID / 2 + 15 * (quarters.length ? rings * 2 + 3 : 0) + 20
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      if (!core(x, y)) continue
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy
        if (core(nx, ny) || reach.has(id(nx, ny)) || !(SETTLES.has(land(nx, ny)) || ROADS.has(land(nx, ny)))) continue
        reach.add(id(nx, ny))
        queue.push(id(nx, ny))
      }
    }
    for (let h = 0; h < queue.length; h++) {
      const [x, y] = xyOf(queue[h]!)
      for (const [dx, dy] of N4) {
        let nx = x + dx, ny = y + dy, span = 0
        while (!core(nx, ny) && CHANNEL.has(land(nx, ny)) && span <= 6) { nx += dx; ny += dy; span += 1 }
        if (span > 6 || core(nx, ny) || Math.abs(nx - hall[0]) > box || Math.abs(ny - hall[1]) > box) continue
        const n = id(nx, ny)
        if (reach.has(n) || !(SETTLES.has(land(nx, ny)) || ROADS.has(land(nx, ny)))) continue
        reach.add(n)
        queue.push(n)
      }
    }
  }
  // Each district on the first free plot in ring order, on land the town can reach.
  const rects: Array<Rect | null> = []
  const fits = (r: Rect) => {
    for (let y = Math.floor(r.y0); y < Math.ceil(r.y1); y++) for (let x = Math.floor(r.x0); x < Math.ceil(r.x1); x++) if (!SETTLES.has(land(x, y)) || nearAir(x, y) || !reach.has(id(x, y))) return false
    return true
  }
  // Where a whole plot will not fit (a valley beside its ridges), its halves are tried: a smaller quarter.
  const halves = (r: Rect): Array<Rect> => {
    const w = r.x1 - r.x0, h = r.y1 - r.y0
    return w >= h
      ? [{ x0: r.x0, y0: r.y0, x1: r.x0 + w / 2 - 0.5, y1: r.y1 }, { x0: r.x0 + w / 2 + 0.5, y0: r.y0, x1: r.x1, y1: r.y1 }]
      : [{ x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y0 + h / 2 - 0.5 }, { x0: r.x0, y0: r.y0 + h / 2 + 0.5, x1: r.x1, y1: r.y1 }]
  }
  const pending: Array<Rect> = []
  let ringNo = 1, slot = 0
  for (let i = 0; i < quarters.length; i++) {
    let placed: Rect | null = pending.shift() ?? null
    while (ringNo <= 60 && !placed) {
      const r = slotRect(ringNo, slot)
      if (fits(r)) placed = r
      else {
        const parts = halves(r).filter(fits)
        if (parts.length) { placed = parts[0]!; pending.push(...parts.slice(1)) }
      }
      slot += 1
      if (slot >= 8 * ringNo) { ringNo += 1; slot = 0 }
    }
    rects.push(placed)
  }
  const inRect = (x: number, y: number) => rects.some((r) => r !== null && x + 0.5 > r.x0 && x + 0.5 < r.x1 && y + 0.5 > r.y0 && y + 0.5 < r.y1)
  /** Lays a street from `from` (outer cells) to the network over ground a road may take, bridging a channel of up to six cells. */
  const join = (from: ReadonlyArray<readonly [number, number]>, limit = 160): boolean => {
    if (from.some(([x, y]) => N4.some(([dx, dy]) => net.has(id(x + dx, y + dy))) || net.has(id(x, y)))) {
      flood(from.map(([x, y]) => id(x, y)))
      return true
    }
    const back = new Map<number, { from: number; over: Array<number> }>()
    let frontier = from.map(([x, y]) => id(x, y))
    for (const k of frontier) back.set(k, { from: -1, over: [] })
    for (let step = 0; step < limit && frontier.length; step++) {
      const next: Array<number> = []
      for (const k of frontier) {
        const [x, y] = xyOf(k)
        for (const [dx, dy] of N4) {
          let nx = x + dx, ny = y + dy
          const over: Array<number> = []
          while (!core(nx, ny) && CHANNEL.has(land(nx, ny)) && over.length <= 6) { over.push(id(nx, ny)); nx += dx; ny += dy }
          const n = id(nx, ny)
          if (over.length > 6 || back.has(n)) continue
          if (net.has(n)) {
            // Found: lay the way back as streets, its crossings as bridges.
            for (const o of over) bridges.add(o)
            const laid: Array<number> = [...over]
            for (let c = k; c !== -1; c = back.get(c)!.from) {
              const [cx, cy] = xyOf(c)
              if (!core(cx, cy) && !inRect(cx, cy)) { streets.add(c); laid.push(c) }
              for (const o of back.get(c)!.over) { bridges.add(o); laid.push(o) }
            }
            flood([...laid, ...from.map(([fx, fy]) => id(fx, fy))])
            return true
          }
          if (core(nx, ny) || inRect(nx, ny) || !(SETTLES.has(land(nx, ny)) || road(nx, ny))) continue
          back.set(n, { from: k, over })
          next.push(n)
        }
      }
      frontier = next
    }
    return false
  }
  // Streets round each plot, joined to the network.
  const districts: Array<boolean> = []
  for (const r of rects) {
    if (!r) { districts.push(false); continue }
    const x0 = Math.floor(r.x0) - 1, x1 = Math.ceil(r.x1), y0 = Math.floor(r.y0) - 1, y1 = Math.ceil(r.y1)
    const around: Array<readonly [number, number]> = []
    for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) around.push([x, y])
    for (let y = y0 + 1; y < y1; y++) for (const x of [x0, x1]) around.push([x, y])
    const kept = around.filter(([x, y]) => !core(x, y) && !inRect(x, y) && (SETTLES.has(land(x, y)) || road(x, y)))
    for (const [x, y] of kept) streets.add(id(x, y))
    districts.push(kept.length > 0 && join(kept))
  }
  // An airfield past the core: its apron joined the same way.
  let airfield: boolean | null = null
  if (air && air.kind === "airfield") {
    const a = air.apron, edge: Array<readonly [number, number]> = []
    for (let x = a.x - 1; x <= a.x + a.w; x++) for (const y of [a.y - 1, a.y + a.h]) edge.push([x, y])
    for (let y = a.y; y < a.y + a.h; y++) for (const x of [a.x - 1, a.x + a.w]) edge.push([x, y])
    const kept = edge.filter(([x, y]) => !core(x, y) && !inRect(x, y) && SETTLES.has(land(x, y)) && !nearRunway(air, x, y))
    // Start from the apron side nearest the hall.
    kept.sort((p, q) => Math.hypot(p[0] - hall[0], p[1] - hall[1]) - Math.hypot(q[0] - hall[0], q[1] - hall[1]))
    const gate = kept.slice(0, 1)
    for (const [x, y] of gate) streets.add(id(x, y))
    airfield = gate.length > 0 && join(gate, 240)
  }
  // An outer quay's road is the plan's own; it joins too if the plan's link stops short.
  const routeToHall = (x: number, y: number): Array<readonly [number, number]> | null => {
    const start = id(x, y)
    if (!net.has(start)) return null
    const back = new Map<number, number>([[start, -1]])
    const queue = [start]
    const targets = new Set(ring)
    for (let h = 0; h < queue.length; h++) {
      const k = queue[h]!
      if (targets.has(k)) {
        const out: Array<readonly [number, number]> = []
        for (let c = k; c !== -1; c = back.get(c)!) { const [cx, cy] = xyOf(c); out.push([cx + 0.5, cy + 0.5]) }
        return out.reverse()
      }
      const [cx, cy] = xyOf(k)
      for (const [dx, dy] of N4) {
        const n = id(cx + dx, cy + dy)
        if (back.has(n) || !net.has(n)) continue
        back.set(n, k)
        queue.push(n)
      }
    }
    return null
  }
  // How far the land is drawn: well past the square, every plot and the airfield, on the land layer's blocks.
  let x0 = -48, y0 = -48, x1 = GRID + 48, y1 = GRID + 48
  for (const r of rects) if (r) { x0 = Math.min(x0, Math.floor(r.x0) - 30); y0 = Math.min(y0, Math.floor(r.y0) - 30); x1 = Math.max(x1, Math.ceil(r.x1) + 30); y1 = Math.max(y1, Math.ceil(r.y1) + 30) }
  if (air) {
    x0 = Math.min(x0, Math.floor(Math.min(air.from[0], air.to[0], air.apron.x)) - 30); y0 = Math.min(y0, Math.floor(Math.min(air.from[1], air.to[1], air.apron.y)) - 30)
    x1 = Math.max(x1, Math.ceil(Math.max(air.from[0], air.to[0], air.apron.x + air.apron.w)) + 30); y1 = Math.max(y1, Math.ceil(Math.max(air.from[1], air.to[1], air.apron.y + air.apron.h)) + 30)
  }
  x0 = Math.floor(x0 / 16) * 16; y0 = Math.floor(y0 / 16) * 16; x1 = Math.ceil(x1 / 16) * 16; y1 = Math.ceil(y1 / 16) * 16
  const at = (x: number, y: number) => {
    const k = id(x, y)
    if (bridges.has(k)) return "="
    const c = land(x, y)
    return streets.has(k) && (SETTLES.has(c) || c === "+") ? "+" : c
  }
  return {
    at, core, rects, hall,
    built: (x, y) => inRect(x, y) || (inSquare(x, y) && occupied[y * GRID + x] === 1),
    linked: { districts, airfield },
    road: (x, y) => net.has(id(x, y)),
    routeToHall,
    extent: { x0, y0, x1, y1 }
  }
}

const nearRunway = (air: NonNullable<LandPlan["terminals"]["air"]>, x: number, y: number) => {
  const [x0, x1] = [Math.min(air.from[0], air.to[0]), Math.max(air.from[0], air.to[0])], [y0, y1] = [Math.min(air.from[1], air.to[1]), Math.max(air.from[1], air.to[1])]
  const w = air.width / 2 + 0.5
  return x + 0.5 >= x0 - w && x + 0.5 <= x1 + w && y + 0.5 >= y0 - w && y + 0.5 <= y1 + w
}

/**
 * The town's water for its craft: the first berth, the hull it takes, which cells float it, its speed, and its
 * manoeuvres along each way out (`manoeuvre.ts`): both ways along a river; out through the harbour mouth at sea.
 */
export const watersideOf = (plan: LandPlan | null, layout: LandLayout) => {
  const w = plan?.terminals.water
  if (!plan || !w || !w.berths.length) return null
  const b0 = w.berths[0]!
  const wetCodes = w.on === "sea" ? new Set(["s", "h"]) : new Set(["~", "=", "l", "c"])
  const wet = (x: number, y: number) => wetCodes.has(layout.at(x, y))
  const ways = waysFor(w.on, b0, plan.features.river?.line ?? [], w.fairway)
  const speed = w.kind === "jetty" ? 0.25 : w.on === "sea" ? 0.6 : 0.35
  const hull = w.kind === "jetty" ? { length: 1.6, beam: 0.6 } : w.vessel
  const { berth, manoeuvres, why } = berthManoeuvres(b0, hull, ways, wet, speed)
  return { berth, hull, wet, speed, manoeuvres, why }
}
