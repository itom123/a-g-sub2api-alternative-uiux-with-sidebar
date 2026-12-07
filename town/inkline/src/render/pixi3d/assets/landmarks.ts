/**
 * AG change (not upstream): the works a town's policy line plans on its open land (see AG's
 * `town/src/policy.ts`), in the pixel-art kit: mines, oil fields, terraces, orchards and ponds; steel,
 * power, cement, fertiliser and textile works; stations, stores, halls, cinemas and schools. Each stands
 * on its own footprint (w × h cells, centred), bigger and busier when `grand`. Original AG artwork after
 * the period's types (see HAMLET-TOWN-ARCHITECTURE-REFERENCES.md), not any one real site.
 */
import { Drawing, palette, type InkAsset, type Vertex } from "./primitives.ts"
import { block, clock, cone, door, drum, face, flatRoof, mat, mixTone, onWall, panel, roof, shadow, wheel, windows, yardWall, type Mat } from "./commune-kit.ts"
import { PATTERN } from "../pixel-style.ts"
import { box, C, person, Z } from "./figures.ts"
import { lookKey, pumpHouse, quantised, sitedAsset, type SiteLook } from "./site-look.ts"

export type Landmark = {
  readonly kind: string
  /** Its footprint's corner cell and size. */
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly grand: boolean
  readonly variant: number
  /** The state AG's server reports for it (none: as always). */
  readonly look?: SiteLook | null
}

const plain = mat.plain
const pick = (variant: number, salt: number) => {
  const x = Math.sin((variant * 997 + salt * 131) * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
const ground = (d: Drawing, a: number, b: number, m: Mat, z = 0.04) => face(d, [[-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]], m, [0, 0, 1])
const yard = (d: Drawing, a: number, b: number) => ground(d, a - 0.05, b - 0.05, { color: palette.stone, pattern: PATTERN.paving })
/** A brick or concrete chimney with a red-and-white band at the top. */
function stack(d: Drawing, u: number, v: number, r: number, h: number, banded = true) {
  drum(d, u, v, r, 0, h, mat.concrete(), plain(palette.ink), 10)
  if (banded) for (let k = 0; k < 3; k++) drum(d, u, v, r * 1.01, h - 12 + k * 4, 2, plain(k % 2 ? palette.cream : palette.lacquer), null, 10)
  shadow(d, u, v, r, r, h, 0.6)
}
function truck(d: Drawing, u: number, v: number, body: number) {
  block(d, u + 0.07, v, 0.035, 0.04, 1.6, 6, plain(body))
  block(d, u - 0.03, v, 0.07, 0.045, 2, 4, plain(mixTone(body, 0.85)))
  for (const x of [-0.07, 0.07]) for (const s of [-1, 1]) wheel(d, u + x, v + s * 0.047, 0.022, palette.ink, palette.concreteShade)
}
/** A beam between two points in the u-z plane (at v), `w` metres wide and `t` thick: a boom, a stay. */
function beam(d: Drawing, v: number, [u0, z0]: [number, number], [u1, z1]: [number, number], w: number, t: number, m: Mat) {
  const hw = (w / 2) * C, dz = t * Z
  const top: Vertex[] = [[u0, v - hw, z0 + dz], [u1, v - hw, z1 + dz], [u1, v + hw, z1 + dz], [u0, v + hw, z0 + dz]]
  const bottom: Vertex[] = top.map(([u, vv, z]): Vertex => [u, vv, z - dz])
  face(d, top, m, [0, 0, 1])
  face(d, bottom, m, [0, 0, -1])
  for (const s of [-1, 1]) face(d, [[u0, v + s * hw, z0], [u1, v + s * hw, z1], [u1, v + s * hw, z1 + dz], [u0, v + s * hw, z0 + dz]], m, [0, s, 0])
}
/**
 * A mine's dump truck at its real size (about 7 m long, 3 m wide, 1.1 m wheels): the bonnet and an offset
 * cab at the front, the tipping body sloping up to a canopy over the cab, facing +u, standing at height z.
 */
function truckOn(d: Drawing, [u, v, z]: Vertex, body: number) {
  const zm = z / Z, paint = plain(body), dark = plain(mixTone(body, 0.78))
  box(d, u, v, -0.2, 0, 3.0, 0.75, zm + 0.6, 0.45, plain(palette.ink), null)
  box(d, u, v, 2.75, 0, 0.6, 0.85, zm + 1.0, 1.0, paint)
  box(d, u, v, 2.05, -0.6, 0.45, 0.6, zm + 1.05, 1.75, paint)
  box(d, u, v, 2.48, -0.6, 0.02, 0.45, zm + 2.05, 0.6, plain(palette.glass), null)
  box(d, u, v, -0.9, 0, 2.4, 1.45, zm + 1.1, 1.3, dark)
  box(d, u, v, -0.9, 0, 2.3, 1.35, zm + 2.35, 0.08, plain(palette.brickShade), null)
  box(d, u, v, 2.0, 0, 0.55, 1.45, zm + 2.75, 0.12, dark)
  for (const [x, r] of [[2.7, 0.55], [-1.6, 0.55], [-2.75, 0.55]] as const) for (const s of [-1, 1]) wheel(d, u + x * C, v + s * 1.25 * C, r * C, palette.ink, palette.concreteShade)
}
/**
 * An electric power shovel at its real size (after the period's 4 m³ machines): a 5.5 m house with its
 * counterweight on crawler tracks, a gantry on top, the boom raking out about 10 m with the dipper hanging
 * from it, at height z (units) on the pit floor, facing +u.
 */
function powerShovel(d: Drawing, u: number, v: number, z: number) {
  const zm = z / Z, orange = plain(palette.orange), steel = plain(palette.concreteShade)
  for (const s of [-1, 1]) box(d, u, v, 0, s * 1.75, 2.9, 0.65, zm, 1.1, plain(palette.ink))
  box(d, u, v, 0, 0, 2.6, 1.6, zm + 1.1, 0.35, plain(mixTone(palette.ink, 1.4)))
  box(d, u, v, -0.5, 0, 2.75, 2.0, zm + 1.45, 2.7, orange)
  box(d, u, v, -3.0, 0, 0.35, 1.8, zm + 1.45, 1.6, plain(mixTone(palette.orange, 0.8)))
  box(d, u, v, 1.75, 1.35, 0.55, 0.65, zm + 1.45, 3.2, plain(mixTone(palette.orange, 0.9)))
  box(d, u, v, 2.31, 1.35, 0.02, 0.45, zm + 3.3, 0.9, plain(palette.glass), null)
  // The gantry, the boom from the house's foot to its sheave, its stay, the hoist rope and the dipper.
  beam(d, v, [u - 1.2 * C, (zm + 4.15) * Z], [u + 0.4 * C, (zm + 7.5) * Z], 1.6, 0.25, steel)
  beam(d, v, [u + 2.2 * C, (zm + 2.2) * Z], [u + 10.0 * C, (zm + 10.5) * Z], 1.1, 0.7, orange)
  beam(d, v, [u + 0.4 * C, (zm + 7.5) * Z], [u + 10.0 * C, (zm + 11.2) * Z], 0.3, 0.12, steel)
  box(d, u, v, 10.0, 0, 0.03, 0.03, zm + 3.6, 6.9, plain(palette.ink), null)
  box(d, u, v, 9.6, 0, 0.9, 0.85, zm + 2.0, 1.6, steel)
  for (const y of [-0.6, -0.2, 0.2, 0.6]) box(d, u, v, 10.55, y, 0.08, 0.08, zm + 1.85, 0.2, plain(palette.ink), null)
}
function rails(d: Drawing, u0: number, u1: number, v: number) {
  face(d, [[u0, v - 0.06, 0.06], [u1, v - 0.06, 0.06], [u1, v + 0.06, 0.06], [u0, v + 0.06, 0.06]], { color: mixTone(palette.stone, 0.85), pattern: PATTERN.lane }, [0, 0, 1])
  for (const s of [-1, 1]) block(d, (u0 + u1) / 2, v + s * 0.025, (u1 - u0) / 2, 0.004, 0.06, 0.6, plain(palette.ink), null)
  for (let u = u0 + 0.03; u < u1; u += 0.06) block(d, u, v, 0.008, 0.045, 0.05, 0.3, plain(palette.timber), null)
}
/** Whether the work being drawn has its people about (a stopped or repairing work's yards stand empty of its crowd). */
let peopled = true
function people(d: Drawing, a: number, b: number, n: number, variant: number) {
  if (!peopled) return
  // Workers about the yards at the town's measured scale (see figures.ts): from afar a work is busy; close up
  // each is a man or woman in work clothes, a cap, a straw hat or a headscarf, walking or standing.
  const coats = [palette.workBlue, mixTone(palette.doorGreen, 0.8), mixTone(palette.workBlue, 0.75), palette.cream]
  const hats = ["cap", "brim", "top", "none", "hood"] as const
  for (let k = 0; k < n; k++) {
    const u = (pick(variant, k) - 0.5) * a * 1.6, v = (pick(variant, k + 40) - 0.5) * b * 1.6
    const hat = hats[Math.floor(pick(variant, k + 80) * hats.length)]!
    person(d, u, v, { coat: coats[k % coats.length]!, hat, long: hat === "hood" || pick(variant, k + 9) < 0.25 }, k % 2, "swing")
  }
}

const builders: Record<string, (d: Drawing, a: number, b: number, grand: boolean, variant: number, look: SiteLook | null) => void> = {
  openPitMine(d, a, b, grand, variant, look) {
    // A pit stepped in benches down to its floor, its rim a berm of spoil: a power shovel on the floor,
    // dump trucks climbing the benches, a headframe and spoil heaps at the edge.
    const steps = grand ? 5 : 3, rise = 3.2
    const size = (k: number): [number, number] => [a * (0.98 - k * (0.62 / steps)), b * (0.98 - k * (0.62 / steps))]
    const bench = (k: number): Mat => ({ color: k % 2 ? mixTone(palette.adobe, 0.9) : mixTone(palette.brickTop, 0.92), pattern: PATTERN.earth })
    for (let k = 0; k < steps; k++) {
      const [oa, ob] = size(k), [ia, ib] = size(k + 1), z = (steps - k) * rise
      // The bench's top, a ring round the pit.
      face(d, [[-oa, -ob, z], [oa, -ob, z], [ia, -ib, z], [-ia, -ib, z]], bench(k), [0, 0, 1])
      face(d, [[oa, -ob, z], [oa, ob, z], [ia, ib, z], [ia, -ib, z]], bench(k), [0, 0, 1])
      face(d, [[oa, ob, z], [-oa, ob, z], [-ia, ib, z], [ia, ib, z]], bench(k), [0, 0, 1])
      face(d, [[-oa, ob, z], [-oa, -ob, z], [-ia, -ib, z], [-ia, ib, z]], bench(k), [0, 0, 1])
      // Its inner face, down to the next bench, facing the pit's middle.
      const wall: Mat = { color: mixTone(palette.brickShade, 1.12), pattern: PATTERN.earth }, z1 = z - rise
      face(d, [[-ia, -ib, z], [ia, -ib, z], [ia, -ib, z1], [-ia, -ib, z1]], wall, [0, 1, 0])
      face(d, [[ia, -ib, z], [ia, ib, z], [ia, ib, z1], [ia, -ib, z1]], wall, [-1, 0, 0])
      face(d, [[ia, ib, z], [-ia, ib, z], [-ia, ib, z1], [ia, ib, z1]], wall, [0, -1, 0])
      face(d, [[-ia, ib, z], [-ia, -ib, z], [-ia, -ib, z1], [-ia, ib, z1]], wall, [1, 0, 0])
    }
    // The rim's outer slope, and the floor.
    const [oa, ob] = size(0), [fa, fb] = size(steps), top = steps * rise
    face(d, [[-oa, ob, top], [oa, ob, top], [oa + 0.08, ob + 0.08, 0.05], [-oa - 0.08, ob + 0.08, 0.05]], { color: mixTone(palette.adobe, 0.95), pattern: PATTERN.earth }, [0, 1, 0.5])
    face(d, [[oa, -ob, top], [oa, ob, top], [oa + 0.08, ob + 0.08, 0.05], [oa + 0.08, -ob - 0.08, 0.05]], { color: mixTone(palette.adobe, 0.95), pattern: PATTERN.earth }, [1, 0, 0.5])
    face(d, [[-oa, -ob, top], [-oa, ob, top], [-oa - 0.08, ob + 0.08, 0.05], [-oa - 0.08, -ob - 0.08, 0.05]], { color: mixTone(palette.adobe, 0.95), pattern: PATTERN.earth }, [-1, 0, 0.5])
    face(d, [[-oa, -ob, top], [oa, -ob, top], [oa + 0.08, -ob - 0.08, 0.05], [-oa - 0.08, -ob - 0.08, 0.05]], { color: mixTone(palette.adobe, 0.95), pattern: PATTERN.earth }, [0, -1, 0.5])
    face(d, [[-fa, -fb, 0.06], [fa, -fb, 0.06], [fa, fb, 0.06], [-fa, fb, 0.06]], { color: mixTone(palette.brickShade, 0.95), pattern: PATTERN.earth }, [0, 0, 1])
    // A power shovel on the floor loading a dump truck; more trucks on the haul road round the top bench, each
    // along its strip (a bench is wider than a truck).
    powerShovel(d, -fa * 0.5, -fb * 0.25, 0.06)
    truckOn(d, [-fa * 0.5 + 10 * C, -fb * 0.25 + 4.2 * C, 0.06], palette.orange)
    for (let k = 0; k < (grand ? 2 : 1); k++) {
      const [oa, ob] = size(0), [ia, ib] = size(1), mid = (ob + ib) / 2, z = steps * rise
      truckOn(d, [(k ? 0.35 : -0.3) * (oa + ia) / 2, k ? -mid : mid, z], palette.orange)
    }
    for (const [u, v] of [[a * 1.0, -b * 0.95], [-a * 0.98, b * 0.95]] as const) cone(d, u, v, 0.28, 0, 12, { color: mixTone(palette.adobe, 0.85), pattern: PATTERN.earth }, 7)
    for (const [x, y] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]] as const) block(d, a * 0.92 + x, b * 0.92 + y, 0.008, 0.008, 0, 40, plain(palette.workBlue), null)
    block(d, a * 0.92, b * 0.92, 0.08, 0.08, 40, 3, plain(palette.workBlue))
    // Water the server reports in the pit rises bench by bench from the floor: at a level, it fills the pit out to
    // the inner face of the first bench still above it. A pump house on the rim draws it off when pumping.
    if (look && look.water > 0) {
      const zw = Math.min(top - 0.4, look.water * top), k = Math.max(0, Math.min(steps - 1, steps - Math.ceil(zw / rise)))
      const [wa, wb] = size(k + 1)
      face(d, [[-wa, -wb, zw], [wa, -wb, zw], [wa, wb, zw], [-wa, wb, zw]], { color: mixTone(palette.water, 0.92), pattern: PATTERN.water }, [0, 0, 1], true)
    }
    if (look?.pumping) pumpHouse(d, oa * 0.85, -ob * 0.85, [fa * 0.5, -fb * 0.5, Math.max(0.3, (look.water ?? 0) * top)], top)
    people(d, fa, fb, grand ? 5 : 3, variant)
  },
  coalMine(d, a, b, grand, variant) {
    yard(d, a, b)
    // Headframes over the shafts with their winding wheels, the winding house, coal heaps and the rail siding.
    for (const [u, v] of [[-a * 0.45, -b * 0.4], ...(grand ? [[a * 0.3, -b * 0.5] as const] : [])] as const) {
      const g = a * 0.11, H = 64
      for (const [x, y] of [[-g, -g], [g, -g], [-g, g], [g, g]] as const) block(d, u + x, v + y, 0.012, 0.012, 0, H, plain(palette.lacquer), null)
      face(d, [[u + g * 3, v - g, 0], [u + g * 3, v + g, 0], [u + g, v + g, H * 0.8], [u + g, v - g, H * 0.8]], plain(mixTone(palette.lacquer, 0.85)), [1, 0, 0.6])
      block(d, u, v, g * 1.2, g * 1.2, H, 4, plain(palette.lacquer))
      for (const s2 of [-1, 1]) wheel(d, u, v + s2 * g * 0.6, g * 0.9, palette.ink, palette.concrete, 12)
      shadow(d, u, v, g, g, H, 0.6)
    }
    block(d, a * 0.4, b * 0.15, a * 0.45, b * 0.35, 0, 22, mat.redBrick(), null)
    roof(d, a * 0.4, b * 0.15, a * 0.45, b * 0.35, 22, 10, "u", mat.tile(), 0.04, mat.redBrick())
    windows(d, "+v", a * 0.4, b * 0.15, a * 0.45, b * 0.35, 5, 7, 8, 0.04, palette.brickShade)
    stack(d, -a * 0.75, b * 0.55, a * 0.06, 72)
    for (const [u, v] of [[-a * 0.15, b * 0.65], [a * 0.55, b * 0.75]] as const) cone(d, u, v, a * 0.25, 0, 14, plain(0x2e2c2c), 9)
    rails(d, -a, a, -b * 0.9)
    people(d, a, b, grand ? 6 : 3, variant)
  },
  oilField(d, a, b, grand, variant) {
    // Pumpjacks (nodding donkeys) across the field, storage tanks and a pipe rack.
    ground(d, a - 0.02, b - 0.02, { color: mixTone(palette.adobe, 0.95), pattern: PATTERN.earth })
    const n = grand ? 6 : 3
    for (let k = 0; k < n; k++) {
      const u = -a * 0.7 + (k % 3) * a * 0.55, v = -b * 0.5 + Math.floor(k / 3) * b * 0.65
      // A pumpjack (磕头机): an A-frame, the walking beam with its horsehead, the counterweight.
      block(d, u, v, 0.1, 0.05, 0, 2, mat.concrete())
      for (const s2 of [-1, 1]) face(d, [[u - 0.05, v + s2 * 0.035, 2], [u + 0.05, v + s2 * 0.035, 2], [u, v + s2 * 0.02, 22]], plain(palette.ink), [0, s2, 0], true)
      block(d, u + 0.03, v, 0.17, 0.012, 22, 2, plain(palette.ink), null)
      block(d, u + 0.2, v, 0.03, 0.015, 15, 8, plain(palette.ink), null)
      block(d, u - 0.12, v, 0.04, 0.022, 13, 6, plain(palette.lacquer), null)
      block(d, u + 0.2, v, 0.004, 0.004, 2, 13, plain(palette.concreteShade), null)
    }
    for (let k = 0; k < (grand ? 3 : 2); k++) {
      drum(d, a * 0.6, -b * 0.55 + k * b * 0.55, 0.13, 0, 14, plain(palette.cream), plain(palette.concrete), 12)
      shadow(d, a * 0.6, -b * 0.55 + k * b * 0.55, 0.11, 0.11, 14, 0.6)
    }
    block(d, 0, b * 0.85, a * 0.85, 0.008, 4, 1, plain(palette.concreteShade), null)
    people(d, a, b, 3, variant)
  },
  orchard(d, a, b) {
    ground(d, a - 0.03, b - 0.03, { color: mixTone(palette.land, 0.94), pattern: PATTERN.grass })
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const u = -a * 0.75 + c * a * 0.5, v = -b * 0.75 + r * b * 0.5
      block(d, u, v, 0.012, 0.012, 0, 5, plain(palette.timber))
      drum(d, u, v, 0.11, 5, 7, { color: palette.poplar, pattern: PATTERN.leaves }, { color: mixTone(palette.poplar, 1.08), pattern: PATTERN.leaves }, 8)
      for (let k = 0; k < 3; k++) block(d, u + Math.cos(k * 2.1) * 0.1, v + Math.sin(k * 2.1) * 0.1, 0.014, 0.014, 8 + k, 1.5, plain(k % 2 ? palette.orange : palette.lacquer), null)
      shadow(d, u, v, 0.08, 0.08, 10, 0.5)
    }
  },
  fishPonds(d, a, b) {
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
      const u = -a * 0.5 + c * a, v = -b * 0.5 + r * b
      face(d, [[u - a * 0.42, v - b * 0.42, -0.2], [u + a * 0.42, v - b * 0.42, -0.2], [u + a * 0.42, v + b * 0.42, -0.2], [u - a * 0.42, v + b * 0.42, -0.2]], { color: palette.water, pattern: PATTERN.water }, [0, 0, 1])
      for (const s of [-1, 1]) {
        block(d, u + s * a * 0.46, v, 0.03, b * 0.5, -0.2, 1.6, mat.earth(), { color: palette.land, pattern: PATTERN.grass })
        block(d, u, v + s * b * 0.46, a * 0.5, 0.03, -0.2, 1.6, mat.earth(), { color: palette.land, pattern: PATTERN.grass })
      }
    }
    block(d, a * 0.9, b * 0.9, 0.1, 0.08, 0, 10, mat.timber(), null)
    roof(d, a * 0.9, b * 0.9, 0.1, 0.08, 10, 5, "u", mat.thatch(), 0.02)
  },
  terraces(d, a, b, grand) {
    // A hillside cut into terraces (after 大寨), green with rice, each step faced with stone.
    const steps = grand ? 6 : 4
    for (let k = 0; k < steps; k++) {
      const s = 1 - k / steps, z = k * 4
      face(d, [[-a * s, -b * s, z + 4], [a * s, -b * s, z + 4], [a * s, b * s, z + 4], [-a * s, b * s, z + 4]], { color: k === steps - 1 ? palette.poplar : palette.paddy, pattern: k === steps - 1 ? PATTERN.leaves : PATTERN.furrow }, [0, 0, 1])
      block(d, 0, 0, a * s, b * s, z, 4, { color: palette.brickTop, pattern: PATTERN.earth }, null)
    }
    face(d, [[a * 0.3, -b * 0.05, 1], [a * 0.95, -b * 0.05, 1], [a * 0.95, b * 0.05, 1], [a * 0.3, b * 0.05, 1]], { color: palette.water, pattern: PATTERN.water }, [0, 0, 1])
  },
  forestFarm(d, a, b) {
    ground(d, a - 0.03, b - 0.03, { color: mixTone(palette.land, 0.9), pattern: PATTERN.grass })
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const u = -a * 0.8 + c * a * 0.4, v = -b * 0.8 + r * b * 0.4
      block(d, u, v, 0.008, 0.008, 0, 6, plain(palette.timber))
      for (let k = 0; k < 2; k++) cone(d, u, v, 0.075 - k * 0.02, 6 + k * 6, 10, { color: palette.pine, pattern: PATTERN.leaves }, 7)
    }
    block(d, a * 0.85, b * 0.85, 0.1, 0.08, 0, 11, mat.timber(), null)
    roof(d, a * 0.85, b * 0.85, 0.1, 0.08, 11, 5, "u", mat.tile(), 0.02)
  },
  teaGarden(d, a, b) {
    ground(d, a - 0.03, b - 0.03, { color: mixTone(palette.land, 0.92), pattern: PATTERN.grass })
    for (let r = 0; r < 7; r++) block(d, 0, -b * 0.85 + r * b * 0.28, a * 0.85, 0.05, 0, 3.5, { color: mixTone(palette.pine, 1.15), pattern: PATTERN.leaves })
  },
  steelWorks(d, a, b, grand, variant) {
    yard(d, a, b)
    // The blast furnace: a tall tapered shaft with its downcomer and skip bridge, three hot stoves, the cast house.
    const fu = -a * 0.4, fv = -b * 0.35, H = grand ? 96 : 76, r = a * 0.2
    drum(d, fu, fv, r, 0, H * 0.18, plain(palette.redBrickShade), null, 14)
    drum(d, fu, fv, r * 0.95, H * 0.18, H * 0.42, plain(mixTone(palette.concreteShade, 0.85)), null, 14)
    drum(d, fu, fv, r * 0.7, H * 0.6, H * 0.18, plain(mixTone(palette.concreteShade, 0.95)), null, 12)
    drum(d, fu, fv, r * 0.35, H * 0.78, H * 0.22, plain(palette.concreteShade), plain(palette.ink), 10)
    for (const s2 of [-1, 1]) block(d, fu + s2 * r * 0.5, fv + r * 0.9, 0.02, 0.02, H * 0.6, H * 0.35, plain(palette.concreteShade), null)
    // The skip bridge, slanting up to the top.
    face(d, [[fu + a * 0.9, fv - 0.04, 2], [fu + a * 0.9, fv + 0.04, 2], [fu + r * 0.4, fv + 0.04, H * 0.8], [fu + r * 0.4, fv - 0.04, H * 0.8]], plain(palette.workBlue), [1, 0, 1])
    for (let k = 0; k < 3; k++) {
      drum(d, fu - r * 0.6 + k * r * 1.4, fv + r * 2.3, r * 0.55, 0, H * 0.62, plain(palette.concrete), null, 12)
      cone(d, fu - r * 0.6 + k * r * 1.4, fv + r * 2.3, r * 0.56, H * 0.62, r * 25, plain(palette.concreteShade), 12)
    }
    block(d, a * 0.3, b * 0.25, a * 0.55, b * 0.55, 0, 34, mat.redBrick(), null)
    roof(d, a * 0.3, b * 0.25, a * 0.55, b * 0.55, 34, 12, "u", mat.tile(), 0.03, mat.redBrick())
    windows(d, "+v", a * 0.3, b * 0.25, a * 0.55, b * 0.55, 9, 10, 14, 0.04, palette.brickShade, 0xf9c46b)
    windows(d, "+u", a * 0.3, b * 0.25, a * 0.55, b * 0.55, 7, 10, 14, 0.04, palette.brickShade, 0xf9c46b)
    // Slag glowing in its ladles on the rail.
    for (let k = 0; k < 3; k++) drum(d, -a * 0.7 + k * 0.22, b * 0.72, 0.08, 0, 6, plain(palette.ink), plain(palette.orange), 10)
    for (let k = 0; k < (grand ? 4 : 2); k++) stack(d, a * 0.8 - k * a * 0.22, -b * 0.8, a * 0.05, 90 + k * 10)
    shadow(d, fu, fv, r, r, H, 0.8)
    shadow(d, a * 0.3, b * 0.25, a * 0.55, b * 0.55, 40)
    rails(d, -a, a, b * 0.95)
    people(d, a, b, grand ? 8 : 4, variant)
  },
  powerStation(d, a, b, grand) {
    yard(d, a, b)
    // Cooling towers (waisted shells), the turbine hall, the tall banded stack, the coal heap and its conveyor.
    const towers = grand ? 2 : 1, r = b * 0.42, H = grand ? 84 : 70
    for (let k = 0; k < towers; k++) {
      const u = -a * 0.55 + k * r * 2.1, v = -b * 0.4
      for (let s2 = 0; s2 < 8; s2++) {
        const t0 = s2 / 8, t1 = (s2 + 1) / 8, w = (t: number) => r * (1 - 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.15)))
        ringBand(d, u, v, w(t0), w(t1), t0 * H, t1 * H, s2 === 7 ? palette.concreteShade : palette.concrete, 16)
      }
      shadow(d, u, v, r * 0.8, r * 0.8, H, 0.8)
    }
    block(d, a * 0.4, b * 0.35, a * 0.5, b * 0.5, 0, 38, mat.concrete(), null)
    flatRoof(d, a * 0.4, b * 0.35, a * 0.5, b * 0.5, 38, 2, mat.concrete())
    windows(d, "+v", a * 0.4, b * 0.35, a * 0.5, b * 0.5, 7, 6, 24, 0.05, palette.concreteShade)
    windows(d, "+u", a * 0.4, b * 0.35, a * 0.5, b * 0.5, 5, 6, 24, 0.05, palette.concreteShade)
    stack(d, a * 0.82, -b * 0.75, a * 0.06, 120)
    cone(d, -a * 0.5, b * 0.7, b * 0.3, 0, 14, plain(0x2e2c2c), 9)
    face(d, [[-a * 0.3, b * 0.68, 2], [a * 0.0, b * 0.5, 24], [a * 0.0, b * 0.56, 24], [-a * 0.3, b * 0.74, 2]], plain(palette.workBlue), [0, 1, 1])
    for (const x of [-0.7, 0, 0.7]) block(d, x * a, b * 0.97, 0.01, 0.01, 0, 40, plain(palette.ink), null)
    shadow(d, a * 0.4, b * 0.35, a * 0.5, b * 0.5, 44)
  },
  chemicalWorks(d, a, b, grand) {
    yard(d, a, b)
    // Columns, a prilling tower (after 吉化), round tanks and pipe racks.
    for (let k = 0; k < (grand ? 5 : 3); k++) {
      const u = -a * 0.75 + k * a * 0.22
      drum(d, u, -b * 0.55, a * 0.06, 0, 58 + (k % 2) * 10, plain(palette.cream), null, 10)
      cone(d, u, -b * 0.55, a * 0.065, 58 + (k % 2) * 10, 4, plain(palette.concreteShade), 10)
      shadow(d, u, -b * 0.55, a * 0.05, a * 0.05, 64, 0.5)
    }
    const T = grand ? 92 : 74
    block(d, a * 0.45, -b * 0.4, a * 0.14, a * 0.14, 0, T, mat.concrete())
    block(d, a * 0.45, -b * 0.4, a * 0.17, a * 0.17, T, 6, plain(palette.concreteShade))
    for (let k = 0; k < 3; k++) {
      drum(d, -a * 0.55 + k * a * 0.55, b * 0.5, a * 0.2, 0, 16, plain(palette.cream), plain(palette.concrete), 14)
      shadow(d, -a * 0.55 + k * a * 0.55, b * 0.5, a * 0.17, a * 0.17, 16, 0.6)
    }
    for (let k = 0; k < 3; k++) block(d, 0, -b * 0.05 + k * 0.04, a * 0.85, 0.008, 22 + k * 4, 1.2, plain(k === 1 ? palette.lacquer : palette.workBlue), null)
    for (const x of [-0.6, 0, 0.6]) block(d, x * a, -b * 0.05 + 0.04, 0.01, 0.06, 0, 22, plain(palette.concreteShade), null)
    shadow(d, a * 0.45, -b * 0.4, a * 0.14, a * 0.14, T)
  },
  cementWorks(d, a, b, grand) {
    yard(d, a, b)
    // The rotary kiln on its piers, the preheater tower, the silos, a dusty heap.
    for (let k = 0; k < 5; k++) block(d, -a * 0.7 + k * a * 0.35, b * 0.15, 0.04, 0.05, 0, 8 + k * 2, mat.concrete())
    kiln(d, -a * 0.8, a * 0.7, b * 0.15, 12, 22, a * 0.08)
    block(d, a * 0.75, b * 0.15, a * 0.13, a * 0.13, 0, 60, mat.concrete())
    for (let k = 0; k < (grand ? 4 : 3); k++) {
      drum(d, a * 0.55 - k * a * 0.3, -b * 0.55, a * 0.13, 0, 46, mat.concrete(), plain(palette.concreteShade), 12)
      shadow(d, a * 0.55 - k * a * 0.3, -b * 0.55, a * 0.11, a * 0.11, 46, 0.6)
    }
    stack(d, -a * 0.85, -b * 0.75, a * 0.05, 80)
    cone(d, -a * 0.2, b * 0.75, a * 0.28, 0, 12, plain(palette.concrete), 9)
    shadow(d, a * 0.75, b * 0.15, a * 0.13, a * 0.13, 60)
  },
  textileMill(d, a, b, grand) {
    yard(d, a, b)
    // A long north-lit sawtooth hall (after 718 and the period's mills), its offices and boiler stack.
    const h = 18
    block(d, -a * 0.05, 0, a * 0.8, b * 0.6, 0, h, mat.redBrick(), null)
    flatRoof(d, -a * 0.05, 0, a * 0.8, b * 0.6, h, 0, mat.redBrick())
    const teeth = grand ? 6 : 4, step = (1.6 * a) / teeth
    for (let k = 0; k < teeth; k++) {
      const u0 = -a * 0.85 + k * step, u1 = u0 + step
      face(d, [[u0, -b * 0.6, h], [u0, b * 0.6, h], [u1 - 0.03, b * 0.6, h + 8], [u1 - 0.03, -b * 0.6, h + 8]], mat.tile(), [-0.3, 0, 1])
      face(d, [[u1 - 0.03, -b * 0.6, h + 8], [u1 - 0.03, b * 0.6, h + 8], [u1, b * 0.6, h], [u1, -b * 0.6, h]], plain(palette.glass), [1, 0, 0.2])
    }
    windows(d, "+v", -a * 0.05, 0, a * 0.8, b * 0.6, 9, 5, 8, 0.03, palette.brickShade)
    block(d, a * 0.85, b * 0.55, 0.1, 0.2, 0, 24, mat.cream(), null)
    flatRoof(d, a * 0.85, b * 0.55, 0.1, 0.2, 24, 1.5, mat.cream())
    stack(d, a * 0.85, -b * 0.75, 0.06, 54)
    shadow(d, -a * 0.05, 0, a * 0.8, b * 0.6, h + 8)
  },
  furnaces(d, a, b, _grand, variant) {
    // Backyard furnaces (after 五更寮 1958): a row of brick cones glowing at the mouth.
    ground(d, a - 0.05, b - 0.05, mat.soil())
    for (let k = 0; k < 4; k++) {
      const u = -a * 0.55 + (k % 2) * a * 1.1 * 0.9, v = -b * 0.45 + Math.floor(k / 2) * b * 0.9
      drum(d, u, v, 0.1, 0, 12, mat.redBrick(), null, 10)
      cone(d, u, v, 0.1, 12, 5, mat.redBrick(), 10)
      drum(d, u, v, 0.03, 17, 4, mat.redBrick(), plain(palette.orange), 8)
      panel(d, "+v", u, v, 0.1, 0.1, 0, 0.03, 1, 5, plain(palette.orange), 0.02)
    }
    people(d, a, b, 4, variant)
  },
  tractorStation(d, a, b) {
    yard(d, a, b)
    block(d, 0, -b * 0.4, a * 0.85, b * 0.4, 0, 16, mat.greyBrick(), null)
    roof(d, 0, -b * 0.4, a * 0.85, b * 0.4, 16, 8, "u", mat.tile(), 0.04, mat.greyBrick())
    for (const t of [-0.6, 0, 0.6]) panel(d, "+v", 0, -b * 0.4, a * 0.85, b * 0.4, t, 0.1, 0, 12, mat.timber(), 0.008)
    for (let k = 0; k < 3; k++) {
      const u = -a * 0.55 + k * a * 0.55, v = b * 0.45
      block(d, u, v, 0.08, 0.035, 3, 5, plain(palette.lacquer))
      block(d, u - 0.04, v, 0.03, 0.03, 8, 5, plain(palette.lacquer))
      for (const s of [-1, 1]) { wheel(d, u - 0.045, v + s * 0.045, 0.04, palette.ink, palette.orange); wheel(d, u + 0.05, v + s * 0.045, 0.025, palette.ink, palette.orange) }
    }
    shadow(d, 0, -b * 0.4, a * 0.85, b * 0.4, 20)
  },
  reservoir(d, a, b, grand) {
    // A reservoir behind a concrete dam (after 佛子岭's arches) with its sluices; a pumping house.
    face(d, [[-a * 0.95, -b * 0.95, -0.25], [a * 0.95, -b * 0.95, -0.25], [a * 0.95, b * 0.35, -0.25], [-a * 0.95, b * 0.35, -0.25]], { color: palette.waterDeep, pattern: PATTERN.water }, [0, 0, 1])
    block(d, 0, b * 0.45, a, 0.08, -0.25, 14, mat.concrete(), plain(palette.concreteShade))
    for (let k = 0; k < (grand ? 7 : 5); k++) {
      const u = -a * 0.8 + k * ((1.6 * a) / ((grand ? 7 : 5) - 1))
      block(d, u, b * 0.55, 0.035, 0.02, 0, 12, mat.concrete())
      panel(d, "+v", u, b * 0.45, 0.04, 0.08, 0, 0.025, 4, 11, plain(palette.water), 0.03)
    }
    block(d, a * 0.7, b * 0.8, 0.12, 0.1, 0, 14, mat.whitewash(), null)
    roof(d, a * 0.7, b * 0.8, 0.12, 0.1, 14, 6, "u", mat.tile(), 0.03, mat.whitewash())
  },
  aqueduct(d, a, b, grand) {
    // 渡槽: a channel carried on arched piers across the land (after 红旗渠, 奇峰渡槽).
    const n = Math.round(a * 4), h = grand ? 26 : 20
    for (let k = 0; k <= n; k++) {
      const u = -a + (k / n) * 2 * a
      block(d, u, 0, 0.035, 0.06, 0, h, { color: palette.stone, pattern: PATTERN.brick })
    }
    block(d, 0, 0, a, 0.08, h, 5, { color: palette.stone, pattern: PATTERN.brick }, null)
    face(d, [[-a, -0.05, h + 4.5], [a, -0.05, h + 4.5], [a, 0.05, h + 4.5], [-a, 0.05, h + 4.5]], { color: palette.water, pattern: PATTERN.water }, [0, 0, 1])
    shadow(d, 0, 0, a, 0.06, h + 5, 0.5)
  },
  railwayStation(d, a, b, grand) {
    yard(d, a, b)
    // The station house with its clock tower, a platform under a canopy, the tracks and a train.
    const sb = b * 0.4
    block(d, 0, -b * 0.45, a * 0.55, sb, 0, 22, mat.cream(), null)
    roof(d, 0, -b * 0.45, a * 0.55, sb, 22, 9, "u", mat.tile(), 0.03, null, a * 0.3)
    windows(d, "+v", 0, -b * 0.45, a * 0.55, sb, 9, 6, 10, 0.035, palette.creamShade)
    block(d, 0, -b * 0.45, 0.09, 0.09, 22, 22, mat.cream())
    roof(d, 0, -b * 0.45, 0.09, 0.09, 44, 8, "u", mat.tile(), 0.02, null, 0.06)
    clock(d, "+v", 0, -b * 0.45, 0.09, 0.09, 0, 38, 3.4)
    face(d, [[-a * 0.95, b * 0.0, 2], [a * 0.95, b * 0.0, 2], [a * 0.95, b * 0.18, 2], [-a * 0.95, b * 0.18, 2]], mat.paving(), [0, 0, 1])
    for (let k = -4; k <= 4; k++) block(d, k * a * 0.2, b * 0.09, 0.006, 0.006, 2, 10, plain(palette.doorGreen), null)
    block(d, 0, b * 0.09, a * 0.9, 0.1, 12, 1, plain(palette.doorGreen))
    rails(d, -a, a, b * 0.45)
    if (grand) rails(d, -a, a, b * 0.78)
    // A locomotive and carriages.
    block(d, -a * 0.6, b * 0.45, 0.16, 0.045, 1.5, 9, plain(palette.ink))
    drum(d, -a * 0.6 + 0.12, b * 0.45, 0.012, 10, 5, plain(palette.ink), plain(palette.ink), 6)
    block(d, -a * 0.6 + 0.12, b * 0.45, 0.01, 0.046, 3, 3, plain(palette.lacquer), null)
    for (let k = 0; k < 3; k++) {
      block(d, -a * 0.2 + k * 0.38, b * 0.45, 0.17, 0.05, 2, 9, plain(palette.doorGreen))
      windows(d, "+v", -a * 0.2 + k * 0.38, b * 0.45, 0.17, 0.05, 5, 5, 3, 0.012, palette.doorGreen, palette.cream)
    }
    shadow(d, 0, -b * 0.45, a * 0.55, sb, 26)
  },
  departmentStore(d, a, b, grand) {
    // 百货大楼: four cream storeys with a corner entrance and a band of shop windows.
    const floors = grand ? 5 : 4, h = floors * 12
    yard(d, a, b)
    block(d, 0, 0, a * 0.8, b * 0.8, 0, h, mat.cream(), null)
    flatRoof(d, 0, 0, a * 0.8, b * 0.8, h, 3, mat.cream())
    for (let fl = 1; fl < floors; fl++) for (const w of ["+u", "+v", "-u", "-v"] as const) windows(d, w, 0, 0, a * 0.8, b * 0.8, 7, 3.5 + fl * 12, 7, 0.03, palette.creamShade)
    for (const w of ["+u", "+v"] as const) {
      panel(d, w, 0, 0, a * 0.8, b * 0.8, 0, a * 0.72, 1, 9, plain(palette.glass), 0.006)
      panel(d, w, 0, 0, a * 0.8, b * 0.8, 0, a * 0.74, 9.5, 11.5, plain(palette.lacquer), 0.01)
    }
    door(d, "+v", 0, 0, a * 0.8, b * 0.8, 0, 0.08, 9, palette.doorGreen)
    block(d, 0, 0, 0.08, 0.08, h, 8, mat.cream())
    shadow(d, 0, 0, a * 0.8, b * 0.8, h + 6)
  },
  exhibitionHall(d, a, b, grand) {
    // 展览馆: a symmetrical hall with wings and a central spire (after the period's exhibition halls).
    yard(d, a, b)
    block(d, 0, -b * 0.2, a * 0.85, b * 0.4, 0, 22, mat.cream(), null)
    flatRoof(d, 0, -b * 0.2, a * 0.85, b * 0.4, 22, 3, mat.cream())
    windows(d, "+v", 0, -b * 0.2, a * 0.85, b * 0.4, 9, 6, 12, 0.035, palette.creamShade)
    block(d, 0, -b * 0.2, 0.2, 0.2, 22, 14, mat.cream())
    block(d, 0, -b * 0.2, 0.13, 0.13, 36, 12, mat.cream())
    cone(d, 0, -b * 0.2, 0.08, 48, grand ? 40 : 28, plain(palette.wheat), 4)
    for (let k = -3; k <= 3; k++) drum(d, k * 0.09, -b * 0.2 + b * 0.4 + 0.05, 0.016, 0, 18, mat.cream(), mat.cream(), 8)
    block(d, 0, -b * 0.2 + b * 0.4 + 0.05, 0.32, 0.04, 18, 3, mat.cream())
    face(d, [[-a * 0.6, b * 0.35, 0.08], [a * 0.6, b * 0.35, 0.08], [a * 0.6, b * 0.9, 0.08], [-a * 0.6, b * 0.9, 0.08]], { color: palette.land, pattern: PATTERN.grass }, [0, 0, 1])
    shadow(d, 0, -b * 0.2, a * 0.85, b * 0.4, 30)
  },
  stadium(d, a, b) {
    // A stadium: a coral running track round a green pitch, stands on two sides with floodlights.
    face(d, [[-a * 0.85, -b * 0.75, 0.06], [a * 0.85, -b * 0.75, 0.06], [a * 0.85, b * 0.75, 0.06], [-a * 0.85, b * 0.75, 0.06]], plain(mixTone(palette.lacquer, 0.85)), [0, 0, 1])
    face(d, [[-a * 0.65, -b * 0.5, 0.08], [a * 0.65, -b * 0.5, 0.08], [a * 0.65, b * 0.5, 0.08], [-a * 0.65, b * 0.5, 0.08]], { color: mixTone(palette.paddy, 1.05), pattern: PATTERN.grass }, [0, 0, 1])
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) block(d, 0, s * (b * 0.82 + k * 0.05), a * 0.8, 0.025, 0, 3 + k * 3, mat.concrete(), plain(k % 2 ? palette.doorGreen : palette.concreteShade))
      for (const x of [-a * 0.9, a * 0.9]) { block(d, x, s * b * 0.95, 0.01, 0.01, 0, 40, plain(palette.concreteShade), null); block(d, x, s * b * 0.95, 0.05, 0.02, 40, 4, plain(palette.cream)) }
    }
  },
  cinema(d, a, b) {
    yard(d, a, b)
    block(d, 0, 0, a * 0.75, b * 0.75, 0, 24, mat.cream(), null)
    roof(d, 0, 0, a * 0.75, b * 0.75, 24, 10, "u", mat.tile(), 0.03, mat.cream())
    panel(d, "+v", 0, 0, a * 0.75, b * 0.75, 0, a * 0.6, 14, 19, plain(palette.plum), 0.01)
    panel(d, "+v", 0, 0, a * 0.75, b * 0.75, 0, a * 0.55, 15, 18, plain(palette.cream), 0.014)
    for (const t of [-0.5, 0, 0.5]) door(d, "+v", 0, 0, a * 0.75, b * 0.75, t, 0.06, 10, palette.doorGreen)
    windows(d, "+u", 0, 0, a * 0.75, b * 0.75, 3, 8, 10, 0.04, palette.creamShade)
    shadow(d, 0, 0, a * 0.75, b * 0.75, 30)
  },
  school(d, a, b, _grand, variant) {
    // A two-storey school round three sides of a playground with a basketball court.
    for (const [u, v, aa, bb] of [[0, -b * 0.6, a * 0.85, b * 0.3], [-a * 0.7, b * 0.15, a * 0.15, b * 0.5]] as const) {
      block(d, u, v, aa, bb, 0, 26, mat.whitewash(), null)
      roof(d, u, v, aa, bb, 26, 9, aa > bb ? "u" : "v", mat.redTile(), 0.03, mat.whitewash())
      for (const z of [4, 16]) windows(d, aa > bb ? "+v" : "+u", u, v, aa, bb, aa > bb ? 8 : 4, z, 7, 0.035, palette.doorGreen)
      shadow(d, u, v, aa, bb, 32)
    }
    face(d, [[-a * 0.45, -b * 0.15, 0.06], [a * 0.85, -b * 0.15, 0.06], [a * 0.85, b * 0.85, 0.06], [-a * 0.45, b * 0.85, 0.06]], mat.paving(), [0, 0, 1])
    for (const x of [-0.1, a * 0.65]) { block(d, x, b * 0.35, 0.008, 0.008, 0, 14, plain(palette.concreteShade), null); block(d, x, b * 0.35, 0.03, 0.004, 14, 4, plain(palette.cream)) }
    people(d, a * 0.6, b * 0.5, 6, variant)
  },
  canteen(d, a, b, _grand, variant) {
    // 食堂: a long hall with a tall chimney and a water tower.
    yard(d, a, b)
    block(d, 0, -b * 0.1, a * 0.8, b * 0.45, 0, 18, mat.greyBrick(), null)
    roof(d, 0, -b * 0.1, a * 0.8, b * 0.45, 18, 10, "u", mat.tile(), 0.04, mat.greyBrick())
    windows(d, "+v", 0, -b * 0.1, a * 0.8, b * 0.45, 6, 6, 8, 0.04, palette.timber)
    door(d, "+v", 0, -b * 0.1, a * 0.8, b * 0.45, 0, 0.07, 11, palette.doorGreen, mat.tile())
    stack(d, -a * 0.6, -b * 0.4, 0.04, 34, false)
    shadow(d, 0, -b * 0.1, a * 0.8, b * 0.45, 26)
    people(d, a * 0.8, b * 0.3, 4, variant)
  }
}

/** A waisted ring band of a cooling tower. */
function ringBand(d: Drawing, u: number, v: number, r0: number, r1: number, z0: number, z1: number, color: number, n = 12) {
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2
    face(d, [[u + Math.cos(a0) * r0, v + Math.sin(a0) * r0, z0], [u + Math.cos(a1) * r0, v + Math.sin(a1) * r0, z0], [u + Math.cos(a1) * r1, v + Math.sin(a1) * r1, z1], [u + Math.cos(a0) * r1, v + Math.sin(a0) * r1, z1]], { color, pattern: PATTERN.concrete }, [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0.1])
  }
}
/** A long kiln: a cylinder lying along u from u0 to u1, its axis at height z0 rising to z1. */
function kiln(d: Drawing, u0: number, u1: number, v: number, z0: number, z1: number, r: number, n = 10) {
  const rz = (r * 45.25) / 1.1547
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2
    const p = (u: number, z: number, a: number): Vertex => [u, v + Math.cos(a) * r, z + Math.sin(a) * rz]
    face(d, [p(u0, z0, a0), p(u1, z1, a0), p(u1, z1, a1), p(u0, z0, a1)], { color: k % 3 === 0 ? palette.concreteShade : palette.concrete, pattern: PATTERN.none }, [0, Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2)])
  }
}

/**
 * One planned work, centred on its own footprint, in the state AG's server reports for it (`look`): the
 * open-pit mine floods bench by bench and pumps; any work weathers, stands in water, stops or is repaired.
 */
export function landmarkAsset(kind: string, w: number, h: number, grand: boolean, variant: number, look: SiteLook | null = null): InkAsset {
  const q = quantised(look)
  const d = new Drawing(`landmark-${kind}${lookKey(q)}`, kind, "A work the town's policy line planned on its open land.")
  d.asset.category = "buildings"
  d.asset.footprint = Math.max(w, h)
  const build = builders[kind]
  peopled = !q || (q.state !== "stopped" && q.state !== "repair")
  try {
    if (build) build(d, w / 2, h / 2, grand, variant, q)
  } finally {
    peopled = true
  }
  if (!q) return d.asset
  const height = Math.max(8, ...d.asset.faces.flatMap((f) => f.points.map((p) => p[2])))
  // The pit draws its own water and pump; everything else of the state is the same for every work.
  const rest = kind === "openPitMine" ? { ...q, water: 0, pumping: false } : q
  return sitedAsset(d.asset, rest, Math.min(w, h) / 2 - 0.05, Math.min(w, h) / 2 - 0.3, Math.min(height, 60))
}

/** Every planned work of a town, as one model in grid space. */
export function landmarksAsset(list: ReadonlyArray<Landmark>): InkAsset {
  const out: InkAsset = { id: "landmarks", title: "Planned works", note: "", faces: [], strokes: [] }
  for (const l of list) {
    const a = landmarkAsset(l.kind, l.w, l.h, l.grand, l.variant, l.look ?? null), cu = l.x + l.w / 2, cv = l.y + l.h / 2
    for (const f of a.faces) out.faces.push({ ...f, points: f.points.map(([u, v, z]): Vertex => [u + cu, v + cv, z]) })
    for (const s of a.strokes) out.strokes.push({ ...s, points: s.points.map(([u, v, z]): Vertex => [u + cu, v + cv, z]) })
  }
  return out
}
export { onWall, yardWall }
