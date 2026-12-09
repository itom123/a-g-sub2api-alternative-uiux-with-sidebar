/**
 * AG change (not upstream): the craft of the town's 水陆空 (owner, 9 December 2026: "the water and sea requires
 * 水路运输 and 空运 designs too, which includes modelling, 3d, and more detailed design of those transportations").
 * Original AG models after the period's working craft, at the land plan's scale (`town/src/landplan.ts`): a
 * river barge (37 × 8 m), a sampan ferry (16 × 6 m), a small coaster (51 × 10 m) and a coastal freighter
 * (69 × 12 m), a light biplane (16 m span), a twin-engined freighter (32 m span), and a lorry (7 m) for the hand
 * to and from the quay or apron. No real vessel or aircraft, no markings, flags, stars or readable text.
 *
 * Each model stands at its own origin, bow (or nose) towards +u, its waterline (or wheels) at z = 0. Units:
 * cells along the ground (about 9.8 m), height units up (4 a metre).
 */
import { Drawing, mix, palette, type InkAsset } from "./primitives.ts"
import { block, drum, face, mat, mixTone, roof, type Mat } from "./commune-kit.ts"
import { PATTERN } from "../pixel-style.ts"

type P3 = [number, number, number]

/** A hull: a square stern, sides running forward, a bow that narrows to `bow` cells from its tip; deck at `z1`. */
function hull(d: Drawing, L: number, B: number, z0: number, z1: number, bow: number, side: Mat, deck: Mat) {
  const top: Array<[number, number]> = [[-L / 2, -B / 2], [L / 2 - bow, -B / 2], [L / 2, 0], [L / 2 - bow, B / 2], [-L / 2, B / 2]]
  const k = 0.86
  const bottom = top.map(([u, v]) => [u * (u > 0 ? 0.97 : k), v * k] as [number, number])
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length
    const a = top[i]!, b = top[j]!, c = bottom[j]!, e = bottom[i]!
    face(d, [[a[0], a[1], z1], [b[0], b[1], z1], [c[0], c[1], z0], [e[0], e[1], z0]], side, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -0.2])
  }
  face(d, top.map(([u, v]): P3 => [u, v, z1]), deck, [0, 0, 1])
}

/** A boot-top: a thin band of colour along the hull at the waterline. */
function bootTop(d: Drawing, L: number, B: number, bow: number, color: number) {
  const k = 0.94, z0 = 0, z1 = 1.6
  const ring: Array<[number, number]> = [[-L / 2 * k, -B / 2 * k], [(L / 2 - bow) * k, -B / 2 * k], [L / 2 * 0.985, 0], [(L / 2 - bow) * k, B / 2 * k], [-L / 2 * k, B / 2 * k]]
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!
    face(d, [[a[0] * 1.012, a[1] * 1.012, z1], [b[0] * 1.012, b[1] * 1.012, z1], [b[0] * 1.012, b[1] * 1.012, z0], [a[0] * 1.012, a[1] * 1.012, z0]], mat.plain(color), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0])
  }
}

/** A deckhouse: a block of windows under a flat roof with a little overhang. */
function house(d: Drawing, u: number, v: number, a: number, b: number, z: number, h: number, wall: number) {
  block(d, u, v, a, b, z, h, { color: wall, pattern: PATTERN.windows }, null)
  block(d, u, v, a + 0.02, b + 0.02, z + h, 0.8, mat.plain(mixTone(wall, 0.85)), mat.plain(mixTone(wall, 1.04)))
}

/** 驳船: a river barge, 3.8 × 0.8 cells: an open hold of coal or sand (or a covered load), a wheelhouse aft. */
export function bargeAsset(loaded = true): InkAsset {
  const d = new Drawing("craft-barge", "River barge", "")
  const L = 3.8, B = 0.8
  hull(d, L, B, -1.6, 4, 0.45, mat.plain(mixTone(palette.workBlue, 0.75)), { color: palette.timber, pattern: PATTERN.timber })
  bootTop(d, L, B, 0.45, palette.lacquer)
  // The hold: coamings round it, and the load heaped inside.
  block(d, 0.1, 0, 1.2, B / 2 - 0.08, 4, 2.2, mat.plain(mixTone(palette.workBlue, 0.65)), mat.plain(mixTone(palette.ink, 1.6)))
  if (loaded) for (const u of [-0.7, 0.1, 0.9]) {
    drum(d, u, 0, 0.3, 5.6, 0.1, mat.plain(mix(palette.ink, palette.stone, 0.35)), null, 8)
    face(d, Array.from({ length: 8 }, (_, i): P3 => [u + Math.cos((i / 8) * Math.PI * 2) * 0.3, Math.sin((i / 8) * Math.PI * 2) * 0.3, 5.7]), mat.plain(mix(palette.ink, palette.stone, 0.4)), [0, 0, 1])
    block(d, u, 0, 0.18, 0.18, 5.7, 1.6, mat.plain(mix(palette.ink, palette.stone, 0.45)))
  }
  // The wheelhouse aft, its exhaust and a mast with a light.
  house(d, -L / 2 + 0.38, 0, 0.22, 0.26, 4, 9, palette.cream)
  drum(d, -L / 2 + 0.12, 0.15, 0.05, 4, 13, mat.plain(palette.ink), mat.plain(palette.ink), 6)
  block(d, -L / 2 + 0.38, 0, 0.02, 0.02, 13.8, 8, mat.plain(palette.ink), null)
  drum(d, -L / 2 + 0.38, 0, 0.05, 21.8, 1, mat.plain(palette.glass), null, 6)
  return d.asset
}

/** 渡船: a sampan ferry, 1.6 × 0.6 cells, its hooped awning amidships. */
export function sampanAsset(): InkAsset {
  const d = new Drawing("craft-sampan", "Ferry sampan", "")
  const L = 1.6, B = 0.6
  hull(d, L, B, -0.8, 2.4, 0.35, { color: palette.timberShade, pattern: PATTERN.timber }, { color: palette.timber, pattern: PATTERN.timber })
  block(d, -0.05, 0, 0.36, 0.26, 2.4, 4.2, mat.plain(palette.timberShade), null)
  roof(d, -0.05, 0, 0.38, 0.28, 6.6, 3, "u", mat.thatch(), 0.05, mat.plain(palette.thatchShade))
  // The sculling oar over the stern.
  d.line([[-L / 2 + 0.05, 0, 3], [-L / 2 - 0.35, 0.12, -0.5]], 1.5, palette.timberShade)
  return d.asset
}

/**
 * 沿海货轮: a coastal freighter. `L` 7 (a port's, 69 m) or 5.2 (a wharf's, 51 m): a raised forecastle, hatches
 * with derricks between kingposts, and the house, funnel and boats aft.
 */
export function freighterAsset(L = 7, B = 1.2): InkAsset {
  const d = new Drawing("craft-freighter", "Coastal freighter", "")
  const free = 12
  hull(d, L, B, -5, free, L * 0.09, mat.plain(mix(palette.ink, palette.workBlue, 0.55)), mat.plain(mixTone(palette.redBrickShade, 0.9)))
  bootTop(d, L, B, L * 0.09, palette.lacquer)
  // A white rail along the sheer.
  d.line([[-L / 2, -B / 2, free + 0.4], [L / 2 - L * 0.09, -B / 2, free + 0.4], [L / 2, 0, free + 0.4], [L / 2 - L * 0.09, B / 2, free + 0.4], [-L / 2, B / 2, free + 0.4], [-L / 2, -B / 2, free + 0.4]], 1, palette.cream)
  // The forecastle, raised at the bow.
  block(d, L / 2 - L * 0.14, 0, L * 0.07, B / 2 - 0.08, free, 4, mat.plain(mix(palette.ink, palette.workBlue, 0.55)), mat.plain(mixTone(palette.redBrickShade, 0.9)))
  // Hatches, and derricks: a kingpost between each pair, a boom laid over the hatch.
  const hatches = L >= 6 ? 3 : 2
  const span = L * 0.5, from = -L * 0.12
  for (let h = 0; h < hatches; h++) {
    const u = from + (h - (hatches - 1) / 2) * (span / hatches)
    block(d, u, 0, span / hatches / 2 - 0.12, B / 2 - 0.2, free, 2.5, mat.plain(mixTone(palette.doorGreen, 0.7)), mat.plain(mixTone(palette.doorGreen, 0.62)))
  }
  for (let h = 0; h < hatches - 1 || h === 0; h++) {
    const u = from + (h + 0.5 - (hatches - 1) / 2) * (span / hatches)
    for (const v of [-0.18, 0.18]) block(d, u, v, 0.05, 0.05, free, 34, mat.plain(palette.cream), null)
    block(d, u, 0, 0.04, 0.22, free + 33, 1.2, mat.plain(palette.cream), null)
    d.line([[u, 0.18, free + 30], [u - span / hatches * 0.7, 0.1, free + 5]], 1.5, palette.cream)
    d.line([[u, -0.18, free + 30], [u + span / hatches * 0.7, -0.1, free + 5]], 1.5, palette.cream)
    if (hatches === 2) break
  }
  // The house aft: three tiers, the bridge on top, wings either side.
  const hu = -L / 2 + L * 0.13
  house(d, hu, 0, L * 0.09, B / 2 - 0.06, free, 10, palette.cream)
  house(d, hu + 0.04, 0, L * 0.075, B / 2 - 0.12, free + 10.8, 9, palette.cream)
  house(d, hu + 0.08, 0, L * 0.06, B / 2 + 0.02, free + 20.6, 7, palette.cream)
  // The funnel: black top over a plain coloured band.
  const fu = hu - L * 0.05
  drum(d, fu, 0, 0.16, free + 10.8, 18, mat.plain(palette.cream), null, 10)
  drum(d, fu, 0, 0.165, free + 22, 3.5, mat.plain(palette.orange), null, 10)
  drum(d, fu, 0, 0.17, free + 25.5, 4, mat.plain(palette.ink), mat.plain(mixTone(palette.ink, 1.3)), 10)
  // Lifeboats in their davits, and a mast forward.
  for (const v of [-1, 1]) block(d, hu + 0.05, v * (B / 2 - 0.02), 0.22, 0.07, free + 12, 2.2, mat.plain(palette.orange), mat.plain(palette.cream))
  block(d, L / 2 - L * 0.14, 0, 0.04, 0.04, free + 4, 30, mat.plain(palette.cream), null)
  return d.asset
}

/** A propeller turning: a pale disc, `r` cells across, square to `axis` ("u" for a nose, along the flight). */
function disc(d: Drawing, u: number, v: number, z: number, r: number) {
  const pts = Array.from({ length: 12 }, (_, i): P3 => [u, v + Math.cos((i / 12) * Math.PI * 2) * r, z + Math.sin((i / 12) * Math.PI * 2) * r * 4.4])
  face(d, pts, mat.plain(mix(palette.cream, palette.stone, 0.4)), [1, 0, 0], true, 0.45)
}

/** A wing: a thin slab `span` across and `chord` deep, at height `z`, its tips a little raked. */
function wing(d: Drawing, u: number, z: number, span: number, chord: number, m: Mat, dihedral = 0) {
  const s = span / 2
  const pts: Array<P3> = [[u + chord / 2, -s * 0.97, z + dihedral], [u + chord / 2, s * 0.97, z + dihedral], [u - chord / 2, s, z + dihedral], [u - chord / 2, -s, z + dihedral]]
  // Upper and lower surfaces, as two halves meeting at the root so the dihedral shows.
  const root: Array<P3> = [[u + chord / 2, 0, z], [u - chord / 2, 0, z]]
  face(d, [root[0]!, pts[1]!, pts[2]!, root[1]!], m, [0, 0, 1])
  face(d, [root[0]!, root[1]!, pts[3]!, pts[0]!], m, [0, 0, 1])
  face(d, [pts[0]!, pts[1]!, [pts[1]![0], pts[1]![1], pts[1]![2] - 0.7], [pts[0]![0], pts[0]![1], pts[0]![2] - 0.7]], mat.plain(mixTone(m.color, 0.85)), [1, 0, 0])
}

/** A light biplane for an airstrip (16 m span, 11 m long): two wings braced by struts, a radial nose, fixed wheels. */
export function biplaneAsset(): InkAsset {
  const d = new Drawing("craft-biplane", "Light aircraft", "")
  const body = mat.plain(mix(palette.cream, palette.stone, 0.3)), trim = mat.plain(palette.workBlue)
  // Fuselage, tapering to the tail.
  face(d, [[0.5, -0.08, 3], [0.5, 0.08, 3], [-0.55, 0.03, 5], [-0.55, -0.03, 5]], body, [0, 0, -1])
  for (const s of [-1, 1]) face(d, [[0.5, s * 0.08, 3], [0.5, s * 0.08, 9], [-0.55, s * 0.03, 7.5], [-0.55, s * 0.03, 5]], body, [0, s, 0])
  face(d, [[0.5, -0.08, 9], [0.5, 0.08, 9], [-0.55, 0.03, 7.5], [-0.55, -0.03, 7.5]], body, [0, 0, 1])
  drum(d, 0.52, 0, 0.09, 4, 4, trim, trim, 10)
  disc(d, 0.6, 0, 6, 0.15)
  wing(d, 0.18, 11.5, 1.6, 0.22, body)
  wing(d, 0.22, 4.2, 1.3, 0.2, body)
  for (const s of [-0.55, 0.55]) d.line([[0.18, s, 4.4], [0.18, s, 11.4]], 1, palette.ink)
  // Tail: a fin and a tailplane.
  face(d, [[-0.42, 0, 7.5], [-0.55, 0, 7.5], [-0.58, 0, 12.5], [-0.5, 0, 12.5]], trim, [0, 1, 0])
  wing(d, -0.5, 7.6, 0.5, 0.12, body)
  // Fixed wheels.
  for (const s of [-0.16, 0.16]) { d.line([[0.32, 0, 3.2], [0.32, s, 0.8]], 1, palette.ink); drum(d, 0.32, s, 0.05, 0, 1.2, mat.plain(palette.ink), null, 8) }
  return d.asset
}

/** A twin-engined freighter for an airfield (32 m span, 24 m long): a high wing, two nacelles, a raised tail over a cargo door. */
export function twinAsset(): InkAsset {
  const d = new Drawing("craft-twin", "Twin-engined freighter", "")
  const body = mat.plain(mix(palette.cream, palette.concrete, 0.35)), belly = mat.plain(mixTone(palette.concrete, 0.92)), stripe = palette.workBlue
  const W = 0.16, zt = 15, zb = 2.5
  // The fuselage: a box with a rounded nose and an upswept tail.
  face(d, [[1.1, -W, zb + 2], [1.1, W, zb + 2], [-1.1, W * 0.5, zb + 8], [-1.1, -W * 0.5, zb + 8]], belly, [0, 0, -1])
  for (const s of [-1, 1]) face(d, [[1.1, s * W, zb + 2], [1.1, s * W, zt], [-1.2, s * W * 0.5, zt + 1], [-1.1, s * W * 0.5, zb + 8]], body, [0, s, 0])
  face(d, [[1.1, -W, zt], [1.1, W, zt], [-1.2, W * 0.5, zt + 1], [-1.2, -W * 0.5, zt + 1]], body, [0, 0, 1])
  // The nose, glazed, and a cheatline along the windows.
  face(d, [[1.1, -W, zb + 2], [1.2, -W * 0.6, zb + 6], [1.2, W * 0.6, zb + 6], [1.1, W, zb + 2]], belly, [1, 0, -0.3])
  face(d, [[1.1, -W, zt], [1.2, -W * 0.6, zb + 6], [1.2, W * 0.6, zb + 6], [1.1, W, zt]], mat.plain(palette.glass), [1, 0, 0.4])
  for (const s of [-1, 1]) d.line([[1.08, s * (W + 0.005), zb + 9], [-0.9, s * (W * 0.6 + 0.005), zb + 11]], 2, stripe)
  // The wing on top, the nacelles under it, their propellers turning.
  wing(d, 0.2, zt + 1, 3.3, 0.42, body, 1.2)
  for (const s of [-0.8, 0.8]) {
    block(d, 0.42, s, 0.32, 0.09, zt - 5, 5.5, body, belly)
    drum(d, 0.74, s, 0.09, zt - 4.6, 4.6, mat.plain(mixTone(palette.concreteShade, 0.9)), null, 8)
    disc(d, 0.8, s, zt - 2.4, 0.38)
  }
  // The tail: a tall fin and a tailplane set on it.
  face(d, [[-0.85, 0, zt + 1], [-1.2, 0, zt + 1], [-1.3, 0, zt + 19], [-1.08, 0, zt + 19]], body, [0, 1, 0])
  wing(d, -1.12, zt + 3, 1.1, 0.26, body)
  // Main wheels in their fairings, and the nose wheel.
  for (const s of [-1, 1]) { block(d, 0.05, s * (W + 0.05), 0.22, 0.05, zb, 4, belly, null); drum(d, 0.05, s * (W + 0.05), 0.06, 0, 2.5, mat.plain(palette.ink), null, 8) }
  drum(d, 0.95, 0, 0.05, 0, 2.5, mat.plain(palette.ink), null, 8)
  return d.asset
}

/** A lorry (7 m): a cab and a bed under a tarpaulin, for the hand from the quay or apron to the town. */
export function lorryAsset(): InkAsset {
  const d = new Drawing("craft-lorry", "Lorry", "")
  const cab = { color: mixTone(palette.doorGreen, 0.8), pattern: PATTERN.none }
  block(d, 0.26, 0, 0.1, 0.12, 1.2, 6.5, cab, mat.plain(mixTone(palette.doorGreen, 0.9)))
  block(d, 0.33, 0, 0.04, 0.11, 5, 2, mat.plain(palette.glass), null)
  block(d, 0.33, 0, 0.06, 0.12, 1.2, 3, cab, null)
  block(d, -0.12, 0, 0.26, 0.12, 1.2, 1.6, mat.plain(palette.timber), null)
  block(d, -0.12, 0, 0.25, 0.11, 2.8, 3.4, { color: mixTone(palette.paddy, 0.6), pattern: PATTERN.none }, mat.plain(mixTone(palette.paddy, 0.66)))
  for (const [u, v] of [[0.28, -0.12], [0.28, 0.12], [-0.2, -0.12], [-0.2, 0.12]] as const) drum(d, u, v, 0.05, 0, 1.4, mat.plain(palette.ink), null, 8)
  return d.asset
}
