/**
 * AG change (not upstream): the kit the town's pixel-art architecture is built from (see
 * `commune.ts`). Every face is lit by one sun, from the upper left of the usual view, in a few bands
 * (tops brightest, the left walls in half light, the right walls in shade, shadows a little cooler),
 * and casts its shadow down and to the right; no ink outlines, which the pixel pass draws from depth.
 * Materials carry their pixel surfaces (tile courses, brick bond, whitewash, rammed earth, timber).
 */
import { Drawing, palette, type Vertex } from "./primitives.ts"
import { floorScale, heightScale } from "./space.ts"
import { PATTERN } from "../pixel-style.ts"

/** Where the sun is, in world space (x along u, y up, z along v): high, from -u and +v. */
const SUN = (() => {
  const v = [-0.8, 1.15, 0.36]
  const l = Math.hypot(v[0]!, v[1]!, v[2]!)
  return v.map((n) => n / l) as [number, number, number]
})()

type V3 = [number, number, number]
const world = ([u, v, z]: Vertex): V3 => [u * floorScale, z * heightScale, v * floorScale]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** A colour in the band of light a face of normal `n` (world) gets. */
export function lit(color: number, n: V3): number {
  const l = Math.hypot(n[0], n[1], n[2]) || 1
  const k = (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]) / l
  const band = k > 0.7 ? 1.04 : k > 0.35 ? 0.95 : k > -0.05 ? 0.84 : 0.72
  // Shade leans cool, light leans warm, as pixel art paints them.
  const tint = band < 0.8 ? [0.93, 0.96, 1.06] : band > 1 ? [1.02, 1.0, 0.97] : [1, 1, 1]
  return [16, 8, 0].reduce((out, s, i) => out | (Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * band * tint[i]!))) << s), 0)
}

/** The kit's materials: a base colour and its pixel surface. */
export const mat = {
  whitewash: () => ({ color: palette.lime, pattern: PATTERN.plaster }),
  greyBrick: () => ({ color: palette.brick, pattern: PATTERN.brick }),
  redBrick: () => ({ color: palette.redBrick, pattern: PATTERN.brick }),
  earth: () => ({ color: palette.adobe, pattern: PATTERN.earth }),
  concrete: () => ({ color: palette.concrete, pattern: PATTERN.concrete }),
  cream: () => ({ color: palette.cream, pattern: PATTERN.plaster }),
  timber: () => ({ color: palette.timber, pattern: PATTERN.timber }),
  tile: () => ({ color: palette.tile, pattern: PATTERN.tile }),
  redTile: () => ({ color: palette.redTile, pattern: PATTERN.tile }),
  thatch: () => ({ color: palette.thatch, pattern: PATTERN.thatch }),
  cement: () => ({ color: palette.brickTop, pattern: PATTERN.paving }),
  paving: () => ({ color: palette.stone, pattern: PATTERN.paving }),
  soil: () => ({ color: palette.soil, pattern: PATTERN.furrow }),
  plain: (color: number) => ({ color, pattern: PATTERN.none })
} as const
export type Mat = { readonly color: number; readonly pattern: number }

/**
 * A face, lit by the sun. `out` is roughly which way it faces (to orient its normal); its colour is
 * `m.color` in its band of light, unless `flat`.
 */
export function face(d: Drawing, points: ReadonlyArray<Vertex>, m: Mat, out: Vertex = [0, 0, 1], flat = false, opacity = 1) {
  const p = points.map(world)
  let n = cross(sub(p[1]!, p[0]!), sub(p[2]!, p[0]!))
  if (Math.hypot(...n) < 1e-9 && p.length > 3) n = cross(sub(p[2]!, p[0]!), sub(p[3]!, p[0]!))
  const o = world(out)
  if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = [-n[0], -n[1], -n[2]]
  // A copy recolours its sentinel colours (a walker's jacket), so those are never shaded.
  const sentinel = m.color >= 0xff0000 && m.color <= 0xff00ff
  d.asset.faces.push({ points, color: flat || sentinel ? m.color : lit(m.color, n), pattern: m.pattern, ...(opacity < 1 ? { opacity } : {}) })
}

/** A wheel standing upright (its axle along v, rolling along u): a rim and a hub. */
export function wheel(d: Drawing, u: number, v: number, r: number, tyre: number, hub: number, n = 10) {
  const rz = (r * floorScale) / heightScale
  const ring = (k: number, s: number): Vertex => [u + Math.cos((k / n) * Math.PI * 2) * r * s, v, rz + Math.sin((k / n) * Math.PI * 2) * rz * s]
  face(d, Array.from({ length: n }, (_, k) => ring(k, 1)), mat.plain(tyre), [0, Math.sign(v) || 1, 0])
  face(d, Array.from({ length: n }, (_, k): Vertex => { const p = ring(k, 0.45); return [p[0], v + (Math.sign(v) || 1) * 0.002, p[2]] }), mat.plain(hub), [0, Math.sign(v) || 1, 0], true)
}

/** A box from z to z+h over u±a, v±b: four walls in `m`, a top in `top` (none if null). */
export function block(d: Drawing, u: number, v: number, a: number, b: number, z: number, h: number, m: Mat, top: Mat | null = m) {
  face(d, [[u + a, v - b, z], [u + a, v + b, z], [u + a, v + b, z + h], [u + a, v - b, z + h]], m, [1, 0, 0])
  face(d, [[u - a, v + b, z], [u + a, v + b, z], [u + a, v + b, z + h], [u - a, v + b, z + h]], m, [0, 1, 0])
  face(d, [[u - a, v - b, z], [u - a, v + b, z], [u - a, v + b, z + h], [u - a, v - b, z + h]], m, [-1, 0, 0])
  face(d, [[u - a, v - b, z], [u + a, v - b, z], [u + a, v - b, z + h], [u - a, v - b, z + h]], m, [0, -1, 0])
  if (top) face(d, [[u - a, v - b, z + h], [u + a, v - b, z + h], [u + a, v + b, z + h], [u - a, v + b, z + h]], top, [0, 0, 1])
}

/** A cylinder (n sides) from z to z+h; its top in `top` (none if null). */
export function drum(d: Drawing, u: number, v: number, r: number, z: number, h: number, m: Mat, top: Mat | null = m, n = 12) {
  const ring = (k: number): [number, number] => [u + Math.cos((k / n) * Math.PI * 2) * r, v + Math.sin((k / n) * Math.PI * 2) * r]
  for (let k = 0; k < n; k++) {
    const [x0, y0] = ring(k), [x1, y1] = ring(k + 1), mx = (x0 + x1) / 2 - u, my = (y0 + y1) / 2 - v
    face(d, [[x0, y0, z], [x1, y1, z], [x1, y1, z + h], [x0, y0, z + h]], m, [mx, my, 0])
  }
  if (top) face(d, Array.from({ length: n }, (_, k): Vertex => [...ring(k), z + h]), top, [0, 0, 1])
}

/** A cone or n-sided pyramid roof over a drum. */
export function cone(d: Drawing, u: number, v: number, r: number, z: number, rise: number, m: Mat, n = 6) {
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2
    const p0: Vertex = [u + Math.cos(a0) * r, v + Math.sin(a0) * r, z], p1: Vertex = [u + Math.cos(a1) * r, v + Math.sin(a1) * r, z]
    face(d, [p0, p1, [u, v, z + rise]], m, [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 1])
  }
}

/**
 * A pitched roof over u±a, v±b from z, its ridge `rise` higher along `axis`, its eaves out by `over`;
 * the gable ends in `ends` (the walls' material) when given. `hip` slopes the ends too.
 */
export function roof(d: Drawing, u: number, v: number, a: number, b: number, z: number, rise: number, axis: "u" | "v", m: Mat, over = 0.03, ends: Mat | null = null, hip = 0) {
  const P = (along: number, across: number, h: number): Vertex => (axis === "u" ? [u + along, v + across, h] : [u + across, v + along, h])
  const out = (along: number, across: number, h: number): Vertex => (axis === "u" ? [along, across, h] : [across, along, h])
  const L = (axis === "u" ? a : b) + over, W = (axis === "u" ? b : a) + over, drop = (rise * over) / Math.max(0.01, W - over)
  const ridge = L - (hip > 0 ? Math.min(L * 0.9, hip) : 0)
  for (const s of [-1, 1]) face(d, [P(-L, s * W, z - drop), P(L, s * W, z - drop), P(ridge, 0, z + rise), P(-ridge, 0, z + rise)], m, out(0, s, 1.4))
  if (hip > 0) for (const s of [-1, 1]) face(d, [P(s * L, -W, z - drop), P(s * L, W, z - drop), P(s * ridge, 0, z + rise)], m, out(s, 0, 1.4))
  else {
    // The gable ends: the wall's own triangle under the roof, and the roof's verge.
    const inner = axis === "u" ? a : b, span = axis === "u" ? b : a
    if (ends) for (const s of [-1, 1]) face(d, [P(s * inner, -span, z), P(s * inner, span, z), P(s * inner, 0, z + rise * (1 - over / Math.max(0.01, W)))], ends, out(s, 0, 0))
    for (const s of [-1, 1]) face(d, [P(s * L, -W, z - drop), P(s * L, W, z - drop), P(s * L, 0, z + rise)], m, out(s, 0, 0.2))
  }
  // A ridge capping, a shade darker.
  face(d, [P(-ridge, -0.012, z + rise), P(ridge, -0.012, z + rise), P(ridge, 0.012, z + rise + 1.2), P(-ridge, 0.012, z + rise + 1.2)], { color: mixTone(m.color, 0.82), pattern: 0 }, [0, 0, 1])
}

/** A colour darker (k < 1) or lighter (k > 1). */
export const mixTone = (c: number, k: number) => [16, 8, 0].reduce((out, s) => out | (Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k))) << s), 0)

/** A flat roof with a parapet `p` high, over u±a, v±b at z. */
export function flatRoof(d: Drawing, u: number, v: number, a: number, b: number, z: number, p: number, wall: Mat, top: Mat = mat.cement()) {
  face(d, [[u - a, v - b, z + 0.2], [u + a, v - b, z + 0.2], [u + a, v + b, z + 0.2], [u - a, v + b, z + 0.2]], top, [0, 0, 1])
  if (p > 0) {
    const t = 0.02
    block(d, u + a - t, v, t, b, z, p, wall)
    block(d, u - a + t, v, t, b, z, p, wall)
    block(d, u, v + b - t, a - 2 * t, t, z, p, wall)
    block(d, u, v - b + t, a - 2 * t, t, z, p, wall)
  }
}

export type Wall = "+u" | "+v" | "-u" | "-v"
/** A point on the wall `w` of a box centred (u, v) with halves a, b: `t` from -1 to 1 along it, at height z, `out` in front. */
export function onWall(w: Wall, u: number, v: number, a: number, b: number, t: number, z: number, out = 0.004): Vertex {
  switch (w) {
    case "+u": return [u + a + out, v + t * b, z]
    case "-u": return [u - a - out, v - t * b, z]
    case "+v": return [u - t * a, v + b + out, z]
    case "-v": return [u + t * a, v - b - out, z]
  }
}
export const wallNormal = (w: Wall): Vertex => (w === "+u" ? [1, 0, 0] : w === "-u" ? [-1, 0, 0] : w === "+v" ? [0, 1, 0] : [0, -1, 0])
/** A wall's length in grid units. */
const wallLength = (w: Wall, a: number, b: number) => (w === "+u" || w === "-u" ? b : a)

/** A rectangle on a wall: `t` along (-1…1), `w` its half width in grid units, from z0 to z1. */
export function panel(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, w: number, z0: number, z1: number, m: Mat, out = 0.004) {
  const half = w / wallLength(wall, a, b)
  face(d, [onWall(wall, u, v, a, b, t - half, z0, out), onWall(wall, u, v, a, b, t + half, z0, out), onWall(wall, u, v, a, b, t + half, z1, out), onWall(wall, u, v, a, b, t - half, z1, out)], m, wallNormal(wall))
}

/** A row of windows on a wall: frames a shade of `frame`, glass inside, `n` of them across, a row a storey. */
export function windows(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, n: number, z: number, h: number, w: number, frame: number, glass = palette.glass, skip: (i: number) => boolean = () => false) {
  for (let i = 0; i < n; i++) {
    if (skip(i)) continue
    const t = n === 1 ? 0 : -0.8 + (1.6 * i) / (n - 1)
    panel(d, wall, u, v, a, b, t, w, z, z + h, mat.plain(frame), 0.004)
    panel(d, wall, u, v, a, b, t, w * 0.62, z + h * 0.12, z + h * 0.88, mat.plain(glass), 0.008)
    // The mullion and the sill.
    panel(d, wall, u, v, a, b, t, w * 0.09, z + h * 0.12, z + h * 0.88, mat.plain(frame), 0.012)
    panel(d, wall, u, v, a, b, t, w * 1.2, z - 0.7, z, mat.plain(palette.limeShade), 0.014)
  }
}

/** A door: leaf and frame, and a hood over it. */
export function door(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, w: number, h: number, leaf: number, hood: Mat | null = null) {
  panel(d, wall, u, v, a, b, t, w * 1.25, 0, h + 1, mat.plain(palette.limeShade), 0.004)
  panel(d, wall, u, v, a, b, t, w, 0, h, mat.plain(leaf), 0.008)
  panel(d, wall, u, v, a, b, t, w * 0.06, 0, h, mat.plain(lit(leaf, [0, -1, 0])), 0.012)
  if (hood) {
    const n = wallNormal(wall), half = (w * 1.6) / wallLength(wall, a, b)
    const p0 = onWall(wall, u, v, a, b, t - half, h + 2.2, 0.004), p1 = onWall(wall, u, v, a, b, t + half, h + 2.2, 0.004)
    const q0: Vertex = [p0[0] + n[0] * 0.07, p0[1] + n[1] * 0.07, h + 1], q1: Vertex = [p1[0] + n[0] * 0.07, p1[1] + n[1] * 0.07, h + 1]
    face(d, [p0, p1, q1, q0], hood, [n[0], n[1], 1])
  }
}

/** A round clock on a wall (civic fronts carry a clock, never an emblem), `r` its radius in z units. */
export function clock(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, z: number, r: number) {
  const c = onWall(wall, u, v, a, b, t, z, 0.014), n = wallNormal(wall)
  const g = heightScale / floorScale / Math.SQRT1_2
  const ring = (rad: number, out: number) => Array.from({ length: 12 }, (_, k): Vertex => {
    const ang = (k / 12) * Math.PI * 2, along = Math.cos(ang) * rad * g
    return [c[0] + (n[0] !== 0 ? 0 : along) + n[0] * out, c[1] + (n[0] !== 0 ? along : 0) + n[1] * out, c[2] + Math.sin(ang) * rad]
  })
  face(d, ring(r * 1.25, 0), mat.plain(palette.ink), n, true)
  face(d, ring(r, 0.004), mat.plain(palette.cream), n, true)
  // The hands, at ten past ten.
  const w = 0.004, at = (along: number, h: number, out: number): Vertex => [c[0] + (n[0] !== 0 ? 0 : along) + n[0] * out, c[1] + (n[0] !== 0 ? along : 0) + n[1] * out, c[2] + h]
  face(d, [at(-w, 0, 0.008), at(w, 0, 0.008), at(w * 0.5, r * 0.8, 0.008), at(-w * 0.5, r * 0.8, 0.008)], mat.plain(palette.ink), n, true)
  face(d, [at(0, -w * 20, 0.009), at(r * g * 0.6, w * 20, 0.009), at(r * g * 0.6, w * 40, 0.009)], mat.plain(palette.ink), n, true)
}

/** A cast shadow on the ground for a box u±a, v±b, h high: its footprint swept away from the sun. */
export function shadow(d: Drawing, u: number, v: number, a: number, b: number, h: number, strength = 1) {
  const len = (h * heightScale) / floorScale / (SUN[1] / Math.hypot(SUN[0], SUN[2]))
  const du = (-SUN[0] / Math.hypot(SUN[0], SUN[2])) * len, dv = (-SUN[2] / Math.hypot(SUN[0], SUN[2])) * len
  const pts: Array<[number, number]> = []
  for (const [x, y] of [[-a, -b], [a, -b], [a, b], [-a, b]] as const) pts.push([u + x, v + y], [u + x + du, v + y + dv])
  // Convex hull (monotone chain).
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const turn = (o: [number, number], p: [number, number], q: [number, number]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const lower: Array<[number, number]> = [], upper: Array<[number, number]> = []
  for (const p of pts) { while (lower.length >= 2 && turn(lower.at(-2)!, lower.at(-1)!, p) <= 0) lower.pop(); lower.push(p) }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && turn(upper.at(-2)!, upper.at(-1)!, p) <= 0) upper.pop(); upper.push(p) }
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)]
  d.asset.faces.push({ points: hull.map(([x, y]): Vertex => [x, y, 0.06]), color: 0x10141c, opacity: 0.2 * strength })
}

/** A courtyard wall around u±a, v±b, `h` high, with a gate gap on `gate` (or none). */
export function yardWall(d: Drawing, u: number, v: number, a: number, b: number, h: number, m: Mat, gate: Wall | null, gap = 0.09) {
  const t = 0.018
  const run = (w: Wall) => {
    const along = w === "+u" || w === "-u" ? b : a
    const fixed = w === "+u" ? [u + a, 0] : w === "-u" ? [u - a, 0] : w === "+v" ? [0, v + b] : [0, v - b]
    const piece = (from: number, to: number) => {
      const mid = (from + to) / 2, half = (to - from) / 2
      if (half <= 0) return
      if (w === "+u" || w === "-u") block(d, fixed[0]!, v + mid, t, half, 0, h, m, mat.plain(palette.limeShade))
      else block(d, u + mid, fixed[1]!, half, t, 0, h, m, mat.plain(palette.limeShade))
    }
    if (gate === w) { piece(-along, -gap); piece(gap, along) } else piece(-along, along)
  }
  for (const w of ["+u", "-u", "+v", "-v"] as const) run(w)
}
