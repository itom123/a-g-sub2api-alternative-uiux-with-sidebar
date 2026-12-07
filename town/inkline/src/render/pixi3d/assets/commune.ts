/**
 * AG change (not upstream): the town's architecture, in pixel art, after the period's real buildings
 * (docs/fork/HAMLET-TOWN-ARCHITECTURE-REFERENCES.md). Each building kind has families, chosen by its plot
 * (so neighbours differ) and by the town's earned development (so a heavier user's town moves on to the
 * later ones): a dugout or an earth cottage becomes a kiln row, a grey-brick courtyard house, a white
 * row with a red tile roof, a Soviet-style block, a corridor slab. These are AG's stylized readings of
 * those types, not reconstructions of any one building.
 */
import { kinds, home, type KindId, type Tier } from "../../../game/content/index.ts"
import { U } from "../../../game/world/iso.ts"
import { Drawing, palette, type InkAsset, type Side, type Vertex } from "./primitives.ts"
import { block, clock, cone, door, drum, face, flatRoof, lit, mat, mixTone, onWall, panel, roof, shadow, wallNormal, wheel, windows, yardWall, type Mat, type Wall } from "./commune-kit.ts"
import { townHints } from "./period.ts"
import { beast, box, C, type AnimalKind } from "./figures.ts"
import { PATTERN } from "../pixel-style.ts"

const wallOf: Record<Side, Wall> = { right: "+u", left: "+v", backRight: "-u", backLeft: "-v" }
/** The side a building faces its street from: its first door, else the usual view's right. */
const front = (doors: Partial<Record<Side, boolean>>): Wall => wallOf[(["right", "left", "backRight", "backLeft"] as const).find((s) => doors[s]) ?? "right"]
const doorWalls = (doors: Partial<Record<Side, boolean>>): ReadonlyArray<Wall> => {
  const out = (["right", "left", "backRight", "backLeft"] as const).filter((s) => doors[s]).map((s) => wallOf[s])
  return out.length ? out : ["+u"]
}
/** A share in 0…1 from a variant and a salt, for choosing among a family's details. */
const pick = (variant: number, salt: number) => {
  const x = Math.sin((variant * 997 + salt * 131) * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
const leaf = (variant: number) => [palette.doorGreen, palette.lacquer, palette.timber, palette.workBlue][Math.floor(pick(variant, 7) * 4)]!
const sill = () => palette.limeShade

// ——— homes ———————————————————————————————————————————————————————————————

/** A storey of a block, in pixel-height units (about three metres at the town's scale). */
const STOREY = 12

export type HomeFamily = "dugout" | "cottage" | "kilnRow" | "courtyard" | "whiteRow" | "sovietBlock" | "tube" | "slab"
/** Which family a home of a tier is, on its plot (`n`), in a town this developed. */
export function homeFamily(tier: Tier, n: number, development: number, city: boolean): HomeFamily {
  if (tier <= 1) return development === 0 && n < 0.18 ? "dugout" : n < 0.55 ? "cottage" : "kilnRow"
  if (tier === 2) return n < 0.5 ? "courtyard" : "whiteRow"
  if (city && development >= 3 && n < 0.35) return "slab"
  return n < 0.55 ? "sovietBlock" : "tube"
}
/** How tall a home's walls stand (pixel-height units), for markers and effects. */
export function homeHeight(declared: Tier, n = 0.3, development = townHints.development, city = townHints.city) {
  const f = homeFamily(builtTier(declared, n, development), n, development, city)
  return f === "dugout" ? 8 : f === "cottage" ? 16 : f === "kilnRow" ? 19 : f === "courtyard" ? 19 : f === "whiteRow" ? 2 * STOREY + 4 : f === "sovietBlock" ? STOREY * (3 + Math.min(1, Math.max(0, development - 1))) : f === "tube" ? STOREY * (city ? 5 : 4) : STOREY * 6
}

/**
 * The tier a home is built to in a town this developed: earned development rebuilds the settlers' earth
 * cottages in brick, then in blocks, a share of them at a time (by plot), so a heavier user's town
 * visibly moves on while it keeps a mix.
 */
export function builtTier(tier: Tier, n: number, development = townHints.development): Tier {
  const lift = development >= 5 ? 2 : development >= 4 ? (pick(n, 51) < 0.5 ? 2 : 1) : development >= 3 ? 1 : development >= 2 ? (pick(n, 52) < 0.5 ? 1 : 0) : 0
  return Math.min(3, tier + lift) as Tier
}

export function communeHome(declared: Tier, n: number, doors: Partial<Record<Side, boolean>>, fit = 1): InkAsset {
  const tier = builtTier(declared, n)
  const family = homeFamily(tier, n, townHints.development, townHints.city)
  const d = new Drawing(`commune-home-${family}`, homeTitle[family], "AG pixel-art home after the period's housing types; see HAMLET-TOWN-ARCHITECTURE-REFERENCES.md.")
  d.asset.category = "homes"
  d.asset.footprint = 1
  d.asset.reference = { type: "house", tier, variant: n }
  const w = front(doors), f = Math.max(0.25, fit)
  homeBuilders[family](d, n, w, f)
  return d.asset
}
const homeTitle: Record<HomeFamily, string> = {
  dugout: "地窝子 / Dugout", cottage: "土坯房 / Earth cottage", kilnRow: "箍窑 / Arched kiln row", courtyard: "青砖瓦房 / Grey-brick courtyard house",
  whiteRow: "白墙红瓦住宅 / White row, red tiles", sovietBlock: "苏式住宅 / Soviet-style block", tube: "筒子楼 / Corridor block", slab: "板楼 / Slab block"
}

const homeBuilders: Record<HomeFamily, (d: Drawing, n: number, w: Wall, f: number) => void> = {
  dugout(d, n, w) {
    // A pit roofed with rafters, branches and grass-mud; a low earth wall around it.
    const a = 0.26
    face(d, [[-a - 0.05, -a - 0.05, 0.05], [a + 0.05, -a - 0.05, 0.05], [a + 0.05, a + 0.05, 0.05], [-a - 0.05, a + 0.05, 0.05]], mat.plain(palette.soil), [0, 0, 1])
    block(d, 0, 0, a, a, 0, 4, mat.earth(), null)
    roof(d, 0, 0, a, a, 4, 5, n < 0.09 ? "u" : "v", mat.thatch(), 0.05)
    door(d, w, 0, 0, a, a, 0.3, 0.05, 3.6, palette.timber)
    shadow(d, 0, 0, a, a, 7)
    stack(d, a + 0.12, -0.2, 3)
  },
  cottage(d, n, w, f) {
    const a = 0.3, b = 0.22, h = 15 * f
    const walls = mat.earth(), thatched = pick(n, 1) < 0.45
    yardWall(d, 0, 0, 0.46, 0.46, 5, walls, w)
    block(d, -0.05, 0, a, b, 0, h, walls, null)
    roof(d, -0.05, 0, a, b, h, 10, "u", thatched ? mat.thatch() : mat.tile(), 0.045, walls)
    door(d, "+v", -0.05, 0, a, b, 0.15, 0.05, 10, leaf(n))
    windows(d, "+v", -0.05, 0, a, b, 2, 6, 5, 0.05, palette.timber, palette.glass, (i) => i === 1)
    windows(d, "+u", -0.05, 0, a, b, 1, 6, 5, 0.045, palette.timber)
    block(d, -0.05 - a * 0.6, -b * 0.4, 0.03, 0.03, h + 4, 7, mat.earth())
    shadow(d, -0.05, 0, a, b, h + 6)
    if (pick(n, 2) < 0.6) stack(d, 0.36, -0.3, 4)
    patch(d, 0.3, 0.33, 0.12, 0.09)
  },
  kilnRow(d, n, w) {
    // 箍窑: three brick arches side by side under an earth cover, timber fronts with lattice windows.
    const a = 0.36, b = 0.22, h = 16
    const walls = pick(n, 3) < 0.5 ? mat.earth() : mat.greyBrick()
    yardWall(d, 0, 0.05, 0.47, 0.43, 5, mat.earth(), "+v")
    block(d, 0, -0.08, a, b, 0, h, walls, mat.soil())
    for (let i = 0; i < 3; i++) {
      const t = -0.66 + i * 0.66
      arch(d, "+v", 0, -0.08, a, b, t, 0.095, 12, palette.timber)
      panel(d, "+v", 0, -0.08, a, b, t, 0.04, 0, 7.5, mat.plain(leaf(n + i)), 0.016)
      panel(d, "+v", 0, -0.08, a, b, t, 0.075, 8.5, 12, mat.plain(palette.glass), 0.016)
    }
    // A parapet of brick along the cover, and a chimney through it.
    block(d, 0, -0.08 + b - 0.012, a, 0.012, h, 2, mat.greyBrick())
    block(d, a * 0.6, -0.08, 0.03, 0.03, h, 6, mat.greyBrick())
    shadow(d, 0, -0.08, a, b, h + 2)
    stack(d, -0.36, 0.3, 3)
  },
  courtyard(d, n, w, f) {
    const a = 0.32, b = 0.2, h = 18 * f, gate = w
    yardWall(d, 0, 0, 0.47, 0.47, 7, mat.greyBrick(), gate, 0.07)
    gateRoof(d, gate)
    block(d, 0, -0.2, a, b, 0, h, mat.greyBrick(), null)
    roof(d, 0, -0.2, a, b, h, 11, "u", mat.tile(), 0.05, mat.greyBrick())
    eaveEnds(d, 0, -0.2, a, b, h, 11, "u")
    door(d, "+v", 0, -0.2, a, b, 0, 0.05, 12, leaf(n), mat.tile())
    windows(d, "+v", 0, -0.2, a, b, 4, 6, 7, 0.042, palette.timber, palette.glass, (i) => i === 1 || i === 2)
    windows(d, "+u", 0, -0.2, a, b, 1, 6, 7, 0.042, palette.timber)
    shadow(d, 0, -0.2, a, b, h + 8)
    // The yard: a bicycle by the door, a water vat, a row of cabbages.
    bicycle(d, 0.18, 0.12)
    drum(d, -0.3, 0.2, 0.045, 0, 5, mat.plain(palette.brickShade), mat.plain(palette.water), 8)
    patch(d, -0.25, 0.32, 0.16, 0.07)
  },
  whiteRow(d, n, w, f) {
    // After 曹杨新村: white walls, red tile roof, green windows, two storeys in rows.
    const a = 0.42, b = 0.24, h = (2 * STOREY + 4) * f
    block(d, 0, -0.05, a, b, 0, h, mat.whitewash(), null)
    roof(d, 0, -0.05, a, b, h, 11, "u", mat.redTile(), 0.04, mat.whitewash())
    for (const z of [4, 4 + STOREY]) for (const side of ["+v", "-v", "+u"] as const) windows(d, side, 0, -0.05, a, b, side === "+u" ? 2 : 4, z, 6, 0.04, palette.doorGreen, palette.glass, (i) => z === 4 && side === "+v" && i === 1)
    door(d, "+v", 0, -0.05, a, b, -0.27, 0.045, 9, palette.doorGreen, mat.redTile())
    block(d, 0, -0.05 + b, a * 0.98, 0.012, STOREY + 1, 1, mat.plain(palette.limeShade))
    shadow(d, 0, -0.05, a, b, h + 6)
    bicycle(d, 0.25, 0.3)
    if (pick(n, 4) < 0.6) laundry(d, -0.3, 0.33)
  },
  sovietBlock(d, n, w, f) {
    // After 涧西, 团结里, 八街坊: three or four storeys of brick, a hipped tile roof, a cornice, a pedimented entrance.
    const floors = 3 + Math.min(1, Math.max(0, townHints.development - 1)), a = 0.46, b = 0.28, h = floors * STOREY * f
    const walls = pick(n, 5) < 0.55 ? mat.redBrick() : mat.greyBrick()
    block(d, 0, 0, a, b, 0, h, walls, null)
    block(d, 0, 0, a + 0.012, b + 0.012, h - 2, 2, mat.cream(), null)
    roof(d, 0, 0, a + 0.01, b + 0.01, h, 11, "u", mat.tile(), 0.035, null, a * 0.55)
    for (let fl = 0; fl < floors; fl++) for (const side of ["+v", "-v", "+u", "-u"] as const) windows(d, side, 0, 0, a, b, side === "+u" || side === "-u" ? 2 : 6, 3.5 + fl * STOREY, 6.5, 0.03, palette.cream, palette.glass, (i) => fl === 0 && side === "+v" && (i === 2 || i === 3))
    door(d, "+v", 0, 0, a, b, 0, 0.05, 9, palette.timber)
    entrancePediment(d, "+v", 0, 0, a, b, 0, 0.08, 10.5, mat.cream())
    for (let fl = 1; fl < floors; fl++) for (const t of [-0.55, 0.55]) balcony(d, "+v", 0, 0, a, b, t, 0.07, fl * STOREY, walls)
    shadow(d, 0, 0, a, b, h + 8)
  },
  tube(d, n, w, f) {
    // 筒子楼: a corridor slab of four or five storeys, plain, a flat roof with a water tank, stairs at both ends.
    const floors = townHints.city ? 5 : 4, a = 0.47, b = 0.22, h = floors * STOREY * f
    const walls = pick(n, 6) < 0.5 ? mat.greyBrick() : mat.concrete()
    block(d, 0, 0, a, b, 0, h, walls, null)
    flatRoof(d, 0, 0, a, b, h, 2.5, walls)
    block(d, a * 0.55, 0, 0.06, 0.05, h, 7, mat.concrete())
    for (let fl = 0; fl < floors; fl++) {
      windows(d, "+v", 0, 0, a, b, 8, 3.5 + fl * STOREY, 6, 0.024, palette.brickShade, palette.glass, (i) => fl === 0 && (i === 0 || i === 7))
      windows(d, "-v", 0, 0, a, b, 8, 3.5 + fl * STOREY, 6, 0.024, palette.brickShade)
      // The stairwells' tall windows at each end.
      for (const side of ["+u", "-u"] as const) windows(d, side, 0, 0, a, b, 1, 3 + fl * STOREY, 8, 0.03, palette.brickShade)
    }
    door(d, "+v", 0, 0, a, b, -0.86, 0.04, 9, palette.workBlue)
    door(d, "+v", 0, 0, a, b, 0.86, 0.04, 9, palette.workBlue)
    shadow(d, 0, 0, a, b, h + 3)
  },
  slab(d, n, w, f) {
    // After 前三门 (1978): a concrete slab of six storeys with rows of balconies.
    const floors = 6, a = 0.47, b = 0.22, h = floors * STOREY * f
    block(d, 0, 0, a, b, 0, h, mat.concrete(), null)
    flatRoof(d, 0, 0, a, b, h, 2, mat.concrete())
    for (let fl = 0; fl < floors; fl++) {
      windows(d, "+v", 0, 0, a, b, 6, 3.5 + fl * STOREY, 6, 0.03, palette.concreteShade, palette.glass, (i) => fl === 0 && (i === 2 || i === 3))
      if (fl > 0) for (const t of [-0.6, 0, 0.6]) balcony(d, "+v", 0, 0, a, b, t, 0.08, fl * STOREY, mat.concrete())
      windows(d, "-v", 0, 0, a, b, 6, 3.5 + fl * STOREY, 6, 0.03, palette.concreteShade)
    }
    door(d, "+v", 0, 0, a, b, 0, 0.05, 9, palette.workBlue)
    shadow(d, 0, 0, a, b, h + 2)
  }
}

// ——— small pieces ————————————————————————————————————————————————————————

/** An arched opening on a wall (the 箍窑's bays): a frame with a round head. */
function arch(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, w: number, h: number, color: number) {
  panel(d, wall, u, v, a, b, t, w, 0, h - w * 30, mat.plain(color), 0.008)
  const steps = 6, rz = w * 30
  for (let k = 0; k < steps; k++) {
    const a0 = (k / steps) * Math.PI, a1 = ((k + 1) / steps) * Math.PI
    const len = wallLen(wall, a, b)
    const p = (ang: number): Vertex => onWall(wall, u, v, a, b, t + (Math.cos(ang) * w) / len, h - rz + Math.sin(ang) * rz, 0.008)
    face(d, [onWall(wall, u, v, a, b, t, h - rz, 0.008), p(a0), p(a1)], mat.plain(color), wallNormal(wall), true)
  }
}
const wallLen = (wall: Wall, a: number, b: number) => (wall === "+u" || wall === "-u" ? b : a)

/** A woodpile (or a haystack, `hay`). */
export function stack(d: Drawing, u: number, v: number, h: number, hay = false) {
  if (hay) {
    drum(d, u, v, 0.07, 0, h, mat.thatch(), null, 8)
    cone(d, u, v, 0.075, h, h * 0.9, mat.thatch(), 8)
  } else for (let k = 0; k < 3; k++) block(d, u, v + (k - 1) * 0.035, 0.07, 0.015, 0, h - k * 0.6, mat.timber())
}
/** A vegetable patch: furrows of soil with green rows. */
export function patch(d: Drawing, u: number, v: number, a: number, b: number) {
  face(d, [[u - a, v - b, 0.08], [u + a, v - b, 0.08], [u + a, v + b, 0.08], [u - a, v + b, 0.08]], mat.soil(), [0, 0, 1])
  for (let k = -1; k <= 1; k++) block(d, u, v + k * b * 0.6, a * 0.9, 0.008, 0.08, 1.6, mat.plain(palette.paddy))
}
/** A bicycle by the door, the period's prize: a 28-inch roadster (0.71 m wheels, 1.8 m long, bars at 1.05 m). */
export function bicycle(d: Drawing, u: number, v: number) {
  for (const x of [-0.56, 0.56]) wheel(d, u + x * C, v, 0.355 * C, palette.ink, palette.concreteShade, 12)
  box(d, u, v, 0, 0, 0.5, 0.015, 0.82, 0.04, mat.plain(palette.ink), null)
  box(d, u, v, -0.18, 0, 0.02, 0.015, 0.36, 0.55, mat.plain(palette.ink), null)
  box(d, u, v, -0.2, 0, 0.1, 0.06, 0.92, 0.05, mat.plain(0x3a2c22), null)
  box(d, u, v, 0.48, 0, 0.02, 0.28, 1.03, 0.03, mat.plain(palette.ink), null)
}
/**
 * A washing line between two poles 2 m apart, with a work jacket, trousers, a shirt and a towel hung out.
 * The garments are in the clothes' own drab colours and never in a row of three bright bands, which could
 * read as a flag.
 */
export function laundry(d: Drawing, u: number, v: number) {
  for (const x of [-1, 1]) box(d, u, v, x, 0, 0.03, 0.03, 0, 1.8, mat.timber())
  box(d, u, v, 0, 0, 1, 0.006, 1.74, 0.012, mat.plain(palette.ink), null)
  const hung: Array<[number, number, number, number]> = [[-0.62, 0.26, 0.62, palette.workBlue], [-0.1, 0.18, 0.85, mixTone(palette.workBlue, 0.55)], [0.34, 0.2, 0.6, palette.cream], [0.72, 0.14, 0.45, 0xb8ad94]]
  for (const [x, a, h, c] of hung) box(d, u, v, x, 0, a, 0.012, 1.74 - h, h, mat.plain(c), null)
}
/** A gate's little tiled roof over the yard wall's opening. */
function gateRoof(d: Drawing, gate: Wall) {
  const [u, v] = gate === "+u" ? [0.47, 0] : gate === "-u" ? [-0.47, 0] : gate === "+v" ? [0, 0.47] : [0, -0.47]
  const along: "u" | "v" = gate === "+u" || gate === "-u" ? "v" : "u"
  for (const s of [-1, 1]) block(d, u + (along === "u" ? s * 0.08 : 0), v + (along === "v" ? s * 0.08 : 0), 0.02, 0.02, 0, 9, mat.greyBrick())
  roof(d, u, v, along === "u" ? 0.1 : 0.03, along === "v" ? 0.1 : 0.03, 9, 3, along, mat.tile(), 0.02)
}
/** Upturned ridge ends (a village roof's flourish). */
function eaveEnds(d: Drawing, u: number, v: number, a: number, b: number, h: number, rise: number, axis: "u" | "v") {
  for (const s of [-1, 1]) {
    const p: Vertex = axis === "u" ? [u + s * (a + 0.03), v, h + rise + 0.6] : [u, v + s * (b + 0.03), h + rise + 0.6]
    block(d, p[0], p[1], 0.012, 0.012, p[2], 2.6, mat.plain(mixTone(palette.tile, 0.8)))
  }
}
/** A pedimented entrance bay in a wall. */
function entrancePediment(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, w: number, h: number, m: Mat) {
  const n = wallNormal(wall), c = onWall(wall, u, v, a, b, t, 0, 0)
  const half = w, depth = 0.04
  const bu = n[0] !== 0 ? depth : half, bv = n[0] !== 0 ? half : depth
  const cu = c[0] + n[0] * depth, cv = c[1] + n[1] * depth
  for (const s of [-1, 1]) block(d, cu + (n[0] !== 0 ? 0 : s * half * 0.85), cv + (n[0] !== 0 ? s * half * 0.85 : 0), 0.012, 0.012, 0, h, m)
  block(d, cu, cv, bu, bv, h, 2, m)
  roof(d, cu, cv, bu, bv, h + 2, 4, n[0] !== 0 ? "u" : "v", m, 0.01, m)
}
/** A balcony slab with its railing. */
function balcony(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, w: number, z: number, m: Mat) {
  const n = wallNormal(wall), c = onWall(wall, u, v, a, b, t, z, 0)
  const half = w, depth = 0.035
  const cu = c[0] + n[0] * depth, cv = c[1] + n[1] * depth
  block(d, cu, cv, n[0] !== 0 ? depth : half, n[0] !== 0 ? half : depth, z, 1, mat.concrete())
  block(d, cu + n[0] * depth, cv + n[1] * depth, n[0] !== 0 ? 0.004 : half, n[0] !== 0 ? half : 0.004, z + 1, 3.5, m)
}
/** A wooden pole with a loudspeaker's two horns (the commune's broadcast). */
export function loudspeaker(d: Drawing, u: number, v: number, h = 30) {
  block(d, u, v, 0.008, 0.008, 0, h, mat.timber())
  for (const s of [-1, 1]) cone(d, u + s * 0.015, v, 0.012, h - 3, 3.5, mat.plain(palette.concreteShade), 5)
}
/** A notice board on two legs. */
export function board(d: Drawing, u: number, v: number) {
  for (const x of [-0.07, 0.07]) block(d, u + x, v, 0.006, 0.006, 0, 9, mat.timber())
  block(d, u, v, 0.09, 0.006, 5, 6, mat.plain(palette.doorGreen))
  block(d, u, v + 0.007, 0.075, 0.002, 6, 4, mat.plain(palette.lime), null)
}

// ——— buildings ————————————————————————————————————————————————————————————

/** How tall a building stands (pixel-height units), for markers and effects. */
export function buildingHeight(id: KindId, level = 0, variant = 0.5): number {
  const dev = Math.min(3, townHints.development)
  switch (id) {
    case "townhall": return dev >= 3 || townHints.city ? 5 * STOREY + 34 + level * STOREY : dev >= 1 ? 2 * STOREY + 18 + level * 6 : 30
    case "chapel": return 34 + level * 8
    case "hospital": return (2 + Math.min(1, level)) * STOREY + 12
    case "market": return dev >= 2 ? 2 * STOREY + 5 : 30
    case "granary": return 28
    case "firewatch": return 52
    case "mill": return 40
    case "mine": return 50
    case "builder": return 62
    case "weaver": case "smithy": case "sawmill": case "carpenter": case "bakery": case "smokehouse": return dev >= 1 ? 26 : 20
    case "warehouse": return 26 + level * 6
    default: return 22 + level * 4 + Math.round(variant * 0)
  }
}

export interface BuildingPlan {
  readonly id: KindId
  readonly level: number
  readonly doors: Partial<Record<Side, boolean>>
  readonly fit: number
  readonly variant: number
}

export function communeBuilding(plan: BuildingPlan): InkAsset {
  const { id } = plan
  const d = new Drawing(`commune-${id}-${plan.level}`, buildingTitle[id], "AG pixel-art building after the period's real types; see HAMLET-TOWN-ARCHITECTURE-REFERENCES.md.")
  d.asset.category = "buildings"
  d.asset.reference = { type: "building", kind: id }
  d.asset.footprint = kinds[id].size
  const a = kinds[id].half * U, P = kinds[id].size / 2 - 0.04
  // The plot's packed-earth or paved yard.
  face(d, [[-P, -P, 0.04], [P, -P, 0.04], [P, P, 0.04], [-P, P, 0.04]], townHints.development >= 2 ? mat.paving() : mat.plain(palette.plate), [0, 0, 1])
  ;(buildingBuilders[id] ?? workshop)(d, plan, a, P)
  infrastructure(d, plan, a)
  return d.asset
}
const buildingTitle: Record<KindId, string> = {
  townhall: "大队部 / Brigade office", warehouse: "物资仓库 / Materials depot", lumberjack: "采伐站 / Timber station", forester: "育林站 / Tree nursery",
  quarry: "采石场 / Quarry", mine: "矿井 / Mine", fishery: "渔业站 / Fishery", sawmill: "锯木车间 / Sawmill", smithy: "机修车间 / Machine workshop",
  farm: "生产队 / Production team yard", mill: "碾米厂 / Rice mill", bakery: "食品加工厂 / Food works", sheep: "畜牧场 / Livestock farm", weaver: "纺织厂 / Textile mill",
  market: "供销社 / Supply co-op", chapel: "礼堂 / Assembly hall", granary: "粮站 / Grain station", smokehouse: "熏制房 / Smokehouse",
  firewatch: "消防水站 / Fire and water station", healer: "卫生室 / Clinic", hospital: "卫生院 / Health centre", watchhouse: "治保会 / Public order office",
  builder: "砖瓦厂 / Brickworks", carpenter: "木工厂 / Joinery"
}

type Builder = (d: Drawing, plan: BuildingPlan, a: number, P: number) => void

/** A workshop hall: gabled in a village, sawtooth-roofed (north lights) in a town, with a chimney. */
const workshop: Builder = (d, plan, a) => {
  const dev = townHints.development, h = (dev >= 1 ? 22 : 18) * plan.fit, b = a * 0.8
  const walls = pick(plan.variant, 11) < 0.5 ? mat.greyBrick() : mat.redBrick()
  block(d, 0, 0, a, b, 0, h, walls, null)
  if (dev >= 1) {
    // Sawtooth: teeth along u, glass on their steep faces.
    flatRoof(d, 0, 0, a, b, h, 0, walls)
    const teeth = 3, step = (2 * a) / teeth
    for (let k = 0; k < teeth; k++) {
      const u0 = -a + k * step, u1 = u0 + step
      face(d, [[u0, -b, h], [u0, b, h], [u1 - 0.02, b, h + 8], [u1 - 0.02, -b, h + 8]], mat.tile(), [-0.3, 0, 1])
      face(d, [[u1 - 0.02, -b, h + 8], [u1 - 0.02, b, h + 8], [u1, b, h], [u1, -b, h]], mat.plain(palette.glass), [1, 0, 0.2])
      for (const s of [-1, 1]) face(d, [[u0, s * b, h], [u1, s * b, h], [u1 - 0.02, s * b, h + 8]], walls, [0, s, 0])
    }
  } else roof(d, 0, 0, a, b, h, 12, "u", mat.tile(), 0.04, walls)
  for (const w of ["+v", "-v"] as const) windows(d, w, 0, 0, a, b, 5, 6, 8, 0.04, palette.brickShade)
  windows(d, "+u", 0, 0, a, b, 2, 6, 8, 0.04, palette.brickShade)
  for (const w of doorWalls(plan.doors)) bigDoor(d, w, 0, 0, a, b, 0, 0.09, Math.min(15, h - 3))
  chimney(d, -a * 0.7, -b * 0.6, 0.045, h + 24 + Math.min(3, dev) * 6)
  shadow(d, 0, 0, a, b, h + 6)
}
/** Big doors of planks (a workshop's), with a lintel. */
function bigDoor(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, w: number, h: number) {
  panel(d, wall, u, v, a, b, t, w * 1.12, 0, h + 1.5, mat.plain(palette.concrete), 0.004)
  panel(d, wall, u, v, a, b, t, w, 0, h, mat.timber(), 0.008)
  panel(d, wall, u, v, a, b, t, w * 0.05, 0, h, mat.plain(palette.timberShade), 0.012)
}
/** A round brick chimney. */
export function chimney(d: Drawing, u: number, v: number, r: number, h: number) {
  drum(d, u, v, r, 0, h, mat.redBrick(), mat.plain(palette.ink), 8)
  drum(d, u, v, r * 1.25, h - 3, 3, mat.plain(palette.brickShade), mat.plain(palette.ink), 8)
}

const buildingBuilders: Partial<Record<KindId, Builder>> = {
  townhall(d, plan, a) {
    const dev = Math.min(3, townHints.development), city = townHints.city
    if (dev === 0 && !city) {
      // 大队部: a whitewashed office round a yard, a clock over the door, the loudspeaker and the notice board.
      const b = a * 0.5, h = 18 * plan.fit
      block(d, 0, -a * 0.3, a, b, 0, h, mat.whitewash(), null)
      roof(d, 0, -a * 0.3, a, b, h, 12, "u", mat.tile(), 0.05, mat.whitewash())
      eaveEnds(d, 0, -a * 0.3, a, b, h, 12, "u")
      windows(d, "+v", 0, -a * 0.3, a, b, 6, 6, 7, 0.045, palette.doorGreen, palette.glass, (i) => i === 2 || i === 3)
      door(d, "+v", 0, -a * 0.3, a, b, 0, 0.06, 12, palette.lacquer, mat.tile())
      clock(d, "+v", 0, -a * 0.3, a, b, 0, 15.5, 2.4)
      yardWall(d, 0, 0, a, a, 6, mat.whitewash(), "+v", 0.12)
      loudspeaker(d, a * 0.6, a * 0.5)
      board(d, -a * 0.5, a * 0.5)
      shadow(d, 0, -a * 0.3, a, b, h + 8)
      return
    }
    if (dev < 3 && !city) {
      // 镇委: a symmetric two-storey office of grey brick, its central bay forward under a pediment with a clock.
      const b = a * 0.55, h = (2 * STOREY + 4) * plan.fit + plan.level * 6
      block(d, 0, -a * 0.15, a, b, 0, h, mat.greyBrick(), null)
      roof(d, 0, -a * 0.15, a + 0.01, b + 0.01, h, 14, "u", mat.tile(), 0.04, null, a * 0.5)
      for (const z of [4, 4 + STOREY]) for (const w of ["+v", "-v"] as const) windows(d, w, 0, -a * 0.15, a, b, 9, z, 7, 0.035, palette.cream, palette.glass, (i) => w === "+v" && z === 4 && i === 4)
      for (const z of [4, 4 + STOREY]) windows(d, "+u", 0, -a * 0.15, a, b, 3, z, 7, 0.035, palette.cream)
      const bay = 0.2, cv = -a * 0.15 + b + 0.05
      block(d, 0, cv, bay, 0.05, 0, h + 4, mat.cream(), null)
      roof(d, 0, cv, bay, 0.05, h + 4, 7, "v", mat.cream(), 0.01, mat.cream())
      clock(d, "+v", 0, cv, bay, 0.05, 0, h - 3, 3.4)
      door(d, "+v", 0, cv, bay, 0.05, 0, 0.06, 10, palette.timber)
      windows(d, "+v", 0, cv, bay, 0.05, 1, 4 + STOREY, 8, 0.05, palette.cream)
      loudspeaker(d, a * 0.75, a * 0.75, 36)
      board(d, -a * 0.6, a * 0.7)
      shadow(d, 0, -a * 0.15, a, b, h + 10)
      return
    }
    // 市委: a cream Soviet-style block of five storeys with a central clock tower and a colonnade.
    const b = a * 0.5, h = (5 * STOREY + 4) * plan.fit + plan.level * STOREY
    block(d, 0, -a * 0.1, a, b, 0, h, mat.cream(), null)
    flatRoof(d, 0, -a * 0.1, a, b, h, 3, mat.cream())
    for (let fl = 0; fl < 5 + plan.level; fl++) for (const w of ["+v", "-v", "+u", "-u"] as const) windows(d, w, 0, -a * 0.1, a, b, w === "+v" || w === "-v" ? 11 : 4, 4 + fl * STOREY, 7, 0.03, palette.creamShade, palette.glass, (i) => fl === 0 && w === "+v" && i >= 4 && i <= 6)
    const cv = -a * 0.1 + b + 0.04
    for (let k = -3; k <= 3; k++) drum(d, k * 0.07, cv + 0.02, 0.016, 0, 24, mat.cream(), mat.cream(), 8)
    block(d, 0, cv, 0.26, 0.05, 24, 4, mat.cream())
    block(d, 0, -a * 0.1, 0.12, 0.12, h, 26, mat.cream())
    cone(d, 0, -a * 0.1, 0.1, h + 26, 14, mat.plain(palette.creamShade), 4)
    clock(d, "+v", 0, -a * 0.1, 0.12, 0.12, 0, h + 16, 4)
    shadow(d, 0, -a * 0.1, a, b, h + 30)
  },
  chapel(d, plan, a) {
    // 礼堂: an assembly hall, its gable end to the street under a raised frontispiece with a clock;
    // colonnaded when upgraded (after 西安市委礼堂, 洪山礼堂, 佛山人民礼堂).
    const w = front(plan.doors), axis: "u" | "v" = w === "+u" || w === "-u" ? "u" : "v"
    const along = axis === "u" ? a : a * 0.62, across = axis === "u" ? a * 0.62 : a
    const h = (30 + plan.level * 6) * plan.fit, rise = 16
    const walls = plan.level >= 1 ? mat.cream() : pick(plan.variant, 21) < 0.5 ? mat.greyBrick() : mat.redBrick()
    block(d, 0, 0, along, across, 0, h, walls, null)
    roof(d, 0, 0, along, across, h, rise, axis, mat.tile(), 0.03, walls)
    const sideWalls: ReadonlyArray<Wall> = axis === "u" ? ["+v", "-v"] : ["+u", "-u"]
    for (const s of sideWalls) windows(d, s, 0, 0, along, across, 5, 8, 16, 0.035, palette.cream)
    // The frontispiece: a raised centre of the street front, past the roof's verge.
    const n = wallNormal(w), depth = (axis === "u" ? along : across) + 0.045, half = (axis === "u" ? across : along) * 0.62
    const fu = n[0] * depth, fv = n[1] * depth, fa = axis === "u" ? 0.012 : half, fb = axis === "u" ? half : 0.012
    block(d, fu, fv, fa, fb, 0, h + rise + 6, walls)
    block(d, fu + n[0] * 0.013, fv + n[1] * 0.013, axis === "u" ? 0.002 : half * 1.04, axis === "u" ? half * 1.04 : 0.002, h + rise + 4, 2, mat.cream(), mat.cream())
    clock(d, w, fu, fv, fa, fb, 0, h + rise - 4, 4.5)
    windows(d, w, fu, fv, fa, fb, 3, 14, 12, 0.045, palette.cream)
    door(d, w, fu, fv, fa, fb, 0, 0.09, 11, palette.lacquer)
    if (plan.level >= 1) for (let k = -2; k <= 2; k++) {
      const at = onWall(w, fu, fv, fa, fb, k * 0.4, 0, 0.06)
      drum(d, at[0], at[1], 0.016, 0, h - 4, mat.cream(), mat.cream(), 8)
    }
    shadow(d, 0, 0, along, across, h + 14)
  },
  market(d, plan, a) {
    // 供销社: a whitewashed shop with big windows, a red sign band and an awning; a two-storey store in a town.
    const dev = townHints.development, b = a * 0.62, floors = dev >= 2 ? 2 : 1, h = (floors * STOREY + (floors > 1 ? 5 : 8)) * plan.fit
    const w = front(plan.doors)
    const walls = floors > 1 ? mat.cream() : mat.whitewash()
    block(d, 0, 0, a, b, 0, h, walls, null)
    if (floors > 1) flatRoof(d, 0, 0, a, b, h, 3, walls)
    else roof(d, 0, 0, a, b, h, 10, "u", mat.tile(), 0.04, walls)
    for (const s of ["+u", "+v", "-u", "-v"] as const) {
      windows(d, s, 0, 0, a, b, 3, 2.5, 8, s === w ? 0.09 : 0.05, palette.workBlue, palette.glass, (i) => s === w && i === 1)
      if (floors > 1) windows(d, s, 0, 0, a, b, 5, 4 + STOREY, 6.5, 0.04, palette.creamShade)
    }
    panel(d, w, 0, 0, a, b, 0, wallLen(w, a, b) * 0.86, 12, 15, mat.plain(palette.lacquer), 0.016)
    panel(d, w, 0, 0, a, b, 0, wallLen(w, a, b) * 0.7, 12.7, 14.3, mat.plain(palette.lime), 0.02)
    door(d, w, 0, 0, a, b, 0, 0.07, 9.5, palette.workBlue)
    awning(d, w, 0, 0, a, b, 11)
    shadow(d, 0, 0, a, b, h + 6)
    stack(d, a + 0.15, -b * 0.6, 4)
  },
  granary(d, plan, a) {
    if (pick(plan.variant, 31) < 0.6) {
      // After 王店: cylindrical granaries in staggered rows, six-sided tile caps, doors high up with ladders.
      const r = a * 0.3
      const spots: ReadonlyArray<[number, number]> = [[-a * 0.55, -a * 0.45], [a * 0.15, -a * 0.45], [-a * 0.2, a * 0.35], [a * 0.5, a * 0.35]]
      for (const [u, v] of spots) {
        drum(d, u, v, r, 0, 22 * plan.fit, mat.concrete(), null, 12)
        cone(d, u, v, r * 1.12, 22 * plan.fit, 10, mat.tile(), 6)
        panel(d, "+v", u, v, r * 0.2, r, 0, 0.03, 9, 14, mat.plain(palette.timber), 0.02)
        block(d, u, v + r + 0.02, 0.012, 0.004, 0, 9, mat.timber())
        shadow(d, u, v, r * 0.85, r * 0.85, 30)
      }
    } else {
      // Long barns with buttresses and big gable roofs (苏式粮仓).
      for (const v of [-a * 0.45, a * 0.45]) {
        const b = a * 0.32
        block(d, 0, v, a, b, 0, 16, mat.whitewash(), null)
        roof(d, 0, v, a, b, 16, 13, "u", mat.tile(), 0.05, mat.whitewash())
        for (let k = -3; k <= 3; k++) block(d, k * a * 0.28, v + b + 0.012, 0.015, 0.012, 0, 13, mat.greyBrick())
        bigDoor(d, "+u", 0, v, a, b, 0, 0.07, 11)
        shadow(d, 0, v, a, b, 26)
      }
    }
    // The drying floor, with a spread of grain.
    face(d, [[a * 0.7, -a * 0.9, 0.08], [a * 0.98, -a * 0.9, 0.08], [a * 0.98, a * 0.9, 0.08], [a * 0.7, a * 0.9, 0.08]], mat.plain(palette.wheat), [0, 0, 1])
  },
  healer(d, plan, a) {
    // 卫生室: a small whitewashed clinic with a red cross.
    const b = a * 0.6, h = 18 * plan.fit, w = front(plan.doors)
    block(d, 0, 0, a, b, 0, h, mat.whitewash(), null)
    roof(d, 0, 0, a, b, h, 10, "u", mat.tile(), 0.04, mat.whitewash())
    for (const s of ["+u", "+v", "-u", "-v"] as const) windows(d, s, 0, 0, a, b, 3, 6, 7, 0.045, palette.doorGreen, palette.glass, (i) => s === w && i === 1)
    door(d, w, 0, 0, a, b, 0, 0.06, 12, palette.lime)
    redCross(d, w, 0, 0, a, b, 0, 15.2, 2.2)
    shadow(d, 0, 0, a, b, h + 6)
  },
  hospital(d, plan, a) {
    // 卫生院: two or three whitewashed storeys in an L, a red cross over the door.
    const floors = 2 + Math.min(1, plan.level), h = floors * STOREY * plan.fit, w = front(plan.doors)
    block(d, -a * 0.2, -a * 0.3, a * 0.8, a * 0.4, 0, h, mat.whitewash(), null)
    block(d, a * 0.45, a * 0.15, a * 0.35, a * 0.55, 0, h - STOREY, mat.whitewash(), null)
    roof(d, -a * 0.2, -a * 0.3, a * 0.8, a * 0.4, h, 12, "u", mat.tile(), 0.03, null, a * 0.4)
    flatRoof(d, a * 0.45, a * 0.15, a * 0.35, a * 0.55, h - STOREY, 2, mat.whitewash())
    for (let fl = 0; fl < floors; fl++) for (const s of ["+v", "-v", "+u", "-u"] as const) windows(d, s, -a * 0.2, -a * 0.3, a * 0.8, a * 0.4, s === "+v" || s === "-v" ? 8 : 3, 3.5 + fl * STOREY, 6.5, 0.028, palette.doorGreen, palette.glass, (i) => fl === 0 && s === "+v" && (i === 3 || i === 4))
    windows(d, "+u", a * 0.45, a * 0.15, a * 0.35, a * 0.55, 4, 3.5, 6.5, 0.03, palette.doorGreen)
    door(d, "+v", -a * 0.2, -a * 0.3, a * 0.8, a * 0.4, 0, 0.05, 9, palette.lime, mat.whitewash())
    redCross(d, "+v", -a * 0.2, -a * 0.3, a * 0.8, a * 0.4, 0, h - 6, 3)
    void w
    shadow(d, -a * 0.2, -a * 0.3, a * 0.8, a * 0.4, h + 6)
  },
  firewatch(d, plan, a) {
    // 消防水站: a brick water tower with a concrete tank, and the engine shed with red doors.
    const b = a * 0.45
    block(d, a * 0.25, a * 0.3, a * 0.6, b, 0, 16, mat.redBrick(), null)
    roof(d, a * 0.25, a * 0.3, a * 0.6, b, 16, 8, "u", mat.tile(), 0.03, mat.redBrick())
    for (const t of [-0.45, 0.45]) bigDoor(d, "+v", a * 0.25, a * 0.3, a * 0.6, b, t, 0.08, 12)
    for (const t of [-0.45, 0.45]) panel(d, "+v", a * 0.25, a * 0.3, a * 0.6, b, t, 0.075, 0, 11.5, mat.plain(palette.lacquer), 0.012)
    drum(d, -a * 0.5, -a * 0.45, 0.09, 0, 40 * plan.fit, mat.greyBrick(), null, 10)
    drum(d, -a * 0.5, -a * 0.45, 0.16, 40 * plan.fit, 12, mat.concrete(), mat.cement(), 12)
    cone(d, -a * 0.5, -a * 0.45, 0.17, 52 * plan.fit, 5, mat.plain(palette.concreteShade), 12)
    shadow(d, -a * 0.5, -a * 0.45, 0.12, 0.12, 58)
    shadow(d, a * 0.25, a * 0.3, a * 0.6, b, 22)
  },
  watchhouse(d, plan, a) {
    // 治保会: a small brick office and a timber lookout.
    const b = a * 0.5, h = 17 * plan.fit, w = front(plan.doors)
    block(d, 0, 0, a * 0.8, b, 0, h, mat.greyBrick(), null)
    roof(d, 0, 0, a * 0.8, b, h, 9, "u", mat.tile(), 0.04, mat.greyBrick())
    windows(d, "+v", 0, 0, a * 0.8, b, 3, 6, 7, 0.045, palette.doorGreen, palette.glass, (i) => i === 1)
    door(d, w, 0, 0, a * 0.8, b, 0, 0.055, 12, palette.doorGreen)
    clock(d, w, 0, 0, a * 0.8, b, 0, 15, 2)
    for (const [x, y] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]] as const) block(d, a * 0.85 + x, -a * 0.7 + y, 0.006, 0.006, 0, 34, mat.timber())
    block(d, a * 0.85, -a * 0.7, 0.07, 0.07, 34, 1.4, mat.timber())
    roof(d, a * 0.85, -a * 0.7, 0.07, 0.07, 42, 5, "u", mat.tile(), 0.02)
    shadow(d, 0, 0, a * 0.8, b, h + 6)
  },
  smithy(d, plan, a, P) {
    if (townHints.development === 0) {
      // A backyard furnace (土高炉, after 五更寮 1958) beside an open forge shed.
      drum(d, a * 0.3, -a * 0.35, 0.15, 0, 18, mat.redBrick(), null, 10)
      cone(d, a * 0.3, -a * 0.35, 0.15, 18, 6, mat.redBrick(), 10)
      drum(d, a * 0.3, -a * 0.35, 0.05, 24, 10, mat.redBrick(), mat.plain(palette.wheat), 8)
      panel(d, "+v", a * 0.3, -a * 0.35, 0.15, 0.15, 0, 0.04, 2, 7, mat.plain(palette.wheat), 0.03)
      shed(d, -a * 0.35, a * 0.2, a * 0.5, a * 0.45, 16)
      stack(d, a * 0.7, a * 0.6, 5)
      void P
      return
    }
    workshop(d, plan, a, P)
  },
  builder(d, plan, a) {
    // 砖瓦厂: a long brick kiln with a tall chimney, and stacks of brick drying.
    const b = a * 0.35
    block(d, -a * 0.1, -a * 0.3, a * 0.85, b, 0, 12, mat.redBrick(), null)
    for (let k = 0; k < 5; k++) {
      const u = -a * 0.85 + a * 0.1 + k * a * 0.34
      roof(d, u, -a * 0.3, a * 0.16, b, 12, 5, "v", mat.redBrick(), 0)
    }
    for (let k = -2; k <= 2; k++) arch(d, "+v", -a * 0.1, -a * 0.3, a * 0.85, b, k * 0.36, 0.05, 9, palette.ink)
    chimney(d, a * 0.82, -a * 0.6, 0.06, 62)
    for (let k = 0; k < 4; k++) block(d, -a * 0.6 + k * a * 0.38, a * 0.55, 0.07, 0.05, 0, 6 + (k % 2) * 2, mat.redBrick())
    shadow(d, -a * 0.1, -a * 0.3, a * 0.85, b, 16)
  },
  warehouse(d, plan, a) {
    // 物资仓库: long barns with loading platforms.
    const b = a * 0.38, h = (18 + plan.level * 6) * plan.fit
    for (const v of [-a * 0.48, a * 0.48]) {
      block(d, 0, v, a, b, 0, h, mat.greyBrick(), null)
      roof(d, 0, v, a, b, h, 11, "u", mat.tile(), 0.05, mat.greyBrick())
      for (const t of [-0.6, 0, 0.6]) bigDoor(d, "+v", 0, v, a, b, t, 0.08, 12)
      block(d, 0, v + b + 0.06, a * 0.9, 0.06, 0, 3, mat.concrete())
      shadow(d, 0, v, a, b, h + 8)
    }
    for (let k = 0; k < 3; k++) crate(d, a * 0.8, -a * 0.1 + k * 0.08)
  },
  farm(d, plan, a) {
    // 生产队: the threshing floor, haystacks, the team's store, and (in a developed town) the tractor shed.
    face(d, [[-a, -a * 0.1, 0.07], [a * 0.4, -a * 0.1, 0.07], [a * 0.4, a, 0.07], [-a, a, 0.07]], mat.paving(), [0, 0, 1])
    for (const [u, v] of [[-a * 0.65, a * 0.25], [-a * 0.25, a * 0.6], [a * 0.15, a * 0.25]] as const) stack(d, u, v, 9, true)
    const b = a * 0.35
    block(d, a * 0.1, -a * 0.55, a * 0.75, b, 0, 16, mat.earth(), null)
    roof(d, a * 0.1, -a * 0.55, a * 0.75, b, 16, 10, "u", pick(plan.variant, 41) < 0.5 ? mat.thatch() : mat.tile(), 0.05, mat.earth())
    bigDoor(d, "+v", a * 0.1, -a * 0.55, a * 0.75, b, 0, 0.08, 11)
    shadow(d, a * 0.1, -a * 0.55, a * 0.75, b, 22)
    if (townHints.development >= 2) tractor(d, a * 0.7, a * 0.5)
  },
  sheep(d, plan, a) {
    // 畜牧场: fenced pens with sheep and oxen, and the barn.
    const b = a * 0.3
    block(d, -a * 0.2, -a * 0.6, a * 0.75, b, 0, 15, mat.earth(), null)
    roof(d, -a * 0.2, -a * 0.6, a * 0.75, b, 15, 10, "u", mat.thatch(), 0.05, mat.earth())
    bigDoor(d, "+v", -a * 0.2, -a * 0.6, a * 0.75, b, 0, 0.08, 10)
    shadow(d, -a * 0.2, -a * 0.6, a * 0.75, b, 22)
    fence(d, 0, a * 0.35, a * 0.92, a * 0.55)
    // A flock of sheep grazing and standing, two head of cattle (water buffalo in a wetter plot), and a
    // pigsty of brick by the barn with its pigs: every animal at its real size (see figures.ts).
    for (let k = 0; k < 8; k++) {
      const x = -a * 0.75 + (k % 4) * a * 0.32 + (pick(plan.variant, k) - 0.5) * 0.08, y = a * 0.12 + Math.floor(k / 4) * a * 0.3 + (pick(plan.variant, k + 7) - 0.5) * 0.06
      animal(d, x, y, "sheep", Math.floor(pick(plan.variant, k + 3) * 4), k % 3 === 0 ? 1 : 0)
    }
    const cattle: AnimalKind = plan.variant < 0.5 ? "buffalo" : "ox"
    for (let k = 0; k < 2; k++) animal(d, a * 0.45 + k * a * 0.08, a * 0.55 - k * a * 0.32, cattle, k === 0 ? 0 : 2, k)
    pigsty(d, a * 0.62, -a * 0.62)
  },
  fishery(d, plan, a) {
    // 渔业站: a timber shed, drying racks of fish, a boat drawn up.
    shed(d, -a * 0.3, -a * 0.4, a * 0.6, a * 0.45, 15)
    for (let k = 0; k < 3; k++) rack(d, a * 0.55, -a * 0.6 + k * a * 0.5)
    boat(d, a * 0.1, a * 0.65)
  },
  lumberjack(d, plan, a) {
    shed(d, -a * 0.35, -a * 0.4, a * 0.55, a * 0.45, 15)
    for (let k = 0; k < 3; k++) logs(d, a * 0.45, -a * 0.6 + k * a * 0.55)
  },
  forester(d, plan, a) {
    shed(d, -a * 0.45, -a * 0.5, a * 0.45, a * 0.4, 14)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) sapling(d, -a * 0.1 + c * a * 0.3, a * 0.1 + r * a * 0.3)
  },
  quarry(d, plan, a) {
    // Benches cut into the rock, a crane, and cut blocks.
    for (let k = 0; k < 3; k++) block(d, -a * 0.4 + k * a * 0.4, -a * 0.25, a * 0.3, a * 0.6, 0, 22 - k * 7, mat.plain(palette.brickTop), mat.plain(palette.stone))
    for (let k = 0; k < 4; k++) block(d, a * 0.55 + (k % 2) * 0.07, a * 0.5 + Math.floor(k / 2) * 0.07, 0.03, 0.03, 0, 4, mat.plain(palette.stone))
    block(d, a * 0.7, -a * 0.6, 0.012, 0.012, 0, 34, mat.timber())
    block(d, a * 0.55, -a * 0.6, 0.16, 0.008, 33, 1, mat.timber())
    shadow(d, -a * 0.4, -a * 0.25, a * 0.3, a * 0.6, 22)
  },
  mine(d, plan, a) {
    // A steel headframe over the shaft, the winding house, an ore heap and a cart on rails.
    for (const [x, y] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]] as const) block(d, -a * 0.3 + x, -a * 0.3 + y, 0.008, 0.008, 0, 46, mat.plain(palette.workBlue))
    block(d, -a * 0.3, -a * 0.3, 0.07, 0.07, 46, 2, mat.plain(palette.workBlue))
    drum(d, -a * 0.3, -a * 0.3, 0.03, 48, 2, mat.plain(palette.ink), null, 8)
    block(d, a * 0.4, -a * 0.3, a * 0.4, a * 0.3, 0, 16, mat.greyBrick(), null)
    roof(d, a * 0.4, -a * 0.3, a * 0.4, a * 0.3, 16, 8, "u", mat.tile(), 0.04, mat.greyBrick())
    cone(d, -a * 0.2, a * 0.5, 0.16, 0, 10, mat.plain(palette.brickShade), 8)
    crate(d, a * 0.4, a * 0.5)
    shadow(d, -a * 0.3, -a * 0.3, 0.07, 0.07, 46)
  },
  mill(d, plan, a) {
    // 碾米厂: a tall mill house with its elevator tower.
    const b = a * 0.55
    block(d, 0, 0, a * 0.8, b, 0, 26, mat.whitewash(), null)
    roof(d, 0, 0, a * 0.8, b, 26, 12, "u", mat.tile(), 0.04, mat.whitewash())
    block(d, -a * 0.55, -b * 0.4, 0.07, 0.07, 26, 16, mat.whitewash())
    roof(d, -a * 0.55, -b * 0.4, 0.07, 0.07, 42, 4, "u", mat.tile(), 0.02)
    windows(d, "+v", 0, 0, a * 0.8, b, 4, 8, 7, 0.04, palette.timber)
    windows(d, "+v", 0, 0, a * 0.8, b, 4, 18, 6, 0.035, palette.timber)
    bigDoor(d, front(plan.doors), 0, 0, a * 0.8, b, 0, 0.08, 12)
    shadow(d, 0, 0, a * 0.8, b, 34)
    for (let k = 0; k < 2; k++) crate(d, a * 0.8, -b + k * 0.09)
  }
}

/** An open-sided timber shed under a tile roof. */
function shed(d: Drawing, u: number, v: number, a: number, b: number, h: number) {
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) block(d, u + x * a * 0.92, v + y * b * 0.92, 0.012, 0.012, 0, h, mat.timber())
  block(d, u, v - b * 0.9, a, 0.008, 0, h * 0.6, mat.timber(), null)
  roof(d, u, v, a, b, h, 8, "u", mat.tile(), 0.04)
  shadow(d, u, v, a, b, h + 4, 0.7)
}
function awning(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, z: number) {
  const n = wallNormal(wall), len = wallLen(wall, a, b) * 0.8
  const along = n[0] !== 0 ? [0, 1] : [1, 0]
  const c = onWall(wall, u, v, a, b, 0, z, 0.004)
  const p = (s: number, out: number, h: number): Vertex => [c[0] + along[0]! * s * len + n[0] * out, c[1] + along[1]! * s * len + n[1] * out, h]
  for (let k = 0; k < 6; k++) {
    const s0 = -1 + (k * 2) / 6, s1 = s0 + 2 / 6
    face(d, [p(s0, 0, z), p(s1, 0, z), p(s1, 0.09, z - 3), p(s0, 0.09, z - 3)], mat.plain(k % 2 ? palette.lime : palette.workBlue), [n[0], n[1], 1])
  }
}
function redCross(d: Drawing, wall: Wall, u: number, v: number, a: number, b: number, t: number, z: number, r: number) {
  panel(d, wall, u, v, a, b, t, 0.045, z - r * 1.3, z + r * 1.3, mat.plain(palette.lime), 0.012)
  panel(d, wall, u, v, a, b, t, 0.012, z - r, z + r, mat.plain(palette.lacquer), 0.016)
  panel(d, wall, u, v, a, b, t, 0.034, z - r * 0.32, z + r * 0.32, mat.plain(palette.lacquer), 0.016)
}
function fence(d: Drawing, u: number, v: number, a: number, b: number) {
  for (const [x0, y0, x1, y1] of [[-a, -b, a, -b], [-a, b, a, b], [-a, -b, -a, b], [a, -b, a, b]] as const) {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.08))
    for (let k = 0; k <= n; k++) block(d, u + x0 + ((x1 - x0) * k) / n, v + y0 + ((y1 - y0) * k) / n, 0.005, 0.005, 0, 5, mat.timber())
    const mu = u + (x0 + x1) / 2, mv = v + (y0 + y1) / 2
    block(d, mu, mv, Math.max(0.004, Math.abs(x1 - x0) / 2), Math.max(0.004, Math.abs(y1 - y0) / 2), 3.5, 0.8, mat.timber(), null)
  }
}
/** An animal at its real size (see figures.ts), facing +u turned `q` quarters; `phase` 1 grazes. */
export function animal(d: Drawing, u: number, v: number, kind: AnimalKind, q = 0, phase = 0) {
  beast(d, u, v, kind, q, phase)
}
/** A pigsty (猪圈): a low brick pen, 3 m by 2 m, a lean-to over half of it, two pigs. */
function pigsty(d: Drawing, u: number, v: number) {
  const brick = mat.greyBrick()
  for (const y of [-1, 1]) box(d, u, v, 0, y * 1.0, 1.5, 0.06, 0, 0.9, brick)
  for (const x of [-1, 1]) box(d, u, v, x * 1.5, 0, 0.06, 1.0, 0, 0.9, brick)
  box(d, u, v, -0.75, 0, 0.75, 1.05, 1.6, 0.08, mat.thatch())
  for (const y of [-1, 1]) box(d, u, v, -1.45, y * 0.95, 0.05, 0.05, 0, 1.6, mat.timber(), null)
  animal(d, u + 0.6 * C, v - 0.4 * C, "pig", 0, 1)
  animal(d, u + 0.3 * C, v + 0.45 * C, "pig", 2, 0)
}
function rack(d: Drawing, u: number, v: number) {
  for (const y of [-0.08, 0.08]) block(d, u, v + y, 0.006, 0.006, 0, 9, mat.timber())
  block(d, u, v, 0.004, 0.09, 8.5, 0.6, mat.timber(), null)
  for (let k = -2; k <= 2; k++) block(d, u, v + k * 0.03, 0.004, 0.008, 5, 3, mat.plain(palette.brickShade), null)
}
function boat(d: Drawing, u: number, v: number) {
  face(d, [[u - 0.14, v - 0.04, 1], [u + 0.14, v - 0.04, 1], [u + 0.18, v, 3], [u + 0.14, v + 0.04, 1], [u - 0.14, v + 0.04, 1], [u - 0.18, v, 3]], mat.timber(), [0, 0, 1])
  block(d, u, v, 0.14, 0.04, 0, 1, mat.timber(), null)
}
function logs(d: Drawing, u: number, v: number) {
  for (let k = 0; k < 3; k++) block(d, u, v + (k - 1) * 0.04, 0.12, 0.016, (k % 2) * 2.2, 2.2, mat.plain(palette.timber), mat.plain(palette.wheat))
}
function sapling(d: Drawing, u: number, v: number) {
  block(d, u, v, 0.004, 0.004, 0, 3, mat.timber(), null)
  cone(d, u, v, 0.025, 2.5, 5, mat.plain(palette.pine), 5)
}
export function crate(d: Drawing, u: number, v: number) {
  block(d, u, v, 0.035, 0.035, 0, 5, mat.timber())
}
/**
 * A period wheeled tractor (a generic shape at the size of the 东方红-28 class, original geometry): about
 * 3.4 m long and 1.6 m wide, 1.3 m rear wheels and 0.75 m front wheels, the seat over the rear axle, the
 * exhaust stack by the bonnet.
 */
export function tractor(d: Drawing, u: number, v: number) {
  const red = mat.plain(palette.lacquer)
  box(d, u, v, 0.55, 0, 1.0, 0.3, 0.55, 0.75, red)
  box(d, u, v, -0.75, 0, 0.45, 0.35, 0.55, 0.5, red)
  box(d, u, v, -0.85, 0, 0.18, 0.2, 1.05, 0.12, mat.plain(palette.ink))
  box(d, u, v, -0.45, 0, 0.03, 0.03, 1.05, 0.45, mat.plain(palette.ink), null)
  box(d, u, v, -0.4, 0, 0.03, 0.24, 1.48, 0.03, mat.plain(palette.ink), null)
  for (const y of [-1, 1]) {
    wheel(d, u - 0.7 * C, v + y * 0.72 * C, 0.65 * C, palette.ink, palette.lacquer)
    wheel(d, u + 1.15 * C, v + y * 0.62 * C, 0.38 * C, palette.ink, palette.lacquer)
  }
  box(d, u, v, 1.0, 0.18, 0.035, 0.035, 1.3, 0.75, mat.plain(palette.ink), null)
}

// ——— infrastructure (what heavier use keeps adding after the land is full) ——————————

function infrastructure(d: Drawing, plan: BuildingPlan, a: number) {
  const { id } = plan
  if (id === "townhall" && townHints.waterworks > 0) {
    // A water tower by the office, taller with each waterworks.
    const x = -a * 0.75, y = a * 0.7, height = 26 + Math.min(16, townHints.waterworks) * 3
    for (const [dx, dy] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]] as const) block(d, x + dx, y + dy, 0.008, 0.008, 0, height, mat.concrete())
    drum(d, x, y, 0.09, height, 9, mat.concrete(), mat.cement(), 10)
    cone(d, x, y, 0.095, height + 9, 3, mat.plain(palette.concreteShade), 10)
    shadow(d, x, y, 0.06, 0.06, height + 10, 0.8)
    // Saved long-term contributions add pump units even when tower height reaches its cap.
    for (let k = 0; k < Math.min(4, townHints.commitment); k++) {
      const px = -a * 0.6 + k * a * 0.35, py = a * 0.88
      drum(d, px, py, a * 0.06, 0, 4.5, mat.plain(palette.workBlue), mat.concrete(), 8)
      block(d, px, py - a * 0.09, a * 0.018, a * 0.12, 1, 1.4, mat.plain(palette.concreteShade))
    }
  }
  if (townHints.industry > 0 && ["smithy", "sawmill", "weaver", "carpenter", "bakery", "smokehouse"].includes(id)) {
    // Equipment on the roof and in the yard: tanks, a hoist, ducts — more with each step of industry.
    // Rows of tanks along the yard's edge, then a gantry over them: each step of industry adds one.
    for (let k = 0; k < Math.min(12, townHints.industry); k++) {
      const x = -a * 0.75 + (k % 4) * a * 0.5, y = a * 0.86 - Math.floor(k / 4) * 0.075
      drum(d, x, y, 0.032, 0, 8 + (k % 3) * 2, mat.plain(k % 2 ? palette.workBlue : palette.concrete), mat.plain(palette.concreteShade), 8)
    }
    if (townHints.industry >= 6) block(d, 0, a * 0.8, a * 0.9, 0.006, 16, 1.2, mat.plain(palette.workBlue))
    // Every saved commitment level also adds service equipment beyond the tank-row cap.
    for (let k = 0; k < Math.min(4, townHints.commitment); k++) {
      const px = -a * 0.65 + k * a * 0.4
      block(d, px, -a * 0.9, a * 0.12, a * 0.05, 0, 4, mat.plain(palette.workBlue))
      block(d, px, -a * 0.96, a * 0.075, a * 0.008, 2.8, 0.6, mat.plain(palette.concrete))
    }
  }
}

/** A building's tallest point for its marker. */
export const buildingTop = (id: KindId, level = 0) => buildingHeight(id, level) + 16
export const homeHalf = (tier: Tier) => (home.half + (tier >= 2 ? 1 : 0)) * U
export { lit, PATTERN }
