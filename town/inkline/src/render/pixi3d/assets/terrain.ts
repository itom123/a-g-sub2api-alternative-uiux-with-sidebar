/**
 * AG change (not upstream): the land a town stands on, drawn flat into the town, on the town's one level
 * (owner, 9 December 2026: "landscape should be part of the city, not just ornaments outside the plain
 * fields"; "the biggest problem is the ratio"; "keep the same level simple design ... show landscaping and
 * geography in 1 level"). AG's engine plans the land cell by cell (`town/src/landplan.ts`) and plays it (open
 * water, ground nothing stands on, bridges and quays as road); this draws it, in quiet bands of colour and
 * line: fields in parcels with their furrows, woods, ridge traces of scree shaded with hachures, knolls ringed
 * by terraces, dunes with ripples, reed beds, a beach and its surf, banks with stone revetments, bridges,
 * quays with their sheds and cranes, a breakwater with its light, and an airstrip or airfield with its
 * apron, hangar and windsock. On the island the engine's own ground, water, roads and trees show through;
 * past it, everything is drawn here, the plan's features running on.
 *
 * Units: cells across (about 9.8 m each), height units up (4 a metre, as `figures.ts`). Original AG artwork;
 * no real place, no readable text.
 */
import { Drawing, mix, palette, type InkAsset, type Vertex } from "./primitives.ts"
import { block, drum, face, mat, mixTone, roof, type Mat } from "./commune-kit.ts"
import { bridgeNetwork, DECK, DECK_DEPTH, type BridgeCell, type BridgeNetwork, type Leaf } from "./bridges.ts"
import { apronLayout } from "./apron.ts"
import { PATTERN } from "../pixel-style.ts"

export type LandKind = "riverPlain" | "farmland" | "plain" | "hills" | "mountain" | "forest" | "desert" | "marsh" | "coast"

export interface TerrainLook {
  readonly kind: LandKind
  /** Bits: 1 north, 2 east, 4 south, 8 west. */
  readonly seaSides: number
  readonly riverSides: number
  readonly seed: number
}

/**
 * The ground's own colour for a land kind, by day; the viewer mixes it into the palette's land (and darkens
 * it at night), and everything drawn here takes its colours from that live palette, so night draws it low.
 */
export const KIND_TINT: Readonly<Record<LandKind, number>> = {
  riverPlain: 0x9cc27a, farmland: 0xc6c27c, plain: 0xa8c47f, hills: 0xc2ae7a, mountain: 0x9c9f8a,
  forest: 0x739f62, desert: 0xe2c68c, marsh: 0x86a57c, coast: 0xb8c98f
}

type P3 = [number, number, number]
type Pt = { readonly x: number; readonly y: number }

/** What the land layer draws from: the plan's code at any cell, and the terminals' shapes. */
export interface LandArt {
  /** The plan's code (`landplan.ts` `C`) at a cell, anywhere. */
  readonly at: (x: number, y: number) => string
  /** The core's own land: the engine draws its ground, water, roads and trees. */
  readonly core: (x: number, y: number) => boolean
  /** Cells a district stands on (it lays its own paving). */
  readonly built: (x: number, y: number) => boolean
  readonly extent: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
  readonly seed: number
  /** The fields' grain and the dunes' wind, in radians. */
  readonly grain: number
  /** Where a real street runs with nothing built on it: a bridge's approach ramps only there. */
  readonly street?: (x: number, y: number) => boolean
  /** The bridges as one raised network (`bridges.ts`), when the viewer has worked it out (with its opening spans). */
  readonly bridges?: BridgeNetwork
  /** Which way the ground rises at a cell, how far up it is and where its crest is (mountain slopes, knolls). */
  readonly rise?: (x: number, y: number) => { readonly up: readonly [number, number]; readonly t: number; readonly crest: number } | null
  readonly water?: {
    readonly kind: "jetty" | "wharf" | "port"
    readonly on: "river" | "sea"
    readonly quay: ReadonlyArray<Pt>
    readonly breakwater?: ReadonlyArray<Pt>
  } | null
  readonly air?: {
    readonly kind: "airstrip" | "airfield"
    readonly from: readonly [number, number]
    readonly to: readonly [number, number]
    readonly width: number
    readonly apron: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    readonly aircraft: { readonly span: number; readonly length: number }
  } | null
}

const hash = (a: number, b: number, c = 0) => {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

const WATERS = new Set(["~", "c", "m", "l", "="])
const SEAS = new Set(["s", "h", "w"])
const ROADISH = new Set(["+", "q"])

/** The ground's look for a code: colour and pattern, by the live palette. */
const looks = () => {
  const land = palette.land
  // Quiet parcels: each crop only a little off the land's own green.
  const crop = [mix(land, palette.wheat, 0.3), mix(land, palette.paddy, 0.26), mix(land, mixTone(palette.soil, 1.25), 0.22), mix(land, palette.willow, 0.2)]
  return {
    land: { color: land, pattern: PATTERN.grass },
    crop: crop.map((color) => ({ color, pattern: PATTERN.furrow })),
    wood: { color: mix(land, palette.pine, 0.42), pattern: PATTERN.leaves },
    // AG change: far woods and hedges muted towards the land, and a shelterbelt's gap where no tree stands.
    hedge: { color: mix(land, palette.pine, 0.3), pattern: PATTERN.leaves },
    gap: { color: mix(land, palette.pine, 0.12), pattern: PATTERN.grass },
    rock: { color: mix(land, mixTone(palette.stone, 0.82), 0.62), pattern: PATTERN.earth },
    sand: { color: mix(land, mix(palette.cream, palette.wheat, 0.35), 0.62), pattern: PATTERN.earth },
    beach: { color: mix(land, palette.cream, 0.66), pattern: PATTERN.earth },
    reed: { color: mix(land, mix(palette.willow, palette.thatch, 0.5), 0.5), pattern: PATTERN.grass },
    strip: { color: mix(land, mixTone(palette.paddy, 1.12), 0.3), pattern: PATTERN.grass },
    apron: { color: palette.concrete, pattern: PATTERN.paving },
    runway: { color: mixTone(palette.concreteShade, 0.78), pattern: PATTERN.paving },
    road: { color: palette.road, pattern: PATTERN.lane },
    quay: { color: palette.sett, pattern: PATTERN.paving },
    water: { color: palette.water, pattern: PATTERN.water },
    sea: { color: palette.sea, pattern: PATTERN.water },
    shallows: { color: mix(palette.sea, palette.water, 0.45), pattern: PATTERN.water }
  }
}
type Looks = ReturnType<typeof looks>
type Look = { color: number; pattern: number }

const quad = (d: Drawing, x0: number, y0: number, x1: number, y1: number, m: Look, z: number) =>
  d.asset.faces.push({ points: [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], color: m.color, pattern: m.pattern })

/** Where the light comes from, on the grid: the view's upper left. */
const LIGHT: readonly [number, number] = [-0.875, -0.484]

/** The ground a cell shows, and how high; null where the engine (or a district) draws it. */
const groundOf = (a: LandArt, L: Looks, code: string, x: number, y: number, core: boolean): { look: Look; z: number } | null => {
  const crop = () => {
    const u = (x + 0.5) * Math.cos(a.grain) + (y + 0.5) * Math.sin(a.grain), w = -(x + 0.5) * Math.sin(a.grain) + (y + 0.5) * Math.cos(a.grain)
    return L.crop[Math.floor(hash(Math.floor(u / 6), Math.floor(w / 4), a.seed) * L.crop.length)]!
  }
  const over = -0.27
  // Relief shading on slopes: lit where the ground falls towards the light (from the view's upper left),
  // shadowed past the crest, in a few steps so runs still merge; steeper at the foot, flatter at the crest.
  const shade = (m: Look): Look => {
    const r = a.rise?.(x, y)
    if (!r) return m
    const steep = 0.5 + 0.5 * Math.max(0, 1 - r.t / r.crest)
    const lit = (-r.up[0] * LIGHT[0] - r.up[1] * LIGHT[1]) * steep
    const step = Math.max(-4, Math.min(4, Math.round(lit * 4.2)))
    return step === 0 ? m : { color: mix(m.color, step > 0 ? palette.cream : palette.ink, Math.abs(step) * (step > 0 ? 0.085 : 0.1)), pattern: m.pattern }
  }
  // Up a slope the ground changes: scrub at its foot, scree above, pale rock towards the crest.
  const height = (m: Look): Look => {
    const r = a.rise?.(x, y)
    if (!r) return m
    const f = r.t / r.crest
    return f < 0.3 ? { color: mix(m.color, palette.pine, 0.32), pattern: PATTERN.leaves } : f > 0.72 ? { color: mix(m.color, palette.cream, 0.28), pattern: m.pattern } : m
  }
  switch (code) {
    case "g": return { look: crop(), z: over }
    case "t": return { look: shade(crop()), z: over }
    case "f": {
      // AG change: a shelterbelt (a wood a cell wide) is a hedge broken where no tree stands (the trees' own draw), so from
      // far out, where the trees are not drawn, it still reads as a hedge along the fields; a wood's interior stays whole.
      const belt = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => a.at(x + dx!, y + dy!) === "f").length <= 2
      return { look: shade(belt && hash(x, y, a.seed) >= 0.55 ? L.gap : L.wood), z: over }
    }
    case "r": return { look: shade(height(L.rock)), z: over }
    case "d": return { look: L.sand, z: over }
    case "e": return { look: L.reed, z: over }
    case "y": return { look: L.beach, z: over }
    case "a": return { look: L.strip, z: over }
    case "p": return { look: L.apron, z: over }
    // The sea the plan took from the island is no longer the engine's land: drawn here as the rest of the sea.
    case "s": case "w": return { look: L.sea, z: -0.3 }
    case "h": return { look: L.shallows, z: -0.24 }
  }
  if (core) return null
  switch (code) {
    case "+": return { look: L.road, z: -0.14 }
    case "q": return { look: L.quay, z: -0.12 }
    case "s": case "w": return { look: L.sea, z: -0.3 }
    case "h": return { look: L.shallows, z: -0.24 }
    case "~": case "c": case "m": case "l": case "=": return { look: L.water, z: -0.22 }
    default: return { look: L.land, z: -0.3 }
  }
}

/** The way the ground falls from a cell of a kind towards its edge: the mean step out of it, over 5 × 5. */
const fall = (a: LandArt, x: number, y: number, inside: (c: string) => boolean): [number, number] => {
  let gx = 0, gy = 0
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && !inside(a.at(x + dx, y + dy))) { gx += dx; gy += dy }
  return [gx, gy]
}

/** Trees for woods past the core (the engine plants the core's own): a pine or a poplar. */
function tree(d: Drawing, u: number, v: number, s: number, color: number) {
  drum(d, u, v, 0.05 * s, 0, 10 * s, mat.plain(palette.timber), null, 5)
  drum(d, u, v, 0.28 * s, 8 * s, 26 * s, { color, pattern: PATTERN.leaves }, { color: mixTone(color, 1.08), pattern: PATTERN.leaves }, 6)
}

/** A bridge's deck height over the water: 6.5 m, clear of a barge's wheelhouse and mast (`bridges.ts`). */
export { DECK }

const BRIDGE_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

/**
 * One raised cell of the bridges (`bridges.ts`): its surface from the network's corner heights (a plane where it
 * slopes one way), and, on each side that is not open to the next raised cell, a wall (a span's fascia, or a ramp's
 * or a landing's retaining wall down to the street) under a parapet; nothing at a ramp's foot, where it meets the
 * street. `o` shifts it to a leaf's own origin (its hinge).
 */
function deckCell(d: Drawing, net: BridgeNetwork, c: BridgeCell, city: boolean, o: readonly [number, number, number] = [0, 0, 0]) {
  const deck: Mat = city ? mat.concrete() : { color: palette.stone, pattern: PATTERN.paving }
  const side = mat.plain(mixTone(city ? palette.concreteShade : palette.stoneWorn, 0.9))
  const rail = mat.plain(city ? palette.concrete : palette.stoneWorn)
  const P = (u: number, v: number, z: number): Vertex => [u - o[0], v - o[1], z - o[2]]
  const { x, y } = c
  const z = (sx: number, sy: number) => net.corner(x, y, sx, sy)
  // Corners: (sx, sy) = (-1, -1) at (x, y), and so on round the cell.
  const at = (sx: number, sy: number): Vertex => P(x + (sx > 0 ? 1 : 0), y + (sy > 0 ? 1 : 0), z(sx, sy))
  const nw = at(-1, -1), ne = at(1, -1), se = at(1, 1), sw = at(-1, 1)
  if (Math.abs(nw[2] + se[2] - ne[2] - sw[2]) < 1e-6) face(d, [nw, ne, se, sw], deck, [0, 0, 1])
  else {
    face(d, [nw, ne, se], deck, [0, 0, 1])
    face(d, [nw, se, sw], deck, [0, 0, 1])
  }
  const foot = net.down(x, y)
  for (const [dx, dy] of BRIDGE_DIRS) {
    if (net.linked(x, y, dx, dy) || (foot && foot[0] === dx && foot[1] === dy)) continue
    // The side's two corners, in order along it.
    const [a, b] = dx !== 0 ? [at(dx, -1), at(dx, 1)] : [at(-1, dy), at(1, dy)]
    const base = (p: Vertex): Vertex => [p[0], p[1], c.kind === "span" ? p[2] - DECK_DEPTH : -0.2 - o[2]]
    face(d, [base(a), base(b), b, a], side, [dx, dy, 0])
    // The parapet: a low wall along the edge, its inner face a little in.
    const inset = 0.06
    const ia: Vertex = [a[0] - dx * inset, a[1] - dy * inset, a[2]], ib: Vertex = [b[0] - dx * inset, b[1] - dy * inset, b[2]]
    const up = (p: Vertex): Vertex => [p[0], p[1], p[2] + 2.3]
    face(d, [a, b, up(b), up(a)], rail, [dx, dy, 0])
    face(d, [ia, ib, up(ib), up(ia)], rail, [-dx, -dy, 0])
    face(d, [up(a), up(b), up(ib), up(ia)], rail, [0, 0, 1])
  }
}

/**
 * The town's bridges, but for their opening leaves (the traffic draws and lifts those): every raised cell, and a
 * pier under each span's end that meets the bank without a ramp, wholly on the bank, so the water under the
 * spans stays clear for the craft.
 */
function bridgeworks(d: Drawing, net: BridgeNetwork, city: boolean, wet: (x: number, y: number) => boolean) {
  const pier = mat.plain(mixTone(palette.stoneWorn, 0.8))
  for (const c of net.cells) {
    if (net.opens(c.x, c.y)) continue
    deckCell(d, net, c, city)
    if (c.kind !== "span") continue
    for (const [dx, dy] of BRIDGE_DIRS) {
      const bx = c.x + dx, by = c.y + dy
      if (wet(bx, by) || net.raised(bx, by)) continue
      const ex = dx === 1 ? c.x + 1 : dx === -1 ? c.x : c.x + 0.5, ey = dy === 1 ? c.y + 1 : dy === -1 ? c.y : c.y + 0.5
      const top = net.edge(c.x, c.y, dx, dy) - DECK_DEPTH + 0.2
      block(d, ex + dx * 0.15, ey + dy * 0.15, dx ? 0.12 : 0.34, dy ? 0.12 : 0.34, -2.4, top + 2.4, pier, null)
    }
  }
}

/** An opening span's leaf, drawn about its hinge (the origin) so the traffic can lift it whole. */
export function leafAsset(net: BridgeNetwork, leaf: Leaf, city: boolean): InkAsset {
  const d = new Drawing("bridge-leaf", "Bascule leaf", "")
  const o: readonly [number, number, number] = [leaf.hinge.x, leaf.hinge.y, leaf.hinge.z]
  for (const p of leaf.cells) {
    const c = net.cells.find((q) => q.x === p.x && q.y === p.y)
    if (c) deckCell(d, net, c, city, o)
  }
  // Its counterweight's arm, a short dark beam behind the hinge.
  const steel = mat.plain(palette.workBlue)
  const along = leaf.axis === "x"
  const span = (along ? Math.max(...leaf.cells.map((c) => c.x)) - Math.min(...leaf.cells.map((c) => c.x)) + 1 : Math.max(...leaf.cells.map((c) => c.y)) - Math.min(...leaf.cells.map((c) => c.y)) + 1) / 2
  const back = -leaf.toward * 0.18
  block(d, along ? 0 : back, along ? back : 0, along ? span * 0.9 : 0.16, along ? 0.16 : span * 0.9, -DECK_DEPTH - 1.6, 1.6, steel, steel)
  return d.asset
}

/** A stone revetment along a bank: a low wall at the water's edge of a cell, on its side (dx, dy). */
function revetment(d: Drawing, x: number, y: number, dx: number, dy: number) {
  const m: Mat = { color: mixTone(palette.stoneWorn, 0.95), pattern: PATTERN.earth }
  const ex = dx === 1 ? x + 1 : dx === -1 ? x : x + 0.5, ey = dy === 1 ? y + 1 : dy === -1 ? y : y + 0.5
  block(d, ex - dx * 0.04, ey - dy * 0.04, dx ? 0.04 : 0.5, dy ? 0.04 : 0.5, -0.4, 1.4, m)
}

/** A warehouse shed: a long low hall under a shallow roof, doors along it. */
function shed(d: Drawing, u: number, v: number, a: number, b: number, h: number) {
  block(d, u, v, a, b, 0, h, mat.plain(palette.brick), null)
  roof(d, u, v, a, b, h, 6, a >= b ? "u" : "v", mat.tile(), 0.05, mat.plain(mixTone(palette.brick, 0.92)))
  if (a >= b) for (let t = -a + 0.5; t < a - 0.2; t += 1) block(d, u + t, v + b + 0.01, 0.2, 0.01, 0, h * 0.6, mat.plain(palette.doorGreen), null)
  else for (let t = -b + 0.5; t < b - 0.2; t += 1) block(d, u + a + 0.01, v + t, 0.01, 0.2, 0, h * 0.6, mat.plain(palette.doorGreen), null)
}

/** A derrick crane on the quay's edge: a mast, a boom over the water, and its stay. */
function crane(d: Drawing, u: number, v: number, toward: readonly [number, number], tall: number) {
  const steel = mat.plain(palette.workBlue)
  block(d, u, v, 0.18, 0.18, 0, 3, mat.concrete(), mat.cement())
  block(d, u, v, 0.06, 0.06, 3, tall, steel, null)
  const tip: P3 = [u + toward[0] * 1.6, v + toward[1] * 1.6, tall * 0.85]
  d.line([[u, v, tall * 0.4], tip], 1.5, palette.workBlue)
  d.line([[u, v, tall + 2], tip], 0.8, palette.ink)
  d.line([tip, [tip[0], tip[1], tall * 0.4]], 0.6, palette.ink)
}

/** Bollards along a quay's water edge, every other cell. */
function bollards(d: Drawing, quay: ReadonlyArray<Pt>, wet: (x: number, y: number) => boolean) {
  for (const [i, q] of quay.entries()) {
    if (i % 2) continue
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      if (!wet(q.x + dx, q.y + dy)) continue
      drum(d, q.x + 0.5 + dx * 0.4, q.y + 0.5 + dy * 0.4, 0.06, 0, 2, mat.plain(palette.ink), mat.plain(mixTone(palette.ink, 1.4)), 6)
      break
    }
  }
}

/** The water terminal's works: a timber landing, a stone wharf with a shed and a crane, or a port's quay, sheds and cranes. */
function waterWorks(d: Drawing, a: LandArt) {
  const w = a.water
  if (!w || !w.quay.length) return
  const wet = (x: number, y: number) => WATERS.has(a.at(x, y)) || SEAS.has(a.at(x, y))
  // The quay's edge: a stone (or, at a landing, timber) wall along the water, a little proud of it.
  for (const q of w.quay) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (wet(q.x + dx, q.y + dy)) {
    const m: Mat = w.kind === "jetty" ? { color: palette.timber, pattern: PATTERN.timber } : { color: mixTone(palette.stone, 0.9), pattern: PATTERN.paving }
    const ex = dx === 1 ? q.x + 1 : dx === -1 ? q.x : q.x + 0.5, ey = dy === 1 ? q.y + 1 : dy === -1 ? q.y : q.y + 0.5
    block(d, ex - dx * 0.06, ey - dy * 0.06, dx ? 0.06 : 0.5, dy ? 0.06 : 0.5, -1, 1.8, m)
  }
  bollards(d, w.quay, wet)
  // The landward side of the quay's middle: where the sheds stand.
  const mid = w.quay[Math.floor(w.quay.length / 2)]!
  const out = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).find(([dx, dy]) => wet(mid.x + dx, mid.y + dy)) ?? ([0, 1] as const)
  const back: readonly [number, number] = [-out[0], -out[1]]
  const along: readonly [number, number] = [Math.abs(out[1]), Math.abs(out[0])]
  const at = (i: number, depth: number): [number, number] => {
    const q = w.quay[Math.max(0, Math.min(w.quay.length - 1, i))]!
    return [q.x + 0.5 + back[0] * depth, q.y + 0.5 + back[1] * depth]
  }
  const free = (u: number, v: number) => { const c = a.at(Math.floor(u), Math.floor(v)); return c === "." || c === "g" || c === "b" || c === "f" || c === "y" }
  if (w.kind === "jetty") {
    // A ferry landing: a hut and a lamp.
    const [u, v] = at(1, 1.6)
    if (free(u, v)) {
      block(d, u, v, 0.4, 0.4, 0, 9, mat.plain(palette.timber), null)
      roof(d, u, v, 0.4, 0.4, 9, 4, along[0] ? "u" : "v", mat.thatch(), 0.06, mat.plain(palette.timberShade))
    }
    const [lu, lv] = at(3, 0.6)
    block(d, lu, lv, 0.03, 0.03, 0, 14, mat.plain(palette.ink), null)
    drum(d, lu, lv, 0.09, 14, 1.4, mat.plain(palette.glass), null, 6)
    return
  }
  const sheds = w.kind === "port" ? 2 : 1
  for (let s = 0; s < sheds; s++) {
    const i = Math.round(((s + 0.5) / sheds) * (w.quay.length - 1))
    const [u, v] = at(i, 2.2)
    if (!free(u, v)) continue
    const [ha, hb] = along[0] ? [w.kind === "port" ? 2.2 : 1.6, 0.9] : [0.9, w.kind === "port" ? 2.2 : 1.6]
    shed(d, u, v, ha, hb, 14)
  }
  const cranes = w.kind === "port" ? 2 : 1
  for (let c = 0; c < cranes; c++) {
    const i = Math.round(((c + 1) / (cranes + 1)) * (w.quay.length - 1))
    const [u, v] = at(i, 0.25)
    crane(d, u, v, out, w.kind === "port" ? 46 : 34)
  }
  // A breakwater: a rubble mole with a light at its head.
  if (w.breakwater?.length) {
    for (const p of w.breakwater) block(d, p.x + 0.5, p.y + 0.5, 0.48, 0.48, -1, 2.4, { color: palette.stoneWorn, pattern: PATTERN.earth })
    const head = w.breakwater.at(-1)!
    drum(d, head.x + 0.5, head.y + 0.5, 0.22, 1.4, 16, mat.plain(palette.cream), mat.plain(palette.lacquer), 8)
    drum(d, head.x + 0.5, head.y + 0.5, 0.14, 17.4, 3, mat.plain(palette.glass), mat.plain(palette.lacquer), 8)
  }
}

/** The airstrip or airfield: runway markings, an apron, a hangar that clears the aircraft's wings, a windsock and a tower. */
function airWorks(d: Drawing, a: LandArt) {
  const air = a.air
  if (!air) return
  const L = looks()
  const [x0, y0] = air.from, [x1, y1] = air.to
  const along: readonly [number, number] = Math.abs(x1 - x0) >= Math.abs(y1 - y0) ? [1, 0] : [0, 1]
  const across: readonly [number, number] = [along[1], along[0]]
  const len = Math.hypot(x1 - x0, y1 - y0) + 1, half = air.width / 2
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  // A paved runway past the core; the airstrip is mown grass (its ground is the plan's).
  if (air.kind === "airfield") quad(d, cx - (along[0] ? len / 2 : half), cy - (along[1] ? len / 2 : half), cx + (along[0] ? len / 2 : half), cy + (along[1] ? len / 2 : half), L.runway, -0.2)
  const mark = air.kind === "airfield" ? palette.cream : mixTone(palette.cream, 0.96)
  // Threshold bars at both ends and a dashed centre line (no numbers: no readable text).
  for (const end of [-1, 1]) {
    const ex = cx + along[0] * end * (len / 2 - 0.8), ey = cy + along[1] * end * (len / 2 - 0.8)
    for (let k = -2; k <= 2; k++) {
      const ox = across[0] * k * (half / 3), oy = across[1] * k * (half / 3)
      const p = (s: number, t: number): P3 => [ex + ox + along[0] * s + across[0] * t, ey + oy + along[1] * s + across[1] * t, -0.17]
      d.asset.faces.push({ points: [p(-0.5, -0.06), p(0.5, -0.06), p(0.5, 0.06), p(-0.5, 0.06)], color: mark })
    }
  }
  for (let t = -len / 2 + 3; t < len / 2 - 3; t += 2.5)
    d.line([[cx + along[0] * t, cy + along[1] * t, -0.15], [cx + along[0] * (t + 1.2), cy + along[1] * (t + 1.2), -0.15]], 1.5, mark)
  // Edge markers along both sides.
  for (let t = -len / 2 + 0.5; t <= len / 2; t += 3) for (const s of [-1, 1])
    block(d, cx + along[0] * t + across[0] * s * (half + 0.1), cy + along[1] * t + across[1] * s * (half + 0.1), 0.06, 0.06, 0, 1.2, mat.plain(air.kind === "airfield" ? palette.orange : palette.cream), null)
  // The apron, and the hangar, the hut and the taxiway where the flights expect them (`apron.ts`: the stand is in
  // front of the hangar's door, clear of it and of the hut).
  const ap = air.apron
  quad(d, ap.x, ap.y, ap.x + ap.w, ap.y + ap.h, L.apron, -0.18)
  const lay = apronLayout(air)
  const tw = air.kind === "airfield" ? 0.6 : 0.4
  const [sx, sy] = [lay.stand.x, lay.stand.y], [ox, oy] = lay.onLine
  if (along[0]) quad(d, sx - tw, Math.min(sy, oy), sx + tw, Math.max(sy, oy), L.apron, -0.19)
  else quad(d, Math.min(sx, ox), sy - tw, Math.max(sx, ox), sy + tw, L.apron, -0.19)
  const h = lay.hangar
  block(d, h.x, h.y, h.a, h.b, 0, 12, mat.plain(palette.concreteShade), null)
  roof(d, h.x, h.y, h.a, h.b, 12, 8, h.a >= h.b ? "u" : "v", mat.plain(mixTone(palette.concrete, 1.05)), 0.04, mat.plain(palette.concreteShade))
  // A control hut (a small tower on an airfield) and a windsock by the runway.
  const th = air.kind === "airfield" ? 26 : 10, hut = lay.hut
  block(d, hut.x, hut.y, hut.a * 0.82, hut.b * 0.82, 0, th, mat.plain(palette.cream), null)
  block(d, hut.x, hut.y, hut.a, hut.b, th, 5, mat.plain(palette.glass), mat.cement())
  const wx = cx + along[0] * (len / 2 - 3) + across[0] * (half + 1.2), wy = cy + along[1] * (len / 2 - 3) + across[1] * (half + 1.2)
  block(d, wx, wy, 0.03, 0.03, 0, 18, mat.plain(palette.ink), null)
  d.line([[wx, wy, 18], [wx + 0.5, wy + 0.2, 16.5]], 3, palette.orange)
}

/**
 * AG change: what a coarse block of far land carries, from a 4 × 4 sample of the plan: a wood as a muted canopy of its
 * share of the block in an uneven outline (not the whole block from one sample at its centre), and the shelterbelts
 * across fields (every 18 cells across the grain, `landplan.ts`) as hedges in two-cell dashes, broken here and there.
 */
function farCover(d: Drawing, a: LandArt, L: Looks, bx: number, by: number, B: number) {
  let wood = 0, field = 0, wx = 0, wy = 0
  const rows = new Set<number>(), cols = new Set<number>()
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = bx + 2 + 4 * i, y = by + 2 + 4 * j, c = a.at(x, y)
    if (c === "f") { wood++; wx += x + 0.5; wy += y + 0.5; rows.add(j); cols.add(i) } else if (c === "g") field++
  }
  // A wood fills an area: a shelterbelt along the samples' grid would fill one row or column of them, and is a hedge.
  if (wood >= 5 && rows.size >= 2 && cols.size >= 2) {
    const cx = wx / wood, cy = wy / wood, r = Math.sqrt(((wood / 16) * B * B) / Math.PI), n = 9
    const points: Array<Vertex> = Array.from({ length: n }, (_, k) => {
      const t = (k / n) * Math.PI * 2, s = r * (0.72 + 0.5 * hash(bx + k, by - k, a.seed))
      return [Math.max(bx, Math.min(bx + B, cx + Math.cos(t) * s)), Math.max(by, Math.min(by + B, cy + Math.sin(t) * s)), -0.28]
    })
    d.asset.faces.push({ points, color: L.hedge.color, pattern: L.hedge.pattern })
  }
  if (field < 3) return
  const ux = Math.cos(a.grain), uy = Math.sin(a.grain), vx = -uy, vy = ux
  const corners = [[bx, by], [bx + B, by], [bx, by + B], [bx + B, by + B]] as const
  const us = corners.map(([x, y]) => x * ux + y * uy), ts = corners.map(([x, y]) => x * vx + y * vy)
  for (let k = Math.ceil((Math.min(...us) - 1) / 18); k * 18 <= Math.max(...us); k++) {
    const u0 = 18 * k + 0.5 + 0.5 * (ux + uy)
    for (let t = Math.min(...ts); t <= Math.max(...ts); t += 2) {
      const px = u0 * ux + t * vx, py = u0 * uy + t * vy
      if (px < bx || px >= bx + B || py < by || py >= by + B) continue
      const cx = Math.floor(px), cy = Math.floor(py)
      if (a.at(cx, cy) !== "f" || hash(cx, cy, a.seed + 7) < 0.3) continue
      const ax = vx, ay = vy, wx2 = ux * 0.45, wy2 = uy * 0.45
      d.asset.faces.push({ points: [[px - ax - wx2, py - ay - wy2, -0.27], [px + ax - wx2, py + ay - wy2, -0.27], [px + ax + wx2, py + ay + wy2, -0.27], [px - ax + wx2, py - ay + wy2, -0.27]], color: L.hedge.color, pattern: L.hedge.pattern })
    }
  }
}

/**
 * The land layer: ground bands past the core and over its open plots, linework (hachures on scree, terrace
 * contours on knolls, ripples on dunes, furrows, reed tufts, the surf), revetments, bridges, trees past the
 * core, and the terminals' works. One model.
 */
export function landArtAsset(a: LandArt): InkAsset {
  const { ground, near } = landArtAssets(a)
  return { ...ground, faces: [...ground.faces, ...near.faces], strokes: [...ground.strokes, ...near.strokes] }
}

/**
 * AG change: the land layer in two: the ground (with the relief's hachures and the works), and the close detail (the
 * trees past the core, furrows, ripples, reeds, terraces' lines and the surf), which the scene draws only while the
 * camera is near enough for it to read (`GameScene.setCloseDetail`); from further out the hedges and canopies stand
 * for the trees, and no fine linework speckles the fields.
 */
export function landArtAssets(a: LandArt): { ground: InkAsset; near: InkAsset } {
  const d = new Drawing("land-art", "Land", "")
  const near = new Drawing("land-near", "Land close up", "")
  const L = looks()
  const { x0, y0, x1, y1 } = a.extent
  // Ground, in runs of one look along each row.
  for (let y = y0; y < y1; y++) {
    let run: { x: number; look: Look; z: number } | null = null
    for (let x = x0; x <= x1; x++) {
      const g = x < x1 && !a.built(x, y) ? groundOf(a, L, a.at(x, y), x, y, a.core(x, y)) : null
      if (run && g && run.look.color === g.look.color && run.look.pattern === g.look.pattern && run.z === g.z) continue
      if (run) quad(d, run.x, y, x, y + 1, run.look, run.z)
      run = g ? { x, look: g.look, z: g.z } : null
    }
  }
  // Past the detail, the land runs on in coarse blocks of 16 cells (water, sea or ground by the plan's
  // features), so no zoom finds an edge where the drawing stops. AG change (9 December 2026): the camera's planes now
  // follow the zoom (`camera-depth.ts`), so a whole city on a phone at the least zoom and the lowest tilt sees far past
  // those; beyond them the land runs on in rings of 64-cell and then 256-cell blocks (ground, water or sea, no woods),
  // each ring's box aligned to the next ring's block, out past anything a view can show.
  const rings: ReadonlyArray<{ readonly size: number; readonly reach: number; readonly woods: boolean }> = [
    { size: 16, reach: 384, woods: true },
    { size: 64, reach: 1536, woods: false },
    { size: 256, reach: 6144, woods: false }
  ]
  let inner = { x0, y0, x1, y1 }
  for (const [i, r] of rings.entries()) {
    const align = rings[i + 1]?.size ?? r.size
    const box = {
      x0: Math.floor((inner.x0 - r.reach) / align) * align, y0: Math.floor((inner.y0 - r.reach) / align) * align,
      x1: Math.ceil((inner.x1 + r.reach) / align) * align, y1: Math.ceil((inner.y1 + r.reach) / align) * align
    }
    const B = r.size
    for (let by = box.y0; by < box.y1; by += B) {
      for (let bx = box.x0; bx < box.x1; bx += B) {
        if (bx + B > inner.x0 && bx < inner.x1 && by + B > inner.y0 && by < inner.y1) continue
        const c = a.at(bx + B / 2, by + B / 2)
        const m = SEAS.has(c) ? L.sea : WATERS.has(c) ? L.water : c === "r" ? L.rock : c === "d" ? L.sand : L.land
        quad(d, bx, by, bx + B, by + B, m, SEAS.has(c) ? -0.3 : WATERS.has(c) ? -0.22 : -0.3)
        if (r.woods && !SEAS.has(c) && !WATERS.has(c)) farCover(d, a, L, bx, by, B)
      }
    }
    inner = box
  }
  const hachure = mix(L.rock.color, palette.ink, 0.38), ripple = mixTone(L.sand.color, 0.84), furrow = mixTone(L.crop[0]!.color, 0.86)
  const rocky = (c: string) => c === "r"
  const knolly = (c: string) => c === "r" || c === "t"
  const bridges: Array<Pt> = []
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      // A bridge is the engine's road too: collected before what is built is passed over.
      if (a.at(x, y) === "=") { bridges.push({ x, y }); continue }
      if (a.built(x, y)) continue
      const c = a.at(x, y), core = a.core(x, y), n = hash(x, y, a.seed)
      const u = x + 0.5, v = y + 0.5
      switch (c) {
        case "r": {
          // Hachures: strokes up the slope, long and paired where it is steep at the foot, short and single
          // towards the crest, and a crest line along the top.
          const r = a.rise?.(x, y)
          if (r) {
            const steep = Math.max(0, 1 - r.t / r.crest), [dx, dy] = r.up
            // The crest: a dark line along the top of the ridge.
            if (Math.abs(r.t - r.crest) < 0.71) {
              d.line([[u + dy * 0.6, v - dx * 0.6, -0.19], [u - dy * 0.6, v + dx * 0.6, -0.19]], 2, mix(hachure, palette.ink, 0.5))
              break
            }
            // Contours every four cells up the slope, where this cell and the next one up lie either side of one.
            const next = a.rise?.(Math.round(x + dx), Math.round(y + dy))
            if (next && Math.floor(next.t / 4) !== Math.floor(r.t / 4) && next.t > r.t) d.line([[u + dx * 0.5 + dy * 0.55, v + dy * 0.5 - dx * 0.55, -0.19], [u + dx * 0.5 - dy * 0.55, v + dy * 0.5 + dx * 0.55, -0.19]], 1, mix(hachure, L.rock.color, 0.25))
            // Hachures only where it is steep, at the foot.
            if (steep > 0.6 && n < 0.7) {
              const l = 0.18 + 0.3 * steep
              d.line([[u - dx * l, v - dy * l, -0.2], [u + dx * l, v + dy * l, -0.2]], 1, hachure)
            }
          } else {
            const [gx, gy] = fall(a, x, y, rocky), g = Math.hypot(gx, gy)
            if (g < 0.5 && n > 0.25) break
            const k = g > 0 ? 1 / g : 0, dx = g > 0 ? gx * k : 1, dy = g > 0 ? gy * k : 0, l = g > 4 ? 0.42 : 0.3
            for (const o of g > 4 ? [-0.22, 0.22] : [0]) d.line([[u - o * dy - dx * l, v + o * dx - dy * l, -0.2], [u - o * dy + dx * l, v + o * dx + dy * l, -0.2]], 1, hachure)
          }
          if (!core && n < 0.04) block(d, u + (n - 0.02) * 8, v, 0.18, 0.14, -0.2, 2.5, { color: mixTone(L.rock.color, 0.85), pattern: PATTERN.earth })
          break
        }
        case "t": {
          // Terraces: a contour across the slope.
          const r = a.rise?.(x, y)
          const [gx, gy] = r ? r.up : fall(a, x, y, knolly), g = Math.hypot(gx, gy) || 1
          const ax = -gy / g, ay = gx / g
          near.line([[u - ax * 0.5, v - ay * 0.5, -0.2], [u + ax * 0.5, v + ay * 0.5, -0.2]], 1, mixTone(L.crop[1]!.color, 0.78))
          break
        }
        case "d": {
          // Ripples across the wind.
          const ax = -Math.sin(a.grain), ay = Math.cos(a.grain), wx = Math.cos(a.grain) * 0.08, wy = Math.sin(a.grain) * 0.08
          for (const o of [-0.25, 0.2]) {
            const bx = u + Math.cos(a.grain) * o, by = v + Math.sin(a.grain) * o
            near.line([[bx - ax * 0.38, by - ay * 0.38, -0.2], [bx + wx, by + wy, -0.2], [bx + ax * 0.38, by + ay * 0.38, -0.2]], 1, ripple)
          }
          break
        }
        case "g": {
          if (n < 0.5) break
          const ax = Math.cos(a.grain), ay = Math.sin(a.grain)
          near.line([[u - ax * 0.45, v - ay * 0.45, -0.2], [u + ax * 0.45, v + ay * 0.45, -0.2]], 1, furrow)
          break
        }
        case "e": {
          for (let k = 0; k < 3; k++) {
            const px = x + 0.2 + hash(x, y, k + 1) * 0.6, py = y + 0.2 + hash(y, x, k + 4) * 0.6
            near.line([[px, py, -0.2], [px + 0.03, py, 5 + 3 * hash(x, y, k + 9)]], 1, mixTone(palette.willow, 0.72))
          }
          break
        }
        case "f": {
          if (core) break
          if (n < 0.55) tree(near, x + 0.25 + hash(x, y, 1) * 0.5, y + 0.25 + hash(x, y, 2) * 0.5, 0.8 + hash(x, y, 3) * 0.6, n < 0.3 ? palette.pine : palette.poplar)
          break
        }
        case "s": case "h": {
          // The surf: a pale line just off the shore.
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
            const o = a.at(x + dx, y + dy)
            if (SEAS.has(o) || WATERS.has(o)) continue
            const ex = dx === 1 ? x + 0.85 : dx === -1 ? x + 0.15 : x, ey = dy === 1 ? y + 0.85 : dy === -1 ? y + 0.15 : y
            near.line(dx ? [[ex, ey, -0.18], [ex, ey + 1, -0.18]] : [[ex, ey, -0.18], [ex + 1, ey, -0.18]], 1, mix(palette.sea, palette.cream, 0.55))
          }
          break
        }
        case "b": {
          // A stone revetment where the bank meets the river.
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (a.at(x + dx, y + dy) === "~" || a.at(x + dx, y + dy) === "c") revetment(d, x, y, dx, dy)
          break
        }
      }
    }
  }
  const wet = (x: number, y: number) => WATERS.has(a.at(x, y)) || SEAS.has(a.at(x, y))
  const net = a.bridges ?? bridgeNetwork(bridges, a.street ?? ((x, y) => a.at(x, y) === "+" || a.at(x, y) === "q"))
  bridgeworks(d, net, a.water?.kind === "port", wet)
  waterWorks(d, a)
  airWorks(d, a)
  return { ground: d.asset, near: near.asset }
}
