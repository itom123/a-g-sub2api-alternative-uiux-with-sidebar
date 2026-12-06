/**
 * AG change (not upstream): the period look's own models (六七十年代的中国村镇), drawn with Inkline's
 * primitives in its ink-line style: the homes, and the street and park pieces (a lamp on a wooden
 * pole, a well with a hand pump, a blank blackboard stand, stone tables and stools).
 *
 * Homes are low and wide and face the lane: an earth house (土坯房) or a brick one (砖瓦房), one
 * storey, its ridge along the long side behind a low yard wall with a gate; a burgher's home is a
 * two-storey brick house (二层砖楼), wider than it is tall, with a flat front of evenly spaced
 * rectangular windows. Walls take the material `period.ts` dresses the model in; roofs are tile;
 * doors lacquer; window frames door green. Small chimneys only (a 炕 flue).
 */
import { U } from "../../../game/world/iso.ts"
import { hash } from "./land.ts"
import { Drawing, palette, type Side, type Vertex } from "./primitives.ts"
import { block, iron, stone, wood } from "./workshops.ts"

type Point = readonly [number, number]

/** Turns a model drawn facing +u (its lane on the `right`) to face its lane on `side`. */
export const turnTo = (side: Side) => (u: number, v: number): Point =>
  side === "right" ? [u, v] : side === "left" ? [-v, u] : side === "backRight" ? [-u, -v] : [v, -u]

/** Whether a face whose outward normal is (nu, nv) in the world is lit (as Inkline lights its walls). */
const litFacing = (nu: number, nv: number) => nv > 0.5 || nu < -0.5

/** A model drawn in a frame facing +u, turned to its lane. */
export class Facing {
  readonly d: Drawing
  readonly side: Side
  private readonly at: (u: number, v: number) => Point
  constructor(d: Drawing, side: Side) {
    this.d = d
    this.side = side
    this.at = turnTo(side)
  }
  p(u: number, v: number, z: number): Vertex {
    const [x, y] = this.at(u, v)
    return [x, y, z]
  }
  /** Inkline's box, its middle and half extents given in the frame. */
  box(u: number, v: number, hu: number, hv: number, z: number, h: number, top = palette.roof, width = 1.2) {
    const [x, y] = this.at(u, v)
    const across = this.side === "left" || this.side === "backLeft"
    this.d.box(x, y, across ? hv : hu, across ? hu : hv, z, h, top, palette.left, palette.right, width)
  }
  /** Whether the frame's direction (nu, nv) is lit in the world. */
  lit(nu: number, nv: number) {
    const [x, y] = this.at(nu, nv)
    return litFacing(x, y)
  }
  /** A flat panel on a wall: on the front (+u) or back (-u) at `u`, or a side (+v or -v) at `v`. */
  panel(wall: "front" | "back" | "plus" | "minus", at: number, from: number, to: number, z0: number, z1: number, color: number, width = 0.9, edge = palette.ink) {
    const out = 0.02 * U
    const q = (s: number, z: number): Vertex =>
      wall === "front" ? this.p(at + out, s, z) : wall === "back" ? this.p(at - out, s, z) : wall === "plus" ? this.p(s, at + out, z) : this.p(s, at - out, z)
    this.d.face([q(from, z0), q(to, z0), q(to, z1), q(from, z1)], color, width, edge)
  }
  line(points: ReadonlyArray<readonly [number, number, number]>, width = 0.8, color = palette.ink, opacity = 1) {
    this.d.line(points.map(([u, v, z]) => this.p(u, v, z)), width, color, opacity)
  }
}

/** A window: pale glass in a door-green frame, with a mullion and a transom. */
export const windowAt = (f: Facing, wall: "front" | "back" | "plus" | "minus", at: number, along: number, half: number, z0: number, z1: number) => {
  f.panel(wall, at, along - half, along + half, z0, z1, palette.glass, 0.9, palette.doorGreen)
  const out = (wall === "front" || wall === "plus" ? 0.04 : -0.04) * U
  const mid = (z0 + z1) / 2
  if (wall === "front" || wall === "back") {
    f.line([[at + out, along, z0], [at + out, along, z1]], 0.6, palette.doorGreen)
    f.line([[at + out, along - half, mid + 1], [at + out, along + half, mid + 1]], 0.6, palette.doorGreen)
  } else {
    f.line([[along, at + out, z0], [along, at + out, z1]], 0.6, palette.doorGreen)
    f.line([[along - half, at + out, mid + 1], [along + half, at + out, mid + 1]], 0.6, palette.doorGreen)
  }
}

/** A lacquered double door on the front wall. */
export const door = (f: Facing, at: number, along: number, half: number, height: number, color = palette.lacquer) => {
  f.panel("front", at, along - half, along + half, 0, height, color, 0.9)
  f.line([[at + 0.04 * U, along, 0], [at + 0.04 * U, along, height]], 0.5, palette.ink, 0.8)
  // A step of the stone threshold.
  f.box(at + 0.35 * U, along, 0.35 * U, half + 0.3 * U, 0, 0.6, palette.brickTop, 0.6)
}

/**
 * A tile roof with its ridge along v (the long side faces the lane), over walls from `back` to
 * `front` and from -`side` to +`side`, at `H`, rising `rise`, overhanging `eave`; the gable ends
 * in the walls' own tones. `chimney` puts a small flue (a 炕's) on the back slope.
 */
const roof = (f: Facing, back: number, front: number, side: number, H: number, rise: number, eave: number, chimney: number | null) => {
  const ridge = (back + front) / 2
  const tile = (lit: boolean) => (lit ? palette.tile : palette.tileShade)
  f.d.face([f.p(front + eave, -side - eave, H - 0.6), f.p(front + eave, side + eave, H - 0.6), f.p(ridge, side + eave, H + rise), f.p(ridge, -side - eave, H + rise)], tile(f.lit(1, 0)), 1.1)
  f.d.face([f.p(back - eave, -side - eave, H - 0.6), f.p(back - eave, side + eave, H - 0.6), f.p(ridge, side + eave, H + rise), f.p(ridge, -side - eave, H + rise)], tile(f.lit(-1, 0)), 1.1)
  for (const s of [-1, 1]) f.d.face([f.p(back, s * side, H), f.p(front, s * side, H), f.p(ridge, s * side, H + rise)], f.lit(0, s) ? palette.left : palette.right, 1.1)
  // The ridge's tile cap.
  f.line([[ridge, -side - eave, H + rise + 0.4], [ridge, side + eave, H + rise + 0.4]], 1.4, palette.tileShade)
  if (chimney !== null) f.box(ridge - (ridge - back) * 0.45, chimney, 0.45 * U, 0.45 * U, H + rise * 0.3, rise * 0.7 + 3.5, palette.brickTop, 0.9)
}

/** A low yard wall along the lane (with a gate in the middle) and down both sides to the house. */
const yard = (f: Facing, from: number, height: number, piers: boolean) => {
  const edge = 6.75 * U, gate = 1.5 * U, thick = 0.28 * U
  for (const s of [-1, 1]) {
    f.box(edge, s * (gate + (edge - gate) / 2), thick, (edge - gate) / 2, 0, height, palette.roof, 0.8)
    f.box((from + edge) / 2, s * edge, (edge - from) / 2, thick, 0, height, palette.roof, 0.8)
    if (piers) f.box(edge, s * gate, 0.45 * U, 0.45 * U, 0, height + 2.5, palette.roof, 0.8)
  }
}

export interface PeriodHouseOptions {
  readonly doors?: Partial<Record<Side, boolean>>
  /** How far it is built, 0 → 1 (Inkline's build stage fit). */
  readonly fit?: number
  /** In a city: a burgher's home is a four-storey 苏式 block (工人新村), a citizen's a two-storey house. */
  readonly city?: boolean
}

/** A home's size in the period look: half its width and its height, for the scene's surface effects. */
export const periodHouseSize = (tier: 1 | 2 | 3, city = false) => ({ half: 6.8 * U, height: city && tier === 3 ? 76 : tier === 3 || (city && tier === 2) ? 46 : 29 })

/**
 * A four-storey block of the 工人新村 (a 苏式 workers' estate): a long slab with a plinth, four even
 * bays of windows on every floor, small balconies, a stair door under a canopy in the middle, and a
 * shallow tile roof behind a low parapet.
 */
const cityBlock = (f: Facing, fit: number, h: number) => {
  const front = 3.6 * U, back = -6.4 * U, side = 6.6 * U, floor = 17, floors = 4, H = floors * floor + 2
  f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
  if (fit <= 0.4) return
  f.box((front + back) / 2, 0, (front - back) / 2 + 0.15 * U, side + 0.15 * U, 0, 3.2, palette.brickTop, 0.8)
  const bays = [-4.8 * U, -1.6 * U, 1.6 * U, 4.8 * U]
  const stair = bays[h < 0.5 ? 1 : 2]!
  for (let k = 0; k < floors; k++) {
    const z = k * floor
    if (k > 0) f.line([[front + 0.03 * U, -side, z], [front + 0.03 * U, side, z]], 0.7, palette.ink, 0.6)
    for (const along of bays) {
      if (k === 0 && along === stair) continue
      windowAt(f, "front", front, along, 1.05 * U, z + 5, z + 12.5)
      if (k > 0 && along !== stair && (along < 0) === (h < 0.5)) {
        // A small balcony with its railing.
        f.box(front + 0.7 * U, along, 0.7 * U, 1.35 * U, z + 1, 0.9, palette.brickTop, 0.6)
        f.line([[front + 1.4 * U, along - 1.35 * U, z + 4.5], [front + 1.4 * U, along + 1.35 * U, z + 4.5]], 0.6, palette.ink, 0.9)
        for (const t of [-1.35, -0.45, 0.45, 1.35]) f.line([[front + 1.4 * U, along + t * U, z + 1.9], [front + 1.4 * U, along + t * U, z + 4.5]], 0.4, palette.ink, 0.8)
      }
    }
    for (const along of [-3.2 * U, 3.2 * U]) windowAt(f, "back", back, along, 0.9 * U, z + 5, z + 12.5)
    // The stairwell's small window, half a floor up.
    if (k > 0) windowAt(f, "front", front, stair, 0.55 * U, z - 4, z + 1)
  }
  door(f, front, stair, 1 * U, 14, palette.doorGreen)
  f.box(front + 0.9 * U, stair, 0.9 * U, 1.6 * U, 15, 0.8, palette.roof, 0.6)
  if (fit > 0.5) {
    // A shallow tile roof behind a low parapet along the front.
    f.box(front - 0.2 * U, 0, 0.25 * U, side, H, 2.2, palette.roof, 0.7)
    f.d.face([f.p(front - 0.4 * U, -side, H), f.p(front - 0.4 * U, side, H), f.p((front + back) / 2, side, H + 5), f.p((front + back) / 2, -side, H + 5)], f.lit(1, 0) ? palette.tile : palette.tileShade, 1)
    f.d.face([f.p(back - 0.3 * U, -side, H), f.p(back - 0.3 * U, side, H), f.p((front + back) / 2, side, H + 5), f.p((front + back) / 2, -side, H + 5)], f.lit(-1, 0) ? palette.tile : palette.tileShade, 1)
    for (const sgn of [-1, 1]) f.d.face([f.p(back, sgn * side, H), f.p(front, sgn * side, H), f.p((front + back) / 2, sgn * side, H + 5)], f.lit(0, sgn) ? palette.left : palette.right, 0.9)
  }
}

/** A home in the period look (see the header). */
export function periodHouse(tier: 1 | 2 | 3, variantN: number, options: PeriodHouseOptions = {}) {
  const fit = options.fit ?? 1
  const lane = (["right", "left", "backRight", "backLeft"] as const).find((s) => options.doors?.[s]) ?? "right"
  const d = new Drawing(
    "home",
    tier === 1 ? "Earth house (土坯房)" : tier === 2 ? "Brick house (砖瓦房)" : "Two-storey brick house (二层砖楼)",
    "AG's period home: low and wide, facing its lane."
  )
  d.asset.category = "homes"
  d.asset.reference = { type: "house", tier, variant: variantN }
  d.asset.footprint = 1
  const f = new Facing(d, lane)
  const h = hash(Math.round(variantN * 977), 31)
  const back = -6.4 * U
  if (options.city && tier === 3) {
    cityBlock(f, fit, h)
    return d.asset
  }
  if (tier === 3 || (options.city && tier === 2)) {
    // 二层砖楼: two storeys, a flat front of four even bays, a string course between the floors.
    const front = 1.6 * U, side = 6.3 * U, floor = 19, H = 2 * floor + 1
    f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
    if (fit > 0.4) {
      f.line([[front + 0.03 * U, -side, floor], [front + 0.03 * U, side, floor]], 0.9, palette.ink, 0.8)
      const bays = [-4.7 * U, -1.6 * U, 1.6 * U, 4.7 * U]
      const doorAt = bays[h < 0.5 ? 1 : 2]!
      for (const along of bays) {
        if (along === doorAt) door(f, front, along, 1.05 * U, 15)
        else windowAt(f, "front", front, along, 1.05 * U, 6, 14.5)
        windowAt(f, "front", front, along, 1.05 * U, floor + 5, floor + 13.5)
      }
      for (const along of [-3.2 * U, 3.2 * U]) for (const z of [6, floor + 5]) windowAt(f, "back", back, along, 0.85 * U, z, z + 7.5)
      for (const s of [-1, 1]) for (const z of [6, floor + 5]) windowAt(f, s > 0 ? "plus" : "minus", s * side, (front + back) / 2, 0.8 * U, z, z + 8)
    }
    if (fit > 0.5) roof(f, back, front, side, H, 6.5, 0.45 * U, h < 0.7 ? (h < 0.35 ? -3 : 3) * U : null)
    if (fit > 0.6) {
      // A low brick front wall with a gate, as a work unit's family block has.
      const edge = 6.75 * U
      for (const s of [-1, 1]) f.box(edge, s * (1.5 * U + (edge - 1.5 * U) / 2), 0.25 * U, (edge - 1.5 * U) / 2, 0, 4.5, palette.roof, 0.7)
    }
    return d.asset
  }
  // 土坯房 and 砖瓦房: one storey, the ridge along the long side, behind a low yard wall.
  const front = (tier === 1 ? 0.2 : 0.4) * U,
    side = (tier === 1 ? 5.4 : 6) * U,
    H = tier === 1 ? 19 : 21
  f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
  if (fit > 0.4) {
    door(f, front, 0, 1.15 * U, tier === 1 ? 14.5 : 15.5)
    for (const s of [-1, 1]) windowAt(f, "front", front, s * (tier === 1 ? 3.3 : 3.7) * U, 1.25 * U, 7, 14.5)
    windowAt(f, "back", back, (h < 0.5 ? -2.4 : 2.4) * U, 0.8 * U, 10, 15)
  }
  if (fit > 0.5) roof(f, back, front, side, H, tier === 1 ? 7 : 8, 0.45 * U, (h < 0.5 ? -1 : 1) * (side - 1.4 * U))
  if (fit > 0.6 && h > 0.08) yard(f, front, tier === 1 ? 6 : 7, tier === 2)
  return d.asset
}

/** A street lamp of the period: a bare bulb under an enamel shade, on a wooden pole with a cross arm. */
export function lampPole(d: Drawing, u: number, v: number) {
  block(d, u, v, 0.32 * U, 0.32 * U, 0, 26, wood, 0.55)
  block(d, u, v + 0.9 * U, 0.12 * U, 1.0 * U, 23.5, 0.5, wood, 0.4)
  const at: Vertex = [u, v + 1.75 * U, 22.6]
  // The shade: a shallow cone in work blue enamel over the bulb.
  const rim = Array.from({ length: 12 }, (_, i): Vertex => [at[0] + Math.cos((i * Math.PI) / 6) * 0.9 * U, at[1] + Math.sin((i * Math.PI) / 6) * 0.9 * U, at[2] - 0.6])
  for (let i = 0; i < 12; i++) d.face([rim[i]!, rim[(i + 1) % 12]!, [at[0], at[1], at[2] + 0.8]], i < 6 ? palette.workBlue : palette.tileShade, 0)
  d.line([...rim, rim[0]!], 0.5)
  d.ellipsoid(at[0], at[1], at[2] - 1.4, 0.32 * U, 0.32 * U, 0.7, palette.glass, 0.4, undefined, 10)
  // A wire dropping away from the arm.
  d.line([[u, v + 1.8 * U, 23.8], [u, v + 3 * U, 21.5]], 0.4, palette.ink, 0.7)
}

/** A well with a hand pump (压水井): a brick curb, the pump's iron body and handle, a bucket. */
export function wellPump(d: Drawing, u: number, v: number) {
  block(d, u, v, 3.2 * U, 3.2 * U, 0, 1.2, stone, 0.6)
  block(d, u, v, 2.2 * U, 2.2 * U, 1.2, 2.2, stone, 0.6)
  d.face([[u - 1.7 * U, v - 1.7 * U, 3.42], [u + 1.7 * U, v - 1.7 * U, 3.42], [u + 1.7 * U, v + 1.7 * U, 3.42], [u - 1.7 * U, v + 1.7 * U, 3.42]], palette.waterDeep, 0.5)
  block(d, u + 2.4 * U, v - 1.6 * U, 0.9 * U, 0.9 * U, 1.2, 1.4, stone, 0.5)
  d.cylinder(u + 2.4 * U, v - 1.6 * U, 0.45 * U, 2.6, 8.5, iron[1], iron[0], 0.5, 12)
  d.line([[u + 2.4 * U, v - 1.1 * U, 8.6], [u + 2.4 * U, v - 0.3 * U, 8.2], [u + 2.4 * U, v - 0.2 * U, 7.2]], 1.1, iron[2])
  d.line([[u + 2.4 * U, v - 2 * U, 11.2], [u + 2.4 * U, v - 4.4 * U, 14.5]], 1.2, iron[2])
  d.cylinder(u + 0.9 * U, v - 3.3 * U, 0.7 * U, 0, 3.2, palette.workBlue, palette.glass, 0.5, 12)
}

/** A blackboard stand (黑板报) with nothing written on it: two posts, a board, a little tile roof. */
export function blackboard(d: Drawing, u: number, v: number) {
  for (const s of [-1, 1]) block(d, u, v + s * 3.4 * U, 0.3 * U, 0.3 * U, 0, 19, wood, 0.5)
  block(d, u, v, 0.22 * U, 3.5 * U, 6, 10.5, wood, 0.5)
  d.face([[u + 0.25 * U, v - 3.1 * U, 7], [u + 0.25 * U, v + 3.1 * U, 7], [u + 0.25 * U, v + 3.1 * U, 15.8], [u + 0.25 * U, v - 3.1 * U, 15.8]], 0x2f3a33, 0.8)
  d.face([[u - 0.25 * U, v - 3.1 * U, 7], [u - 0.25 * U, v + 3.1 * U, 7], [u - 0.25 * U, v + 3.1 * U, 15.8], [u - 0.25 * U, v - 3.1 * U, 15.8]], 0x2f3a33, 0.8)
  d.face([[u - 1.4 * U, v - 4.1 * U, 18.4], [u - 1.4 * U, v + 4.1 * U, 18.4], [u, v + 4.1 * U, 20.3], [u, v - 4.1 * U, 20.3]], palette.tileShade, 0.9)
  d.face([[u + 1.4 * U, v - 4.1 * U, 18.4], [u + 1.4 * U, v + 4.1 * U, 18.4], [u, v + 4.1 * U, 20.3], [u, v - 4.1 * U, 20.3]], palette.tile, 0.9)
  block(d, u + 0.55 * U, v, 0.35 * U, 3.3 * U, 6.5, 0.5, wood, 0.4)
}

/** A round stone table with four drum stools (石桌石凳), as under a village's trees. */
export function stoneTable(d: Drawing, u: number, v: number) {
  d.cylinder(u, v, 0.8 * U, 0, 6.4, stone[2], stone[1], 0.5, 14)
  d.cylinder(u, v, 2.3 * U, 6.4, 1.2, stone[1], stone[0], 0.6, 20)
  for (let i = 0; i < 4; i++) {
    const t = (i * Math.PI) / 2 + Math.PI / 4
    d.cylinder(u + Math.cos(t) * 3.6 * U, v + Math.sin(t) * 3.6 * U, 0.85 * U, 0, 4.2, stone[2], stone[0], 0.5, 12)
  }
}
