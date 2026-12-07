import { renewalBuilding, renewalHome, renewalBuildingHeight, renewalHomeHeight } from "./assets/renewal.ts" // AG change
import { townHints, treeHints } from "./assets/period.ts" // AG change
import type { TreeType } from "./assets/land.ts" // AG change
import { buildStages, homeVariant } from "../art.ts"
import { buildingDimensions } from "./assets/buildings.ts"
import { Drawing, palette, square, type InkAsset, type Vertex, type Side } from "./assets/primitives.ts"
import { hash } from "./assets/land.ts"
import { kinds, home, type GroundId, type KindId, type PropId, type Tier } from "../../game/content/index.ts"
import { GRID, U, type Point } from "../../game/world/iso.ts"
import { key, cellOf, DIRS } from "../../game/world/grid.ts"
import type { OverlayCell, Preview } from "../../view/contracts.ts"
import { withAppearance, type Appearance } from "./assets/appearance.ts"
import { parkAsset, setts } from "./assets/town-props.ts"
import { upgradeHeights, type ServiceKind } from "./assets/service-upgrades.ts"
import { dressedTop, isDressed, scaffoldAsset } from "./assets/upgrade-dress.ts"
import { civicEave } from "./assets/civic.ts"
import { siteAsset } from "./assets/commune-life.ts" // AG change: pixel-art building sites
import { PATTERN } from "./pixel-style.ts" // AG change: the ground's pixel-art surfaces
export { scaffoldAsset }

export type DoorSet = Record<Side, boolean>
export const noDoors: DoorSet = { right: false, left: false, backRight: false, backLeft: false }
export const doorKey = (doors: DoorSet) => Object.values(doors).map(Boolean).map(Number).join("")

export function plateAsset(size: number, build = 1) {
  const d = new Drawing("plate", "Plate", ""),
    stage = buildStages(build),
    a = (size * 8 - 1) * U
  // AG change: a plot is packed earth under the yard the building draws; no ink around it.
  if (stage.walls > 0) d.asset.faces.push({ points: square(0, 0, a, -0.15), color: palette.plate, pattern: PATTERN.lane })
  return d.asset
}
export function constructionAsset(size: number, half: number, height: number, build: number, share: number | null): InkAsset {
  // AG change: a pixel-art building site (commune-life.ts).
  return siteAsset(size, half, height, build, share)
}
export function earlierConstructionAsset(size: number, half: number, height: number, build: number, share: number | null) {
  const d = new Drawing("construction", "Construction", ""),
    stage = buildStages(build),
    a = half * U
  if (share !== null) {
    const s = (size * 8 - 2) * U
    for (const [u, v] of square(0, 0, s))
      d.line(
        [
          [u, v, 0],
          [u, v, 7]
        ],
        1.5
      )
    d.line([...square(0, 0, s, 6), [-s, -s, 6]], 1, palette.ink, 0.45)
    const spots = [
      [s - 3 * U, s - 3 * U, 0],
      [s - 3 * U, s - 8 * U, 0],
      [s - 3 * U, s - 5.5 * U, 5]
    ]
    for (let i = 0; i < Math.ceil(share * 3); i++) {
      const [u, v, z] = spots[i]!
      d.crate(u!, v!, z!, 0x8f9891, 2 * U, 5)
    }
  }
  if (stage.frame > 0 && stage.walls < 1) {
    const top = Math.round(height * stage.frame)
    d.line([...square(0, 0, a, top), [-a, -a, top]], 1)
    for (const [u, v] of square(0, 0, a))
      d.line(
        [
          [u, v, 0],
          [u, v, top]
        ],
        1
      )
  }
  if (stage.walls > 0) {
    const H = Math.max(2, Math.round(height * stage.walls))
    d.box(0, 0, a, a, 0, H, palette.brickTop, palette.brick, palette.brickShade, .6)
    for (let z = 4; z < H; z += 5) d.line([[-a,a,z],[a,a,z],[a,-a,z]], .5, palette.brickShade)
  }
  // Tied bamboo frames and stacked bricks make each stage visibly advance.
  if (build > .12 && build < .78) for (const x of [-a-.03,a+.03]) {
    d.line([[x,-a,0],[x,-a,height*.85],[x,a,height*.85],[x,a,0]], 1, palette.adobeShade)
    d.line([[x,-a,0],[x,a,height*.85],[x,-a,height*.85],[x,a,0]], .75, palette.adobeShade)
  }
  return d.asset
}
/** The height a building of a kind is drawn to its eaves at its level of upgrades (see `upgradeHeights`). */
export const buildingHeight = renewalBuildingHeight
/** The highest point of a kind's finished model at a level, measured from what is drawn (once each). */
const drawnTops = new Map<string, number>()
const drawnTop = (id: KindId, level: number, variant = 0.5): number => {
  const k = `${id}/${level}/${variant}/${townHints.development}/${townHints.city}/${townHints.waterworks}/${townHints.power}/${townHints.industry}/${townHints.commitment}`
  let top = drawnTops.get(k)
  if (top === undefined) {
    const asset = buildingAsset(id, 1, null, { right: true, left: true, backRight: true, backLeft: true }, 0, {}, level, variant)
    top = 0
    for (const shape of [...asset.faces, ...asset.strokes]) for (const p of shape.points) top = Math.max(top, p[2])
    drawnTops.set(k, top)
  }
  return top
}
/** Its highest point, for the marker over it: never below what is drawn, chimney and all. */
export const buildingTop = (id: KindId, level = 0, variant = 0.5) =>
  Math.max(
    drawnTop(id, level, variant),
    level > 0 && isUpgradable(id) ? upgradeHeights[id].top : level > 0 && isDressed(id) ? Math.max(buildingDimensions(id).top, dressedTop(id, level, buildingDimensions(id).height)) : buildingDimensions(id).top
  )
const isUpgradable = (id: KindId): id is ServiceKind => id === "market" || id === "chapel"

// AG change (pixel art, 7 December 2026): the commune families draw their own materials, so no period repaint.
export function buildingAsset(id: KindId, build: number, share: number | null, doors: DoorSet, open: number, appearance: Appearance = {}, level = 0, variant = 0.5): InkAsset {
  const dimensions = buildingDimensions(id)
  if (build < 0.78) return constructionAsset(kinds[id].size, kinds[id].half, buildingHeight(id, level, variant), build, share)
  const asset = renewalBuilding(id, level, doors, buildStages(build).fit, variant)
  void open
  return build >= 1 ? withAppearance(asset, dimensions.half, buildingHeight(id, level, variant), appearance) : asset
}
export function homeAsset(tier: Tier, n: number, build: number, share: number | null, doors: DoorSet, appearance: Appearance = {}): InkAsset {
  if (build < 0.78) return constructionAsset(1, home.half + (tier >= 2 ? 1 : 0), renewalHomeHeight(tier, n), build, share)
  const asset = renewalHome(tier, n, doors, buildStages(build).fit)
  return build >= 1 ? withAppearance(asset, (home.half + (tier >= 2 ? 1 : 0)) * U, renewalHomeHeight(tier, n), appearance, true) : asset
}
export function homeKey(n: number) {
  return JSON.stringify(homeVariant(n))
}

/** A finite set of seeded tree variants retains palette, shape and size
 * variation while letting a forest share geometry and GPU instances. */
const treeSeeds = new Map<string, Point>()
/** AG change: the period's trees: willows by water, then poplars (白杨) above all, bamboo, pines and broadleaves. */
export const periodTree = (h: number, wet: boolean): TreeType =>
  wet ? "willow" : townHints.city ? (h < 0.1 ? "fir" : h < 0.42 ? "poplar" : h < 0.52 ? "bamboo" : "broadleaf") : h < 0.15 ? "fir" : h < 0.62 ? "poplar" : h < 0.8 ? "bamboo" : "broadleaf"
export function treeVariant(x: number, y: number) {
  const h = hash(x, y),
    h2 = hash(y * 3 + 17, x * 5 + 7),
    type: TreeType = periodTree(h, treeHints.nearWater(x, y)),
    lobes = h > 0.6,
    paletteIndex = type === "fir" ? Number(hash(x * 11 + 101, y * 13 + 3) >= 0.5) : Math.floor(h2 * 97) % 5,
    size = Math.floor(h2 * 2)
  const id = `${type}/${type === "broadleaf" ? Number(lobes) : 0}/${paletteIndex}/${size}`
  let seed = treeSeeds.get(id)
  if (!seed) {
    for (let i = 0; i < 20000; i++) {
      const sx = i * 3,
        sy = i * 7,
        sh = hash(sx, sy),
        sh2 = hash(sy * 3 + 17, sx * 5 + 7),
        st = periodTree(sh, type === "willow")
      if (
        st === type &&
        (type !== "broadleaf" || sh > 0.6 === lobes) &&
        (type === "fir" ? Number(hash(sx * 11 + 101, sy * 13 + 3) >= 0.5) : Math.floor(sh2 * 97) % 5) === paletteIndex &&
        Math.floor(sh2 * 2) === size
      ) {
        seed = { x: sx, y: sy }
        break
      }
    }
    seed ??= { x, y }
    treeSeeds.set(id, seed)
  }
  const sh2 = hash(seed.y * 3 + 17, seed.x * 5 + 7),
    sh3 = hash(seed.x * 11 + 101, seed.y * 13 + 3),
    scale = (0.85 + h2 * 0.3) / (0.85 + sh2 * 0.3),
    dx = Math.round((hash(x * 11 + 101, y * 13 + 3) - 0.5) * 12) - Math.round((sh3 - 0.5) * 12) * scale,
    dy = Math.round((h2 - 0.5) * 5) - Math.round((sh2 - 0.5) * 5) * scale
  return { id, type, seed, scale, offset: [dx / 64 + dy / 32, -dx / 64 + dy / 32, 0] as Vertex }
}

export function landAsset(mask: string, frost = false) {
  const d = new Drawing("land", "Land", ""),
    land = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID && mask[key(x, y)] === "1"
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      if (!land(x, y)) continue
      // AG change: grass (or frost) in pixel art; no grid of cells drawn on it.
      d.asset.faces.push({ points: [[x, y, -0.3], [x + 1, y, -0.3], [x + 1, y + 1, -0.3], [x, y + 1, -0.3]], color: frost ? palette.landFrost : palette.land, pattern: frost ? PATTERN.none : PATTERN.grass })
      // Windblown flecks complement the material snow on roofs.
      if (frost && hash(x * 7 + 3, y * 5 + 1) < 0.18) {
        const u = x + 0.2 + hash(x, y * 3) * 0.6,
          v = y + 0.2 + hash(y, x * 3) * 0.6
        d.line([[u - 0.05, v, -0.26], [u + 0.05, v, -0.26]], 1, palette.frostFleck) // AG change: from the shared palette
      }

      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1]
      ]) {
        if (land(x + dx!, y + dy!)) continue
        const edge: Vertex[] =
          dx === 1
            ? [
                [x + 1, y, -0.25],
                [x + 1, y + 1, -0.25]
              ]
            : dx === -1
              ? [
                  [x, y, -0.25],
                  [x, y + 1, -0.25]
                ]
              : dy === 1
                ? [
                    [x, y + 1, -0.25],
                    [x + 1, y + 1, -0.25]
                  ]
                : [
                    [x, y, -0.25],
                    [x + 1, y, -0.25]
                  ]
        // AG change: the coast is outlined by the pixel pass (a depth step to the sea); no ink line.
        void edge
      }
    }
  return d.asset
}
export function groundAsset(roads: ReadonlySet<number>, water: ReadonlySet<number>, preview = false, paved: ReadonlySet<number> = new Set()) {
  const d = new Drawing("ground", "Ground", ""),
    z = preview ? 0.16 : -0.14
  for (const k of roads) {
    const cell = cellOf(k),
      x = cell.x + 0.5,
      y = cell.y + 0.5,
      half = 0.375,
      stone = paved.has(k),
      // AG change: road and paving tones from the shared palette.
      color = stone ? (hash(cell.x, cell.y) < 0.25 ? palette.stoneWorn : palette.stone) : hash(cell.x, cell.y) < 0.25 ? palette.roadWorn : palette.road
    if (stone) setts(d, x, y, half, z + 0.015)
    d.asset.faces.push({ points: square(x, y, half, z), color, pattern: stone ? PATTERN.paving : PATTERN.lane }) // AG change: a lane's pixel surface
    for (const { x: dx, y: dy } of DIRS) {
      const q = (along: number, across: number, height = z + 0.02): Vertex => [
        x + dx * along - dy * across,
        y + dy * along + dx * across,
        height
      ]
      if (roads.has(key(cell.x + dx, cell.y + dy))) {
        d.asset.faces.push({ points: [q(half, -half, z), q(0.5, -half, z), q(0.5, half, z), q(half, half, z)], color, pattern: stone ? PATTERN.paving : PATTERN.lane })
        if (stone) {
          // Complete the short joining strip as a pair of stone kerbs.
          const center = q((half + 0.5) / 2, 0, z + 0.015)
          d.box(center[0], center[1], dx ? 0.0575 : half - 0.005, dy ? 0.0575 : half - 0.005, center[2], 0.22, palette.kerb, palette.kerbLeft, palette.kerbRight, 0.5, palette.kerbLine) // AG change
        }
        d.line([q(half, -half), q(0.5, -half)], 1.5, palette.kerbLine, 0.45)
        d.line([q(half, half), q(0.5, half)], 1.5, palette.kerbLine, 0.45)
        // AG change: a power line along a straight road (on its left kerb), with a pole now and then.
        const straight = roads.has(key(cell.x - dx, cell.y - dy)) && !roads.has(key(cell.x - dy, cell.y + dx)) && !roads.has(key(cell.x + dy, cell.y - dx))
        if (straight && !preview && townHints.power > 0 && (dx === 1 || dy === 1)) {
          d.line([q(-0.5, 0.47, 23), q(0.5, 0.47, 23)], 0.5, palette.ink, 0.75)
          d.line([q(-0.5, 0.41, 23), q(0.5, 0.41, 23)], 0.5, palette.ink, 0.75)
          if (hash(cell.x * 3 + 1, cell.y * 5 + 2) < 0.34) {
            const at = q(0, 0.44, 0)
            d.box(at[0], at[1], 0.018, 0.018, 0, 25, palette.brickTop, palette.adobeShade, palette.adobe, 0.6)
            const arm = (dx ? [0.018, 0.075] : [0.075, 0.018]) as [number, number]
            d.box(at[0], at[1], dx ? arm[1] : arm[0], dx ? arm[0] : arm[1], 22.5, 0.6, palette.adobeShade, palette.adobeShade, palette.adobe, 0.4)
          }
        }
        // Packed-earth lanes gain lined drainage, then power, as usage builds infrastructure.
        if (!preview && townHints.waterworks > 0) {
          // AG change: a lined drain along the lane, in pixel art: a kerb of brick and a strip of water.
          d.asset.faces.push({ points: [q(-0.5, -0.47, z + 0.03), q(0.5, -0.47, z + 0.03), q(0.5, -0.445, z + 0.03), q(-0.5, -0.445, z + 0.03)], color: palette.waterDeep, pattern: PATTERN.water })
          d.asset.faces.push({ points: [q(-0.5, -0.445, z + 0.04), q(0.5, -0.445, z + 0.04), q(0.5, -0.435, z + 0.04), q(-0.5, -0.435, z + 0.04)], color: palette.kerb })
        }
      } else d.line([q(half, -half), q(half, half)], 1.5, palette.kerbLine, 0.45)
    }
  }
  for (const k of water) {
    const { x, y } = cellOf(k),
      near = DIRS.every((v) => water.has(key(x + v.x, y + v.y)))
    // AG change: water with its pixel glints.
    d.asset.faces.push({ points: [[x, y, -0.22], [x + 1, y, -0.22], [x + 1, y + 1, -0.22], [x, y + 1, -0.22]], color: near ? palette.waterDeep : palette.water, pattern: PATTERN.water })
    for (const { x: dx, y: dy } of DIRS) {
      if (water.has(key(x + dx, y + dy))) continue
      const edge: Vertex[] =
        dx === 1
          ? [
              [x + 1, y, -0.18],
              [x + 1, y + 1, -0.18]
            ]
          : dx === -1
            ? [
                [x, y, -0.18],
                [x, y + 1, -0.18]
              ]
            : dy === 1
              ? [
                  [x, y + 1, -0.18],
                  [x + 1, y + 1, -0.18]
                ]
              : [
                  [x, y, -0.18],
                  [x + 1, y, -0.18]
                ]
      d.line(edge, 1.5, palette.waterDeep, 0.8)
    }
    if (hash(x, y) < 0.34) {
      const u = x + 0.3 + hash(x + 7, y * 3) * 0.4,
        v = y + 0.3 + hash(y + 5, x * 7) * 0.4
      d.line(
        [
          [-6, 0],
          [-3, -2],
          [0, 0],
          [3, -2],
          [6, 0]
        ].map(([sx, sy]): Vertex => [u + sx! / 64 + sy! / 32, v - sx! / 64 + sy! / 32, -0.16]),
        1,
        palette.marking,
        0.5
      )
    }
    if (hash(y * 13 + 1, x * 31 + 7) < 0.08) {
      const u = x + 0.5,
        v = y + 0.5
      d.line(
        [
          [u - 0.04, v + 0.04, -0.16],
          [u + 0.04, v - 0.04, -0.16]
        ],
        1,
        0xffffff,
        0.9
      )
    }
  }
  return d.asset
}
export function previewAsset(preview: Preview, time: number) {
  const d = new Drawing("preview", "Preview", "")
  // The roads a thing being placed would reach: a faint wash along them.
  for (const c of preview.range) d.face(square(c.x + 0.5, c.y + 0.5, 0.5, 0.11), 0x3d6db5, 0, palette.ink, 0.24)
  for (const { x, y, size, look } of preview.plots) {
    const color = look === "blocked" ? 0xc4523f : look === "picked" ? 0x3d6db5 : palette.ink,
      half = size / 2,
      u = x + half,
      v = y + half,
      ring = square(u, v, half, 0.13)
    const bold = look === "picked" || look === "blocked"
    d.face(ring, color, 0, palette.ink, bold ? 0.07 : look === "hover" ? 0.04 : 0.03)
    d.line([...ring, ring[0]!], bold ? 1.5 : 1, color, bold ? 0.85 : look === "hover" ? 0.35 : 0.45)
    if (bold) {
      const reach = (4 + Math.sin(time * 4)) * U
      for (const [a, b] of ring) {
        const dx = Math.sign(a - u),
          dy = Math.sign(b - v)
        d.line(
          [
            [a - dx * reach, b, 0.15],
            [a + dx * U, b, 0.15],
            [a, b + dy * U, 0.15],
            [a, b - dy * reach, 0.15]
          ],
          1.5,
          color,
          0.9
        )
      }
    }
  }
  return d.asset
}
export const quantizeBuild = (build: number) => Math.min(1, Math.round(build * 32) / 32)

/** A footprint washed in a colour, for a map view. */
export function overlayAsset(cells: ReadonlyArray<OverlayCell>) {
  const d = new Drawing("overlay", "Map view", "")
  for (const c of cells) {
    const half = c.size / 2,
      ring = square(c.x + half, c.y + half, half - 0.03, 0.12)
    d.face(ring, c.color, 0, palette.ink, c.alpha)
    if (c.ring) d.line([...ring, ring[0]!], 1.5, c.color, 0.95)
  }
  return d.asset
}

/** What a panel or menu pictures: a kind at a level of upgrades, a home's tier, or a piece of park. */
export type Pictured = KindId | Tier | `park:${GroundId | PropId}`
/** The ground a furnishing is pictured on: a lamp along a walk, a fountain or a statue on a paved square. */
const furnishingGround: Readonly<Record<PropId, GroundId>> = { lamp: "path", fountain: "square", statue: "square" }
/**
 * The model a picture shows: the very one the map draws, built finished, through the same functions as the
 * views (`buildingAsset`, `homeAsset`, `parkAsset`), so a picture can never fall behind its model.
 */
export function pictureAsset(what: Pictured, level = 0): InkAsset {
  if (what === 1 || what === 2 || what === 3) return homeAsset(what, 0, 1, null, { ...noDoors, right: true })
  if (typeof what === "string" && what.startsWith("park:")) {
    const piece = what.slice(5) as GroundId | PropId
    const ground = piece in furnishingGround ? furnishingGround[piece as PropId] : (piece as GroundId)
    const prop = piece in furnishingGround ? (piece as PropId) : "none"
    return parkAsset(new Map([[key(0, 0), { x: 0, y: 0, ground, prop }]]))
  }
  return buildingAsset(what as KindId, 1, null, { ...noDoors, right: true, left: true }, 0, {}, level)
}
