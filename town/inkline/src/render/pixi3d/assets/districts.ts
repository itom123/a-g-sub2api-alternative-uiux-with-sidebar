/**
 * AG change (not upstream): a town's districts (片区) past its core, drawn as rings of quarters around the
 * island where the open sea was. 苏式 blocks and 筒子楼, towers, superblocks, megablocks and arcologies,
 * works with their stacks, civic halls and rail yards, placed from AG's district model (`town/src/metro.ts`):
 * each quarter's ring and slot, kind and storeys. Original AG artwork after the period's types up to the
 * towers; the megablocks and arcologies are imagined (no real building, no readable text, no flags).
 *
 * Units: cells across (about 9.8 m each), height units up (4 a metre, as `figures.ts`). A storey is 3 m.
 * Very tall buildings are drawn compressed above 40 storeys, so a 终极城景 rises over the island without
 * leaving the picture.
 */
import { Drawing, palette, type InkAsset } from "./primitives.ts"
import { block, drum, face, flatRoof, mat, mixTone, roof, type Mat } from "./commune-kit.ts"
import { PATTERN } from "../pixel-style.ts"
import { GRID } from "../../../game/world/iso.ts"

export interface DistrictPlace {
  readonly kind: string
  readonly households: number
  readonly storeys: number
  readonly ring: number
  readonly slot: number
}

/** Cells a ring is deep, and the water between rings (and between the island's grid and the first). */
export const BAND = 12
export const GAP = 3
const STOREY = 12

/** A storey count as drawn: true to 40, then compressed (a 300-storey arcology draws about 98 high). */
export const drawnStoreys = (s: number) => (s <= 40 ? s : 40 + 20 * Math.log2(s / 40))

/**
 * The rectangle a slot stands on. Each ring is four bands in a pinwheel (north, east, south, west), so the
 * corners are never shared; slot 0 is the north band's western end and slots run clockwise.
 */
export const slotRect = (ring: number, slot: number) => {
  const o = GAP + (ring - 1) * (BAND + GAP)
  const per = 2 * ring
  const side = Math.floor(slot / per) % 4, k = slot % per
  const L = GRID + 2 * o + BAND
  const a = (L * k) / per, b = (L * (k + 1)) / per
  switch (side) {
    case 0: return { x0: -o - BAND + a, x1: -o - BAND + b, y0: -o - BAND, y1: -o, side }
    case 1: return { x0: GRID + o, x1: GRID + o + BAND, y0: -o - BAND + a, y1: -o - BAND + b, side }
    case 2: return { x0: GRID + o + BAND - b, x1: GRID + o + BAND - a, y0: GRID + o, y1: GRID + o + BAND, side }
    default: return { x0: -o - BAND, x1: -o, y0: GRID + o + BAND - b, y1: GRID + o + BAND - a, side }
  }
}

const hash = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return x - Math.floor(x)
}
const W = (color: number): Mat => ({ color, pattern: PATTERN.windows })

/** A building of `n` storeys over u±a, v±b: walls with windows, a flat roof with a parapet. */
function tower(d: Drawing, u: number, v: number, a: number, b: number, storeys: number, wall: number, top = mat.cement()) {
  const h = drawnStoreys(storeys) * STOREY
  block(d, u, v, a, b, 0, h, W(wall), null)
  flatRoof(d, u, v, a, b, h, 1.2, mat.plain(mixTone(wall, 0.9)), top)
  return h
}

/** The quarter's ground: paving, with a darker edge where it meets the water. */
function plot(d: Drawing, x0: number, y0: number, x1: number, y1: number) {
  face(d, [[x0, y0, -0.25], [x1, y0, -0.25], [x1, y1, -0.25], [x0, y1, -0.25]], { color: palette.stone, pattern: PATTERN.paving }, [0, 0, 1])
  for (const [ax, ay, bx, by] of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]] as const)
    d.line([[ax, ay, -0.2], [bx, by, -0.2]], 1, palette.kerbLine)
}

/**
 * AG: how much of the quarter is built yet (its households against what it holds when full), and the point it
 * grows from (the town's side): a new quarter is a row or two along its approach, the rest still open ground.
 */
let growth = { fill: 1, toward: [0, 0] as readonly [number, number] }
/** The lots built so far, for the quarter's paving. */
let built: Array<{ u: number; v: number; w: number; h: number }> = []

/** Lots across a rectangle: `w` × `h` cells each, `gap` cells between, inset by `edge`; only as many as are built yet, nearest the town first. */
function lots(x0: number, y0: number, x1: number, y1: number, w: number, h: number, gap: number, edge = 0.8) {
  const out: Array<{ u: number; v: number }> = []
  const across = Math.max(1, Math.floor((x1 - x0 - 2 * edge + gap) / (w + gap)))
  const down = Math.max(1, Math.floor((y1 - y0 - 2 * edge + gap) / (h + gap)))
  const sx = (x1 - x0 - across * w - (across - 1) * gap) / 2, sy = (y1 - y0 - down * h - (down - 1) * gap) / 2
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) out.push({ u: x0 + sx + i * (w + gap) + w / 2, v: y0 + sy + j * (h + gap) + h / 2 })
  const [tx, ty] = growth.toward
  const keep = Math.max(1, Math.ceil(out.length * growth.fill - 1e-9))
  const kept = [...out].sort((a, b) => Math.hypot(a.u - tx, a.v - ty) - Math.hypot(b.u - tx, b.v - ty) || a.v - b.v || a.u - b.u).slice(0, keep)
  for (const l of kept) built.push({ u: l.u, v: l.v, w, h })
  return kept
}

/** What a quarter of a kind holds when full (`town/src/metro.ts`): a quarter fills its lots as its households come. */
const fullOf = (kind: string, storeys: number) =>
  kind === "blocks" ? 60 : kind === "dormitory" ? 100 : kind === "towers" ? (storeys > 25 ? 400 : 160) : kind === "superblock" ? 260
    : kind === "megablock" ? 650 : kind === "arcology" ? (storeys > 250 ? 1600 : 1000) : 0

/** 苏式 blocks (level 4): four- and five-storey slabs in rows, cream and grey brick under tiled roofs. */
function sovietBlocks(d: Drawing, r: Rect, storeys: number, seed: number) {
  const long = r.x1 - r.x0 >= r.y1 - r.y0
  const [w, h] = long ? [5.2, 1.3] : [1.3, 5.2]
  for (const [i, { u, v }] of lots(r.x0, r.y0, r.x1, r.y1, w, h, long ? 1.6 : 2.4).entries()) {
    const n = Math.max(3, storeys - (hash(seed, i) > 0.6 ? 1 : 0))
    const wall = hash(i, seed) > 0.45 ? palette.cream : palette.brick
    const z = drawnStoreys(n) * STOREY
    block(d, u, v, w / 2, h / 2, 0, z, W(wall), null)
    roof(d, u, v, w / 2, h / 2, z, 6, long ? "u" : "v", mat.tile(), 0.03, mat.plain(mixTone(wall, 0.92)))
  }
}

/** 筒子楼 (level 5): long corridor dormitories of grey brick, flat-roofed, five to seven storeys. */
function dormitories(d: Drawing, r: Rect, storeys: number, seed: number) {
  const long = r.x1 - r.x0 >= r.y1 - r.y0
  const [w, h] = long ? [7.5, 1.1] : [1.1, 7.5]
  for (const [i, { u, v }] of lots(r.x0, r.y0, r.x1, r.y1, w, h, long ? 1.4 : 2.0).entries())
    tower(d, u, v, w / 2, h / 2, storeys - (hash(seed, i) > 0.7 ? 1 : 0), hash(i, seed) > 0.5 ? palette.brick : palette.redBrick)
}

/** Towers (levels 6 and 8): point blocks on podiums, concrete and cream, heights varying. */
function towers(d: Drawing, r: Rect, storeys: number, seed: number) {
  for (const [i, { u, v }] of lots(r.x0, r.y0, r.x1, r.y1, 1.9, 1.9, 1.5).entries()) {
    const n = Math.max(6, Math.round(storeys * (0.65 + 0.7 * hash(seed + 3, i))))
    block(d, u, v, 1.1, 1.1, 0, 2 * STOREY, mat.concrete(), mat.cement())
    tower(d, u, v, 0.8, 0.8, n, hash(i, seed + 1) > 0.4 ? palette.concrete : palette.cream)
  }
}

/** Superblocks (level 7): a perimeter of tall slabs round a courtyard, one or two to a quarter. */
function superblocks(d: Drawing, r: Rect, storeys: number, seed: number) {
  for (const [i, { u, v }] of lots(r.x0, r.y0, r.x1, r.y1, 6, 6, 2.5).entries()) {
    const n = Math.max(12, Math.round(storeys * (0.8 + 0.4 * hash(seed, i))))
    const wall = hash(seed, i + 9) > 0.5 ? palette.concrete : palette.brickTop
    for (const [du, dv, a, b] of [[0, -2.6, 3, 0.4], [0, 2.6, 3, 0.4], [-2.6, 0, 0.4, 2.2], [2.6, 0, 0.4, 2.2]] as const)
      tower(d, u + du, v + dv, a, b, n, wall)
  }
}

/** The period's accents, cycled: red, orange and plum bands on dark concrete. */
const ACCENTS = [palette.lacquer, palette.orange, palette.plum]
/** A lit band around a box's top edge, thick enough to read from afar, and a bright rim along it. */
function band(d: Drawing, u: number, v: number, a: number, b: number, z: number, color: number) {
  block(d, u, v, a + 0.03, b + 0.03, z - 8, 8, mat.plain(color), null)
  d.line([[u - a - 0.03, v - b - 0.03, z], [u + a + 0.03, v - b - 0.03, z], [u + a + 0.03, v + b + 0.03, z], [u - a - 0.03, v + b + 0.03, z], [u - a - 0.03, v - b - 0.03, z]], 1, color)
}

/** Megablocks (level 9): stepped slabs a hundred storeys high, dark concrete with red piers and bands. */
function megablocks(d: Drawing, r: Rect, storeys: number, seed: number) {
  for (const [i, { u, v }] of lots(r.x0, r.y0, r.x1, r.y1, 7, 3.5, 3).entries()) {
    let z = 0, a = 3.5, b = 1.75
    const steps = 4, dark = mixTone(palette.concreteShade, 0.8)
    for (let k = 0; k < steps; k++) {
      const h = (drawnStoreys(storeys * (0.7 + 0.3 * hash(seed, i))) * STOREY) / steps
      block(d, u, v, a, b, z, h, W(dark), mat.cement())
      // Red piers up the long faces.
      for (const t of [-0.66, 0, 0.66]) block(d, u + t * a, v + b + 0.02, 0.08, 0.02, z, h, mat.plain(palette.lacquer), null)
      band(d, u, v, a, b, z + h, ACCENTS[(k + i) % 3]!)
      z += h
      a *= 0.82
      b *= 0.82
    }
    drum(d, u, v, 0.12, z, 40, mat.plain(palette.ink), mat.plain(palette.lacquer), 6)
  }
}

/**
 * Arcologies (levels 10 and 11): a building to a quarter, in one of three forms the seed picks: a stepped
 * mountain, twin slabs joined by sky bridges, or a cluster of drums on a podium; banded in the period's
 * accents, crowned with masts.
 */
function arcology(d: Drawing, r: Rect, storeys: number, seed: number) {
  const u = (r.x0 + r.x1) / 2, v = (r.y0 + r.y1) / 2
  const A = (r.x1 - r.x0) / 2 - 1, B = (r.y1 - r.y0) / 2 - 1
  const total = drawnStoreys(storeys) * STOREY
  const dark = mixTone(palette.concreteShade, 0.78), light = palette.concrete
  const form = Math.floor(hash(seed, 7) * 3)
  if (form === 0) {
    let a = A, b = B, z = 0
    const steps = 7
    for (let k = 0; k < steps; k++) {
      const h = total / steps
      block(d, u, v, a, b, z, h, W(k % 2 ? light : dark), mat.cement())
      band(d, u, v, a, b, z + h, ACCENTS[k % 3]!)
      z += h
      a *= 0.8
      b *= 0.8
    }
    const spires = 1 + Math.floor(hash(seed, 1) * 3)
    for (let s = 0; s < spires; s++) drum(d, u + (s - (spires - 1) / 2) * a * 0.6, v, 0.15, z, 80 + 40 * s, mat.plain(palette.ink), mat.plain(palette.orange), 6)
  } else if (form === 1) {
    const long = A >= B
    const [a, b] = long ? [A * 0.9, Math.min(1.6, B * 0.35)] : [Math.min(1.6, A * 0.35), B * 0.9]
    const off = long ? [0, B * 0.55] : [A * 0.55, 0]
    for (const s of [-1, 1]) {
      const cu = u + s * off[0]!, cv = v + s * off[1]!, h = total * (s > 0 ? 1 : 0.82)
      block(d, cu, cv, a, b, 0, h, W(s > 0 ? dark : light), mat.cement())
      for (let k = 1; k <= 4; k++) band(d, cu, cv, a, b, (h * k) / 4, ACCENTS[k % 3]!)
      drum(d, cu, cv, 0.12, h, 60, mat.plain(palette.ink), mat.plain(palette.lacquer), 6)
    }
    // Sky bridges between the slabs.
    for (const k of [0.35, 0.6, 0.8]) {
      const z = total * 0.82 * k
      if (long) block(d, u, v, 0.5, off[1]! - b, z, 14, mat.plain(palette.lacquer), mat.cement())
      else block(d, u, v, off[0]! - a, 0.5, z, 14, mat.plain(palette.lacquer), mat.cement())
    }
  } else {
    block(d, u, v, A, B, 0, 4 * STOREY, mat.concrete(), mat.cement())
    const n = 3 + Math.floor(hash(seed, 3) * 3)
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 0 : -1 + (2 * k) / (n - 1)
      const cu = A >= B ? u + t * (A - 1.4) : u + (k % 2 ? 0.8 : -0.8), cv = A >= B ? v + (k % 2 ? 0.8 : -0.8) : v + t * (B - 1.4)
      const h = total * (0.55 + 0.45 * hash(seed, k + 11))
      drum(d, cu, cv, 1.1, 4 * STOREY, h, W(k % 2 ? light : dark), mat.cement(), 12)
      for (let j = 1; j <= 3; j++) drum(d, cu, cv, 1.13, 4 * STOREY + (h * j) / 3 - 8, 8, mat.plain(ACCENTS[(j + k) % 3]!), null, 12)
      drum(d, cu, cv, 0.1, 4 * STOREY + h, 50, mat.plain(palette.ink), mat.plain(palette.orange), 6)
    }
  }
}

/** Works: saw-tooth sheds and banded chimneys. */
function works(d: Drawing, r: Rect, storeys: number, seed: number) {
  for (const [i, { u, v }] of lots(r.x0, r.y0, r.x1, r.y1, 4.5, 3, 2).entries()) {
    const h = Math.max(2, Math.min(6, storeys)) * 3 * 4
    block(d, u, v, 2.25, 1.5, 0, h, mat.greyBrick(), null)
    for (let k = 0; k < 4; k++) roof(d, u - 1.7 + k * 1.13, v, 0.56, 1.5, h, 10, "v", mat.plain(palette.concreteShade), 0.02)
    if (hash(seed, i) > 0.35) {
      const ch = h + 160
      drum(d, u + 1.6, v + 1.0, 0.22, 0, ch, mat.concrete(), mat.plain(palette.ink), 10)
      for (let k = 0; k < 3; k++) drum(d, u + 1.6, v + 1.0, 0.225, ch - 24 + k * 8, 4, mat.plain(k % 2 ? palette.cream : palette.lacquer), null, 10)
    }
  }
}

/** A civic quarter: a colonnaded hall on a paved square (after the period's halls; no words, no flags). */
function civic(d: Drawing, r: Rect, storeys: number) {
  const u = (r.x0 + r.x1) / 2, v = (r.y0 + r.y1) / 2
  const a = Math.min(6, (r.x1 - r.x0) / 2 - 1.5), b = Math.min(3, (r.y1 - r.y0) / 2 - 1.5)
  face(d, [[u - a - 1.2, v - b - 1.2, -0.2], [u + a + 1.2, v - b - 1.2, -0.2], [u + a + 1.2, v + b + 1.2, -0.2], [u - a - 1.2, v + b + 1.2, -0.2]], mat.paving(), [0, 0, 1])
  const h = Math.max(4, Math.min(8, storeys)) * STOREY
  block(d, u, v, a, b, 0, h, mat.cream(), null)
  flatRoof(d, u, v, a, b, h, 3, mat.plain(palette.creamShade))
  const n = Math.max(6, Math.round(a * 2.2))
  for (let k = 0; k < n; k++) block(d, u - a + 0.3 + (k * (2 * a - 0.6)) / (n - 1), v + b + 0.35, 0.09, 0.09, 0, h * 0.8, mat.plain(palette.lime), null)
  block(d, u, v + b + 0.35, a, 0.32, h * 0.8, h * 0.2, mat.cream(), mat.cement())
}

/** A rail yard: tracks along the quarter and a long train shed. */
function railYard(d: Drawing, r: Rect) {
  const long = r.x1 - r.x0 >= r.y1 - r.y0
  const n = 5
  for (let k = 0; k < n; k++) {
    const t = (k + 1) / (n + 1)
    if (long) {
      const y = r.y0 + (r.y1 - r.y0) * t
      d.line([[r.x0 + 0.5, y - 0.05, -0.15], [r.x1 - 0.5, y - 0.05, -0.15]], 1, palette.ink)
      d.line([[r.x0 + 0.5, y + 0.05, -0.15], [r.x1 - 0.5, y + 0.05, -0.15]], 1, palette.ink)
    } else {
      const x = r.x0 + (r.x1 - r.x0) * t
      d.line([[x - 0.05, r.y0 + 0.5, -0.15], [x - 0.05, r.y1 - 0.5, -0.15]], 1, palette.ink)
      d.line([[x + 0.05, r.y0 + 0.5, -0.15], [x + 0.05, r.y1 - 0.5, -0.15]], 1, palette.ink)
    }
  }
  const u = (r.x0 + r.x1) / 2, v = (r.y0 + r.y1) / 2
  const [a, b] = long ? [Math.min(8, (r.x1 - r.x0) / 2 - 1), 1.4] : [1.4, Math.min(8, (r.y1 - r.y0) / 2 - 1)]
  block(d, u, v, a, b, 0, 40, mat.greyBrick(), null)
  roof(d, u, v, a, b, 40, 16, long ? "u" : "v", mat.plain(palette.tileShade), 0.04)
}

export type Rect = { x0: number; y0: number; x1: number; y1: number }

/** Short bridges from the island to the first ring, and between rings, at the middle of each side. */
function bridges(d: Drawing, rings: number) {
  for (let ring = 1; ring <= rings; ring++) {
    // The water this bridge crosses lies `far` to `far + GAP` cells off the island's grid.
    const far = (ring - 1) * (BAND + GAP)
    const mid = GRID / 2
    const deck = mat.plain(palette.concrete)
    // North, east, south, west: a deck across the water from the island (or the ring inside) to this ring.
    for (const [u, v, a, b] of [[mid, -far - GAP / 2, 0.45, GAP / 2], [GRID + far + GAP / 2, mid, GAP / 2, 0.45], [mid, GRID + far + GAP / 2, 0.45, GAP / 2], [-far - GAP / 2, mid, GAP / 2, 0.45]] as const) {
      block(d, u, v, a, b, 6, 3, deck, mat.paving())
      for (const s of [-1, 1]) block(d, a > b ? u + s * a * 0.6 : u, a > b ? v : v + s * b * 0.6, 0.12, 0.12, -8, 14, mat.plain(palette.concreteShade), null)
    }
  }
}

/** Every district of a town, with the bridges between its rings: one model. */
export function districtsAsset(list: ReadonlyArray<DistrictPlace>, seed: number, rects?: ReadonlyArray<Rect | null>, toward?: readonly [number, number]): InkAsset {
  const d = new Drawing("districts", "Districts", "")
  let rings = 0
  for (const [i, q] of list.entries()) {
    // AG: on land, a quarter stands where the land plan has room for it (`viewer.ts`); the streets and bridges
    // between quarters are the land layer's.
    const r = rects ? rects[i] : slotRect(q.ring, q.slot)
    if (!r) continue
    rings = Math.max(rings, q.ring)
    // As many of its lots as its households fill, along the side nearest the town; works, halls and yards whole.
    const full = fullOf(q.kind, q.storeys)
    growth = { fill: full > 0 ? Math.max(0.05, Math.min(1, q.households / full)) : 1, toward: toward ?? [GRID / 2, GRID / 2] }
    built = []
    const at = d.asset.faces.length
    const inner = { x0: r.x0 + 0.6, y0: r.y0 + 0.6, x1: r.x1 - 0.6, y1: r.y1 - 0.6 }
    const s = (seed >>> 0) + i * 7919
    switch (q.kind) {
      case "blocks": sovietBlocks(d, inner, q.storeys, s); break
      case "dormitory": dormitories(d, inner, q.storeys, s); break
      case "towers": towers(d, inner, q.storeys, s); break
      case "superblock": superblocks(d, inner, q.storeys, s); break
      case "megablock": megablocks(d, inner, q.storeys, s); break
      case "arcology": arcology(d, inner, q.storeys, s); break
      case "works": works(d, inner, q.storeys, s); break
      case "civic": civic(d, inner, q.storeys); break
      case "rail": railYard(d, inner); break
      default: towers(d, inner, q.storeys, s)
    }
    // The ground: paved where it is built (the whole plot for works, halls and yards), lawn and courtyards on the rest.
    const faces = d.asset.faces.splice(at)
    if (full > 0 && growth.fill < 1 && built.length) {
      const bx0 = Math.max(r.x0, Math.min(...built.map((b) => b.u - b.w / 2)) - 0.8), bx1 = Math.min(r.x1, Math.max(...built.map((b) => b.u + b.w / 2)) + 0.8)
      const by0 = Math.max(r.y0, Math.min(...built.map((b) => b.v - b.h / 2)) - 0.8), by1 = Math.min(r.y1, Math.max(...built.map((b) => b.v + b.h / 2)) + 0.8)
      plot(d, bx0, by0, bx1, by1)
      const lawn = { color: mixTone(palette.land, 1.04), pattern: PATTERN.grass }
      for (const [x0, y0, x1, y1] of [[r.x0, r.y0, r.x1, by0], [r.x0, by1, r.x1, r.y1], [r.x0, by0, bx0, by1], [bx1, by0, r.x1, by1]] as const)
        if (x1 - x0 > 0.05 && y1 - y0 > 0.05) face(d, [[x0, y0, -0.25], [x1, y0, -0.25], [x1, y1, -0.25], [x0, y1, -0.25]], lawn, [0, 0, 1])
    } else plot(d, r.x0, r.y0, r.x1, r.y1)
    d.asset.faces.push(...faces)
  }
  if (rings > 0 && !rects) bridges(d, rings)
  return d.asset
}
