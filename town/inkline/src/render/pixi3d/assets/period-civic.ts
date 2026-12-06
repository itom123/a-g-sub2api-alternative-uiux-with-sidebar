/**
 * AG change (not upstream): the period look's set pieces, replacing what read as Europe (the
 * design session's art direction, phase 2):
 * - the seat of government, a walled compound with a gate and a loudspeaker pole: 队部 (a plain
 *   one-storey office), 大队部 (longer, with a veranda and a roofed gate), 镇委 (two storeys under a
 *   hipped roof) and 市委 (three storeys, a porch of plain square columns); no dome, tower, banner,
 *   flag or emblem;
 * - the 礼堂: a long brick hall with a stepped front and tall plain windows (no cupola or cross);
 * - the 碾坊: a stone roller on its millstone under a tiled shed, beside a small store (no sails);
 * - the 粮站: a ring of round granaries with conical tile roofs on a raised floor;
 * - the 供销社: a lime-washed shop with a raised front, wide windows and a blue awning.
 * Each faces its lane (the side with a road), drawn as if the lane were on +u and turned.
 */
import type { KindId } from "../../../game/content/index.ts"
import { U } from "../../../game/world/iso.ts"
import { Drawing, palette, type Side, type Vertex } from "./primitives.ts"
import { door, Facing, windowAt } from "./period-pieces.ts"
import { block, iron, stone, wood } from "./workshops.ts"

export interface PeriodBuildingOptions {
  readonly doors?: Partial<Record<Side, boolean>>
  readonly fit?: number
  /** The seat of a city (市委) rather than a town (镇委), at the hall's top level. */
  readonly city?: boolean
}

const laneOf = (doors: PeriodBuildingOptions["doors"]): Side => (["right", "left", "backRight", "backLeft"] as const).find((s) => doors?.[s]) ?? "right"

const start = (id: string, title: string, kind: KindId, size: number) => {
  const d = new Drawing(id, title, "AG's period look (六七十年代的中国村镇).")
  d.asset.category = "buildings"
  d.asset.reference = { type: "building", kind }
  d.asset.footprint = size
  return d
}

/** A tile roof with its ridge along v (eaves on the front and back). */
const roofAlongV = (f: Facing, back: number, front: number, side: number, H: number, rise: number, eave = 0.5 * U) => {
  const ridge = (back + front) / 2
  f.d.face([f.p(front + eave, -side - eave, H - 0.6), f.p(front + eave, side + eave, H - 0.6), f.p(ridge, side + eave, H + rise), f.p(ridge, -side - eave, H + rise)], f.lit(1, 0) ? palette.tile : palette.tileShade, 1.1)
  f.d.face([f.p(back - eave, -side - eave, H - 0.6), f.p(back - eave, side + eave, H - 0.6), f.p(ridge, side + eave, H + rise), f.p(ridge, -side - eave, H + rise)], f.lit(-1, 0) ? palette.tile : palette.tileShade, 1.1)
  for (const s of [-1, 1]) f.d.face([f.p(back, s * side, H), f.p(front, s * side, H), f.p(ridge, s * side, H + rise)], f.lit(0, s) ? palette.left : palette.right, 1.1)
  f.line([[ridge, -side - eave, H + rise + 0.4], [ridge, side + eave, H + rise + 0.4]], 1.4, palette.tileShade)
}

/** A tile roof with its ridge along u (a gable end on the front), for a hall running back from the lane. */
const roofAlongU = (f: Facing, back: number, front: number, side: number, H: number, rise: number, eave = 0.5 * U) => {
  for (const s of [-1, 1])
    f.d.face([f.p(back - eave, s * (side + eave), H - 0.6), f.p(front + eave, s * (side + eave), H - 0.6), f.p(front + eave, 0, H + rise), f.p(back - eave, 0, H + rise)], f.lit(0, s) ? palette.tile : palette.tileShade, 1.1)
  f.d.face([f.p(back, -side, H), f.p(back, side, H), f.p(back, 0, H + rise)], f.lit(-1, 0) ? palette.left : palette.right, 1.1)
  f.line([[back - eave, 0, H + rise + 0.4], [front + eave, 0, H + rise + 0.4]], 1.4, palette.tileShade)
}

/** A hipped tile roof (四坡顶). */
const hipRoof = (f: Facing, back: number, front: number, side: number, H: number, rise: number, eave = 0.6 * U) => {
  const inset = Math.min((front - back) / 2, side) * 0.85, mid = (back + front) / 2
  const r0: Vertex = f.p(mid, -side + inset, H + rise), r1: Vertex = f.p(mid, side - inset, H + rise)
  const c = (u: number, v: number): Vertex => f.p(u, v, H - 0.6)
  const fb = front + eave, bb = back - eave, s = side + eave
  f.d.face([c(fb, -s), c(fb, s), r1, r0], f.lit(1, 0) ? palette.tile : palette.tileShade, 1.1)
  f.d.face([c(bb, -s), c(bb, s), r1, r0], f.lit(-1, 0) ? palette.tile : palette.tileShade, 1.1)
  f.d.face([c(bb, s), c(fb, s), r1], f.lit(0, 1) ? palette.tile : palette.tileShade, 1.1)
  f.d.face([c(bb, -s), c(fb, -s), r0], f.lit(0, -1) ? palette.tile : palette.tileShade, 1.1)
  f.d.line([r0, r1], 1.4, palette.tileShade)
}

/** A loudspeaker on a wooden pole (大喇叭), its horn turned to the lane. */
const loudspeaker = (f: Facing, u: number, v: number) => {
  f.box(u, v, 0.32 * U, 0.32 * U, 0, 32, palette.roof, 0.6)
  f.box(u, v, 1.1 * U, 0.12 * U, 29, 0.5, palette.roof, 0.4)
  const mouth = Array.from({ length: 10 }, (_, i): Vertex => {
    const t = (i / 10) * Math.PI * 2
    return f.p(u + 2.4 * U, v + 0.2 * U + Math.cos(t) * 0.9 * U, 30.6 + Math.sin(t) * 1.5)
  })
  const throat = f.p(u + 0.5 * U, v + 0.2 * U, 30.6)
  for (let i = 0; i < 10; i++) f.d.face([mouth[i]!, mouth[(i + 1) % 10]!, throat], i < 5 ? palette.brickTop : palette.brick, 0)
  f.d.line([...mouth, mouth[0]!], 0.6)
}

/** A blank blackboard (黑板报) on two posts, its face to the lane. */
const board = (f: Facing, u: number, v: number) => {
  for (const s of [-1, 1]) f.box(u, v + s * 3.4 * U, 0.3 * U, 0.3 * U, 0, 17, palette.roof, 0.5)
  f.box(u, v, 0.2 * U, 3.4 * U, 6, 9.5, palette.roof, 0.5)
  f.panel("front", u + 0.2 * U, v - 3.1 * U, v + 3.1 * U, 6.8, 14.8, 0x2f3a33, 0.8)
}

/** A walled yard: a low wall at the plot's edge, a gate on the lane, its piers (and roof, when `roofed`). */
const compound = (f: Facing, edge: number, height: number, gate: number, roofed: boolean) => {
  const thick = 0.35 * U
  for (const s of [-1, 1]) {
    f.box(edge, s * (gate + (edge - gate) / 2), thick, (edge - gate) / 2, 0, height, palette.roof, 0.8)
    f.box(0, s * edge, edge, thick, 0, height, palette.roof, 0.8)
    f.box(edge, s * gate, 0.7 * U, 0.7 * U, 0, height + 6, palette.roof, 0.9)
  }
  f.box(-edge, 0, thick, edge, 0, height, palette.roof, 0.8)
  if (roofed) roofAlongV(f, edge - 1.4 * U, edge + 1.4 * U, gate + 0.4 * U, height + 6, 3.2, 0.3 * U)
  // The path in from the gate.
  f.d.face([f.p(edge, -gate + 0.6 * U, 0.03), f.p(edge, gate - 0.6 * U, 0.03), f.p(-edge * 0.35, gate - 0.6 * U, 0.03), f.p(-edge * 0.35, -gate + 0.6 * U, 0.03)], palette.road, 0.5)
}

/** Windows along the front of a block, `floors` high, with a door in the middle. */
const frontage = (f: Facing, front: number, side: number, floors: number, floor: number, bays: number, doorHalf: number) => {
  const pitch = (2 * side) / bays
  for (let i = 0; i < bays; i++) {
    const along = -side + pitch * (i + 0.5)
    for (let k = 0; k < floors; k++) {
      if (k === 0 && Math.abs(along) < doorHalf + 0.6 * U) continue
      windowAt(f, "front", front, along, Math.min(1.3 * U, pitch * 0.3), k * floor + 7, k * floor + 16)
    }
  }
  door(f, front, 0, doorHalf, 17, palette.doorGreen)
  for (let k = 1; k < floors; k++) f.line([[front + 0.03 * U, -side, k * floor], [front + 0.03 * U, side, k * floor]], 0.8, palette.ink, 0.7)
}

/** The seat of government by its level (0 队部, 1 大队部, 2 镇委, or 市委 in a city). */
export function periodHall(level: number, options: PeriodBuildingOptions = {}) {
  const fit = options.fit ?? 1
  const city = level >= 2 && options.city === true
  const name = level <= 0 ? "队部" : level === 1 ? "大队部" : city ? "市委" : "镇委"
  const d = start(level <= 0 ? "townhall" : level === 1 ? "brigade-office" : city ? "city-committee" : "town-committee", `${name}`, "townhall", 3)
  const f = new Facing(d, laneOf(options.doors))
  const edge = 22.3 * U, back = -21 * U
  if (fit > 0.5) compound(f, edge, level >= 2 ? 10 : 8, level >= 2 ? 4 * U : 3.2 * U, level >= 1)
  if (level <= 0) {
    const front = -8 * U, side = 14 * U, H = 24
    f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
    if (fit > 0.4) frontage(f, front, side, 1, 0, 6, 1.4 * U)
    if (fit > 0.5) roofAlongV(f, back, front, side, H, 9)
    if (fit > 0.6) {
      loudspeaker(f, edge - 2.4 * U, -5.6 * U)
      board(f, 6 * U, 9 * U)
    }
  } else if (level === 1) {
    const front = -6.5 * U, side = 17 * U, H = 26
    f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
    if (fit > 0.4) frontage(f, front, side, 1, 0, 8, 1.6 * U)
    if (fit > 0.5) {
      roofAlongV(f, back, front, side, H, 10)
      // A veranda (廊) along the front: posts and a lean-to of tile.
      for (let i = -3; i <= 3; i++) f.box(front + 3.6 * U, i * 5.4 * U, 0.35 * U, 0.35 * U, 0, 21, palette.roof, 0.6)
      f.d.face([f.p(front + 4.4 * U, -side, 21), f.p(front + 4.4 * U, side, 21), f.p(front, side, 24.5), f.p(front, -side, 24.5)], f.lit(1, 0) ? palette.tile : palette.tileShade, 1)
    }
    if (fit > 0.6) {
      loudspeaker(f, edge - 2.6 * U, -6.6 * U)
      board(f, 8 * U, 12 * U)
    }
  } else if (!city) {
    const front = -4 * U, side = 16 * U, floor = 22, H = 2 * floor + 1
    f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
    if (fit > 0.4) frontage(f, front, side, 2, floor, 8, 1.8 * U)
    if (fit > 0.5) hipRoof(f, back, front, side, H, 12)
    if (fit > 0.6) loudspeaker(f, edge - 2.8 * U, -7.4 * U)
  } else {
    const front = -4.5 * U, side = 17 * U, floor = 21, H = 3 * floor + 1
    f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2), palette.roof)
    if (fit > 0.4) frontage(f, front, side, 3, floor, 9, 2 * U)
    if (fit > 0.5) {
      // A parapet round the flat roof, and a porch of plain square columns under a slab.
      f.box(front - 0.4 * U, 0, 0.4 * U, side, H, 2.4, palette.roof, 0.8)
      f.box(back + 0.4 * U, 0, 0.4 * U, side, H, 2.4, palette.roof, 0.8)
      for (const s of [-1, 1]) f.box((front + back) / 2, s * (side - 0.4 * U), (front - back) / 2, 0.4 * U, H, 2.4, palette.roof, 0.8)
      for (const v of [-4.5 * U, -1.5 * U, 1.5 * U, 4.5 * U]) f.box(front + 4 * U, v, 0.6 * U, 0.6 * U, 0, 20, palette.roof, 0.8)
      f.box(front + 2.2 * U, 0, 2.6 * U, 6 * U, 20, 2.2, palette.roof, 0.9)
      f.box(front + 5.8 * U, 0, 1.2 * U, 5.2 * U, 0, 1.2, palette.roof, 0.6)
    }
    if (fit > 0.6) loudspeaker(f, edge - 2.8 * U, -8.4 * U)
  }
  return d.asset
}

/** The 礼堂: a long brick hall running back from the lane, its stepped front on the lane. */
export function assemblyHall(level: number, options: PeriodBuildingOptions = {}) {
  const fit = options.fit ?? 1
  const d = start("chapel", "礼堂", "chapel", 2)
  const f = new Facing(d, laneOf(options.doors))
  const front = 10.5 * U, back = -14 * U, side = level > 0 ? 9.5 * U : 8.5 * U, H = level > 0 ? 34 : 30, rise = 9
  f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
  if (fit > 0.4) {
    const along = [-11, -6.5, -2, 2.5, 7].map((x) => x * U)
    for (const s of [-1, 1]) for (const u of along) windowAt(f, s > 0 ? "plus" : "minus", s * side, u, 1.2 * U, 9, H - 6)
    door(f, front, 0, 2 * U, 21, palette.doorGreen)
    for (const s of [-1, 1]) windowAt(f, "front", front, s * 5 * U, 1 * U, 9, 19)
    // A plain canopy over the door, and the steps up to it.
    f.box(front + 1.4 * U, 0, 1.4 * U, 3.2 * U, 22, 1.2, palette.roof, 0.8)
    f.box(front + 1.2 * U, 0, 1.2 * U, 3.6 * U, 0, 1.6, palette.roof, 0.6)
  }
  if (fit > 0.5) {
    roofAlongU(f, back, front - 0.3 * U, side, H, rise)
    // The stepped front (阶梯山墙), standing clear of the roof.
    const steps: ReadonlyArray<readonly [number, number]> = [
      [-side, H], [-side, H + 3], [-0.62 * side, H + 3], [-0.62 * side, H + 7.5], [-0.28 * side, H + 7.5], [-0.28 * side, H + rise + 4],
      [0.28 * side, H + rise + 4], [0.28 * side, H + 7.5], [0.62 * side, H + 7.5], [0.62 * side, H + 3], [side, H + 3], [side, H]
    ]
    for (const at of [front + 0.02 * U, front - 0.6 * U]) f.d.face(steps.map(([v, z]) => f.p(at, v, z)), f.lit(1, 0) ? palette.left : palette.right, 1)
    for (let i = 0; i < steps.length - 1; i++) {
      const [v0, z0] = steps[i]!, [v1, z1] = steps[i + 1]!
      if (z0 === z1) f.d.face([f.p(front + 0.02 * U, v0, z0), f.p(front + 0.02 * U, v1, z1), f.p(front - 0.6 * U, v1, z1), f.p(front - 0.6 * U, v0, z0)], palette.brickTop, 0.6)
    }
  }
  return d.asset
}

/** The 碾坊: a stone roller on its millstone under a tiled shed, a small store behind. */
export function millShed(options: PeriodBuildingOptions = {}) {
  const fit = options.fit ?? 1
  const d = start("mill", "碾坊", "mill", 2)
  const f = new Facing(d, laneOf(options.doors))
  // The store.
  const sb = -14 * U, sf = -6.5 * U, sside = 8.5 * U, SH = 20
  f.box((sb + sf) / 2, 0, (sf - sb) / 2, sside, 0, SH * Math.min(1, fit + 0.2))
  if (fit > 0.4) {
    door(f, sf, -3 * U, 1.2 * U, 15, palette.doorGreen)
    windowAt(f, "front", sf, 3.5 * U, 1 * U, 8, 14)
  }
  if (fit > 0.5) roofAlongV(f, sb, sf, sside, SH, 7)
  // The shed: four posts and a tile roof over the millstone.
  const c = 4 * U, half = 5.6 * U
  if (fit > 0.4) for (const a of [-1, 1]) for (const b of [-1, 1]) f.box(c + a * half, b * half, 0.4 * U, 0.4 * U, 0, 21, palette.roof, 0.6)
  if (fit > 0.5) roofAlongV(f, c - half, c + half, half, 21, 6, 0.8 * U)
  if (fit > 0.6) {
    const [x, y] = [f.p(c, 0, 0)[0], f.p(c, 0, 0)[1]]
    d.cylinder(x, y, 4.2 * U, 0, 3.2, stone[2], stone[0], 0.7, 24)
    d.cylinder(x, y, 0.35 * U, 3.2, 5.5, iron[1], iron[0], 0.5, 8)
    // The roller (碾滚子) lies across the stone, along the frame's v.
    const roller = f.p(c + 1.8 * U, -0.9 * U, 0)
    const alongV = f.side === "right" || f.side === "backRight"
    const mid = alongV ? roller[1] : roller[0]
    d.log(alongV ? "v" : "u", alongV ? roller[0] : roller[1], mid - 1.5 * U, mid + 1.5 * U, 3.2, 2.3, stone[1], stone[0])
    block(d, x, y, 0.15 * U, 2.6 * U, 7.6, 0.45, wood, 0.4)
    for (const [du, dv] of [[-3.2, 2.6], [-2.4, 3.4]] as const) {
      const at = f.p(c + du * U, dv * U, 0)
      d.sack(at[0], at[1])
    }
  }
  return d.asset
}

/** The 粮站: a ring of round granaries (土圆仓) with conical tile roofs, on a raised floor. */
export function granaryRing(options: PeriodBuildingOptions = {}) {
  const fit = options.fit ?? 1
  const d = start("granary", "粮站", "granary", 2)
  const f = new Facing(d, laneOf(options.doors))
  block(d, 0, 0, 13.6 * U, 13.6 * U, 0, 1.6, [palette.brickTop, palette.brick, palette.brickShade], 0.7)
  const height = 18 * Math.min(1, fit + 0.2)
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    const at = f.p(a * 6.2 * U, b * 6.2 * U, 0)
    d.cylinder(at[0], at[1], 4.3 * U, 1.6, height, palette.lime, palette.limeShade, 1, 24)
    if (fit > 0.5) {
      const ring = Array.from({ length: 24 }, (_, i): Vertex => [at[0] + Math.cos((i / 24) * Math.PI * 2) * 4.9 * U, at[1] + Math.sin((i / 24) * Math.PI * 2) * 4.9 * U, 1.6 + height - 0.4])
      for (let i = 0; i < 24; i++) {
        const t = ((i + 0.5) / 24) * Math.PI * 2
        d.face([ring[i]!, ring[(i + 1) % 24]!, [at[0], at[1], 1.6 + height + 8]], Math.cos(t) < 0 || Math.sin(t) > 0 ? palette.tile : palette.tileShade, 0)
      }
      d.line([...ring, ring[0]!], 1.1)
    }
  }
  // A small weighing shed at the front, under a tile roof.
  if (fit > 0.5) {
    for (const s of [-1, 1]) f.box(12.4 * U, s * 2.6 * U, 0.3 * U, 0.3 * U, 1.6, 12, palette.roof, 0.5)
    roofAlongV(f, 10.6 * U, 13.4 * U, 3 * U, 13.6, 2.8, 0.3 * U)
  }
  return d.asset
}

/** The 供销社: a lime-washed shop with a raised front, wide windows and a blue awning. */
export function supplyCoop(level: number, options: PeriodBuildingOptions = {}) {
  const fit = options.fit ?? 1
  const d = start("market", "供销社", "market", 2)
  const f = new Facing(d, laneOf(options.doors))
  const front = 6 * U, back = -13 * U, side = 12 * U, H = level > 0 ? 40 : 24
  f.box((front + back) / 2, 0, (front - back) / 2, side, 0, H * Math.min(1, fit + 0.2))
  if (fit > 0.4) {
    for (const s of [-1, 1]) {
      f.panel("front", front, s * 3.4 * U, s * 10 * U, 5, 16, palette.glass, 0.9, palette.doorGreen)
      for (const k of [5.6, 7.8]) f.line([[front + 0.04 * U, s * k * U, 5], [front + 0.04 * U, s * k * U, 16]], 0.6, palette.doorGreen)
    }
    door(f, front, 0, 2.1 * U, 17, palette.doorGreen)
    if (level > 0) for (const v of [-8.4, -4.2, 4.2, 8.4]) windowAt(f, "front", front, v * U, 1.2 * U, 27, 35)
  }
  if (fit > 0.5) {
    // The raised front (a false front with a stepped middle) above the flat roof.
    const top = H + 5, mid = H + 9
    f.d.face([f.p(front + 0.02 * U, -side, H), f.p(front + 0.02 * U, -side, top), f.p(front + 0.02 * U, -4 * U, top), f.p(front + 0.02 * U, -4 * U, mid), f.p(front + 0.02 * U, 4 * U, mid), f.p(front + 0.02 * U, 4 * U, top), f.p(front + 0.02 * U, side, top), f.p(front + 0.02 * U, side, H)], f.lit(1, 0) ? palette.left : palette.right, 1)
    // The blue awning over the windows.
    f.d.face([f.p(front, -side + 0.8 * U, 18.5), f.p(front, side - 0.8 * U, 18.5), f.p(front + 3 * U, side - 0.8 * U, 16.5), f.p(front + 3 * U, -side + 0.8 * U, 16.5)], palette.workBlue, 1)
    for (let i = 1; i < 8; i++) {
      const v = -side + 0.8 * U + (i * (2 * side - 1.6 * U)) / 8
      f.line([[front, v, 18.5], [front + 3 * U, v, 16.5]], 0.6, palette.lime, 0.9)
    }
  }
  if (fit > 0.6) {
    const crate = (u: number, v: number, color: number) => {
      const at = f.p(u, v, 0)
      d.crate(at[0], at[1], 0, color)
    }
    crate(front + 5 * U, -8 * U, palette.workBlue)
    crate(front + 5 * U, -5.4 * U, palette.doorGreen)
    const basket = f.p(front + 5 * U, 7 * U, 0)
    d.barrel(basket[0], basket[1], 1.2 * U, 0, 5, palette.wheat)
  }
  return d.asset
}

/** The period model of a building, or null when Inkline's own (recoloured) stands. */
export function periodBuilding(id: KindId, level: number, options: PeriodBuildingOptions = {}) {
  switch (id) {
    case "townhall":
      return periodHall(level, options)
    case "chapel":
      return assemblyHall(level, options)
    case "mill":
      return millShed(options)
    case "granary":
      return granaryRing(options)
    case "market":
      return supplyCoop(level, options)
    default:
      return null
  }
}
