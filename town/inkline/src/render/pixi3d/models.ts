import { dressedIn, homeMaterial, materialOf, townHints, treeHints } from "./assets/period.ts" // AG change
import { periodBuilding } from "./assets/period-civic.ts" // AG change
import { periodHouse, periodHouseSize } from "./assets/period-pieces.ts" // AG change
import type { TreeType } from "./assets/land.ts" // AG change
import { buildStages, homeVariant } from "../art.ts"
import { makeBuilding, buildingDimensions, type BuildingOptions } from "./assets/buildings.ts"
import { house } from "./assets/homes.ts"
import { Drawing, palette, square, type InkAsset, type Vertex, type Side } from "./assets/primitives.ts"
import { hash } from "./assets/land.ts"
import { kinds, home, type GroundId, type KindId, type PropId, type Tier } from "../../game/content/index.ts"
import { GRID, U, type Point } from "../../game/world/iso.ts"
import { key, cellOf, DIRS } from "../../game/world/grid.ts"
import type { OverlayCell, Preview } from "../../view/contracts.ts"
import { withAppearance, type Appearance } from "./assets/appearance.ts"
import { parkAsset, setts } from "./assets/town-props.ts"
import { isWorkshop, workshopConstruction } from "./assets/workshops.ts"
import { isTradeYard, tradeConstruction } from "./assets/trades.ts"
import { serviceBuilding, upgradeHeights, type ServiceKind } from "./assets/service-upgrades.ts"
import { dressedBuilding, dressedTop, isDressed, scaffoldAsset } from "./assets/upgrade-dress.ts"
import { carpenterConstruction } from "./assets/carpenter.ts"
import { civicEave } from "./assets/civic.ts"
export { scaffoldAsset }

export type DoorSet = Record<Side, boolean>
export const noDoors: DoorSet = { right: false, left: false, backRight: false, backLeft: false }
export const doorKey = (doors: DoorSet) => Object.values(doors).map(Boolean).map(Number).join("")

export function plateAsset(size: number, build = 1) {
  const d = new Drawing("plate", "Plate", ""),
    stage = buildStages(build),
    a = (size * 8 - 1) * U
  if (stage.walls > 0) d.face(square(0, 0, a, -0.15), palette.plate, 0)
  d.line([...square(0, 0, a, -0.13), [-a, -a, -0.13]], 1.5, palette.ink, stage.plate)
  return d.asset
}
export function constructionAsset(size: number, half: number, height: number, build: number, share: number | null) {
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
  if (stage.walls > 0) d.box(0, 0, a, a, 0, Math.max(2, Math.round(height * stage.walls)))
  return d.asset
}
/** The height a building of a kind is drawn to its eaves at its level of upgrades (see `upgradeHeights`). */
export const buildingHeight = (id: KindId, level = 0) =>
  level > 0 && id === "townhall" ? civicEave(level) : level > 0 && isUpgradable(id) ? upgradeHeights[id].eave : buildingDimensions(id).height
/** The highest point of a kind's finished model at a level, measured from what is drawn (once each). */
const drawnTops = new Map<string, number>()
const drawnTop = (id: KindId, level: number): number => {
  const k = `${id}/${level}`
  let top = drawnTops.get(k)
  if (top === undefined) {
    const asset = buildingAsset(id, 1, null, { right: true, left: true, backRight: true, backLeft: true }, 0, {}, level)
    top = 0
    for (const shape of [...asset.faces, ...asset.strokes]) for (const p of shape.points) top = Math.max(top, p[2])
    drawnTops.set(k, top)
  }
  return top
}
/** Its highest point, for the marker over it: never below what is drawn, chimney and all. */
export const buildingTop = (id: KindId, level = 0) =>
  Math.max(
    drawnTop(id, level),
    level > 0 && isUpgradable(id) ? upgradeHeights[id].top : level > 0 && isDressed(id) ? Math.max(buildingDimensions(id).top, dressedTop(id, level, buildingDimensions(id).height)) : buildingDimensions(id).top
  )
const isUpgradable = (id: KindId): id is ServiceKind => id === "market" || id === "chapel"

export function buildingAsset(id: KindId, build: number, share: number | null, doors: DoorSet, open: number, appearance: Appearance = {}, level = 0) {
  // AG change: built in its period material (period.ts).
  return dressedIn(materialOf(id), () => periodBuildingAsset(id, build, share, doors, open, appearance, level))
}
/** AG change: in a city, these workshops have a tall brick chimney (a factory's). */
const FACTORIES: ReadonlySet<KindId> = new Set<KindId>(["smithy", "weaver", "sawmill", "carpenter", "bakery"])
function withChimney(asset: InkAsset, corner: number): InkAsset {
  const d = new Drawing("chimney", "Chimney", "")
  d.cylinder(-corner, -corner, 1.5 * U, 0, 70, palette.brick, palette.brickTop, 1, 16)
  d.cylinder(-corner, -corner, 1.75 * U, 66, 4, palette.brickShade, palette.brickTop, 0.8, 16)
  return { ...asset, id: `${asset.id}-chimney`, faces: [...asset.faces, ...d.asset.faces], strokes: [...asset.strokes, ...d.asset.strokes] }
}
function periodBuildingAsset(id: KindId, build: number, share: number | null, doors: DoorSet, open: number, appearance: Appearance = {}, level = 0, plain = false): InkAsset {
  const upgraded = level > 0
  const kind = kinds[id],
    stage = buildStages(build)
  if (build < 0.78) return isWorkshop(id)
    ? workshopConstruction(id, build, share, doors)
    : isTradeYard(id) ? tradeConstruction(id, build, share, doors)
    : id === "carpenter" ? carpenterConstruction(build, share, doors)
    : constructionAsset(kind.size, buildingDimensions(id).half / U, buildingDimensions(id).height, build, share)
  // AG change: the period's own set pieces (period-civic.ts) for the seat, the 礼堂, the 碾坊, the 粮站
  // and the 供销社, at every level.
  const period = build >= 0.78 ? periodBuilding(id, level, { doors, fit: stage.fit, city: townHints.city }) : null
  if (!plain && !period && build >= 1 && townHints.city && FACTORIES.has(id)) {
    const own: InkAsset = periodBuildingAsset(id, build, share, doors, open, appearance, level, true)
    return withChimney(own, (kind.size * 8 - 3) * U)
  }
  if (period) return build >= 1 ? withAppearance(period, buildingDimensions(id).half, buildingHeight(id, level), appearance) : period
  // Completed upgrades use their final model; works are drawn separately.
  if (upgraded && isUpgradable(id)) return withAppearance(serviceBuilding(id, 2, { plate: false, doors }), kind.half * U, buildingHeight(id, level), appearance)
  const dimensions = buildingDimensions(id)
  const own = makeBuilding(id, { doors, open, fit: stage.fit, plate: false, motion: false } satisfies BuildingOptions)
  // Any other upgrade is the building's own model with what the upgrade adds drawn on (see `upgrade-dress.ts`).
  const asset = upgraded && isDressed(id) && build >= 1 ? dressedBuilding(id, level, own, dimensions.height, doors) : own
  return build >= 1 ? withAppearance(asset, dimensions.half, buildingHeight(id, level), appearance) : asset
}
export function homeAsset(tier: Tier, n: number, build: number, share: number | null, doors: DoorSet, appearance: Appearance = {}) {
  // AG change: earth, then brick (period.ts).
  return dressedIn(homeMaterial(tier), () => periodHomeAsset(tier, n, build, share, doors, appearance))
}
function periodHomeAsset(tier: Tier, n: number, build: number, share: number | null, doors: DoorSet, appearance: Appearance = {}) {
  if (build < 0.78) return constructionAsset(1, home.half + (tier >= 2 ? 1 : 0), home.tiers[tier].height, build, share)
  // AG change: the period's homes (period-pieces.ts): low and wide, facing the lane.
  const asset = periodHouse(tier, n, { doors, fit: buildStages(build).fit, city: townHints.city })
  const size = periodHouseSize(tier, townHints.city)
  return build >= 1 ? withAppearance(asset, size.half, size.height, appearance, true) : asset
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
      d.face(
        [
          [x, y, -0.3],
          [x + 1, y, -0.3],
          [x + 1, y + 1, -0.3],
          [x, y + 1, -0.3]
        ],
        frost ? palette.landFrost : palette.land, // AG change: from the shared palette
        0
      )
      // Windblown flecks complement the material snow on roofs.
      if (frost && hash(x * 7 + 3, y * 5 + 1) < 0.18) {
        const u = x + 0.2 + hash(x, y * 3) * 0.6,
          v = y + 0.2 + hash(y, x * 3) * 0.6
        d.line([[u - 0.05, v, -0.26], [u + 0.05, v, -0.26]], 1, palette.frostFleck) // AG change: from the shared palette
      }
      if (land(x + 1, y))
        d.line(
          [
            [x + 1, y, -0.27],
            [x + 1, y + 1, -0.27]
          ],
          1,
          palette.landLine // AG change: from the shared palette
        )
      if (land(x, y + 1))
        d.line(
          [
            [x, y + 1, -0.27],
            [x + 1, y + 1, -0.27]
          ],
          1,
          palette.landLine // AG change: from the shared palette
        )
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
        d.line(edge, 1.5, palette.ink, 0.75)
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
    d.face(square(x, y, half, z), color, 0)
    for (const { x: dx, y: dy } of DIRS) {
      const q = (along: number, across: number, height = z + 0.02): Vertex => [
        x + dx * along - dy * across,
        y + dy * along + dx * across,
        height
      ]
      if (roads.has(key(cell.x + dx, cell.y + dy))) {
        d.face([q(half, -half, z), q(0.5, -half, z), q(0.5, half, z), q(half, half, z)], color, 0)
        if (stone) {
          // Complete the short joining strip as a pair of stone kerbs.
          const center = q((half + 0.5) / 2, 0, z + 0.015)
          d.box(center[0], center[1], dx ? 0.0575 : half - 0.005, dy ? 0.0575 : half - 0.005, center[2], 0.22, palette.kerb, palette.kerbLeft, palette.kerbRight, 0.5, palette.kerbLine) // AG change
        }
        d.line([q(half, -half), q(0.5, -half)], 1.5)
        d.line([q(half, half), q(0.5, half)], 1.5)
        // AG change: a power line along a straight road (on its left kerb), with a pole now and then.
        const straight = roads.has(key(cell.x - dx, cell.y - dy)) && !roads.has(key(cell.x - dy, cell.y + dx)) && !roads.has(key(cell.x + dy, cell.y - dx))
        if (straight && !preview && (dx === 1 || dy === 1)) {
          d.line([q(-0.5, 0.47, 23), q(0.5, 0.47, 23)], 0.5, palette.ink, 0.75)
          d.line([q(-0.5, 0.41, 23), q(0.5, 0.41, 23)], 0.5, palette.ink, 0.75)
          if (hash(cell.x * 3 + 1, cell.y * 5 + 2) < 0.34) {
            const at = q(0, 0.44, 0)
            d.box(at[0], at[1], 0.018, 0.018, 0, 25, palette.brickTop, palette.adobeShade, palette.adobe, 0.6)
            const arm = (dx ? [0.018, 0.075] : [0.075, 0.018]) as [number, number]
            d.box(at[0], at[1], dx ? arm[1] : arm[0], dx ? arm[0] : arm[1], 22.5, 0.6, palette.adobeShade, palette.adobeShade, palette.adobe, 0.4)
          }
        }
        d.line([q(0.0625, 0), q(0.1875, 0)], 1, palette.marking) // AG change: from the shared palette
        d.line([q(0.3125, 0), q(0.4375, 0)], 1, palette.marking)
      } else d.line([q(half, -half), q(half, half)], 1.5)
    }
  }
  for (const k of water) {
    const { x, y } = cellOf(k),
      near = DIRS.every((v) => water.has(key(x + v.x, y + v.y)))
    d.face(
      [
        [x, y, -0.22],
        [x + 1, y, -0.22],
        [x + 1, y + 1, -0.22],
        [x, y + 1, -0.22]
      ],
      near ? palette.waterDeep : palette.water, // AG change: from the shared palette
      0
    )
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
      d.line(edge, 1.5, 0x9fb3b0, 0.7)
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
        0x9fb3b0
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
