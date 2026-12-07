/**
 * AG change (not upstream): the town's people and the things around them, in the pixel-art kit: commune
 * members with their tools and loads, the carts that become walking tractors and trucks as a town
 * earns its development, crews at work in the yards, trees, crops, stone, ruins and building sites.
 * Original AG artwork; period vehicles are generic shapes, not any maker's design.
 *
 * A figure faces +u (its view turns it along its way). People, animals and vehicles are measured in
 * `figures.ts`: a man stands 1.64 m (6.6 pixel-height units against a 12-unit storey), so a street seen
 * whole shows people as specks and a street seen close shows their caps and tools.
 */
import type { GoodId, KindId } from "../../../game/content/index.ts"
import type { CartLook, Load, PersonDress } from "../../art.ts"
import { Drawing, palette, type InkAsset, type Vertex } from "./primitives.ts"
import { block, cone, drum, face, lit, mat, mixTone, roof, shadow, wheel, type Mat } from "./commune-kit.ts"
import { box, C, can, person, Z, type Arms, type Rig } from "./figures.ts"
import { townHints, seasonHint } from "./period.ts"
import type { TreeType } from "./land.ts"

const plain = mat.plain
/** Trousers, hair, tyres. */
const dark = () => mixTone(palette.ink, 1.6)

/**
 * A commune member at the town's measured scale (see `figures.ts`): 1.64 m for a man, 1.53 m for a woman
 * (`long`), six heads tall, with a cap, a straw hat, a headscarf, a white cap or braids. Returns where its
 * hands, shoulders and crown are.
 */
export function figure(d: Drawing, u: number, v: number, dress: { coat: number; hat: PersonDress["hat"]; skin?: number; long?: boolean }, phase = 0, arms: Arms = "swing", seat = 0): Rig {
  return person(d, u, v, dress, phase, arms, seat)
}

/** The goods' own look in a load: logs, planks, stone, ore, tools, fish, grain, rice sacks, buns, wool, cloth, furniture. */
export function goods(d: Drawing, good: GoodId, u: number, v: number, z: number, count: number) {
  const n = Math.max(1, Math.min(4, count))
  for (let i = 0; i < n; i++) {
    const x = u + ((i % 2) - 0.5) * 0.04, y = v + (Math.floor(i / 2) - 0.5) * 0.035 * (n > 2 ? 1 : 0), zz = z + (n > 2 && i >= 2 ? 0 : 0)
    switch (good) {
      case "wood": block(d, x, y, 0.03, 0.009, zz, 1.8, plain(palette.timber), plain(palette.wheat)); break
      case "planks": block(d, x, y, 0.034, 0.012, zz, 1, plain(palette.adobe)); break
      case "stone": block(d, x, y, 0.014, 0.014, zz, 2.2, plain(palette.brickTop)); break
      case "ore": block(d, x, y, 0.013, 0.013, zz, 2, plain(mixTone(palette.workBlue, 0.6))); break
      case "tools": block(d, x, y, 0.02, 0.005, zz, 1, plain(palette.timber)); block(d, x + 0.018, y, 0.005, 0.01, zz + 1, 1, plain(palette.concreteShade)); break
      case "fish": case "smoked": block(d, x, y, 0.02, 0.008, zz, 1.2, plain(good === "fish" ? 0x9db6c6 : palette.redBrickShade)); break
      case "wheat": cone(d, x, y, 0.014, zz, 3.6, plain(palette.wheat), 5); break
      case "flour": block(d, x, y, 0.016, 0.013, zz, 2.6, plain(palette.lime)); break
      case "bread": drum(d, x, y, 0.011, zz, 1.4, plain(0xe8d3a6), plain(0xf3e3bd), 6); break
      case "wool": drum(d, x, y, 0.014, zz, 2, plain(palette.lime), plain(0xffffff), 6); break
      case "cloth": block(d, x, y, 0.024, 0.009, zz, 1.4, plain(palette.workBlue)); break
      case "furniture": block(d, x, y, 0.018, 0.016, zz, 3, plain(palette.timber)); break
    }
  }
}

/**
 * A commune member out on an errand, facing +u, in stride `phase`, at real sizes: a carrier pulling a
 * 板车 (a 2 m handcart) or pushing a 独轮车 (a barrow), a walking tractor and trailer in a developed town, a
 * 解放-type lorry in a city; a market walker with a 扁担 (a carrying pole, baskets fore and aft); a
 * service member with what the service needs.
 */
export function walkerAsset(id: string, title: string, dress: PersonDress, load: Load, cart: CartLook | null, phase: number): InkAsset {
  const d = new Drawing(id, title, "AG commune member in pixel art: work jacket, cap or straw hat, and what the errand needs.")
  d.asset.category = cart ? "cargo" : "people"
  d.asset.reference = { type: "walker", dress, load, cart, phase }
  d.asset.footprint = 1
  const coat = load.kind === "service" && load.role === "physician" ? palette.lime : load.kind === "service" && load.role === "firefighter" ? palette.lacquer : dress.coat
  const who = { coat, hat: load.kind === "service" && load.role === "physician" ? "bonnet" as const : dress.hat, skin: dress.skin, long: dress.long }
  if (cart) {
    const goodsOn = load.kind === "cart" && load.count > 0 ? load : null
    const dev = townHints.development
    if (dev >= 3 || (townHints.city && dev >= 2)) truck(d, goodsOn)
    else if (dev >= 2) walkingTractor(d, goodsOn, phase)
    else if (cart.wheels === 1) {
      // 独轮车: the barrow ahead, its handles in the pusher's hands.
      const r = figure(d, -0.55 * C, 0, who, phase, "forward")
      box(d, 0, 0, 0.3, 0, 0.45, 0.27, 0.42, 0.3, mat.timber())
      wheel(d, 0.82 * C, 0.001, 0.3 * C, dark(), palette.timber)
      for (const s of [-1, 1]) box(d, 0, 0, -0.1, s * 0.19, 0.3, 0.025, r.hand[2] / Z - 0.08, 0.05, plain(palette.timber), null)
      if (goodsOn) goods(d, goodsOn.good, 0.3 * C, 0, 0.72 * Z, Math.min(2, goodsOn.count))
    } else {
      // 板车: a 2 m bed on two wheels, its shafts in the hands of the puller between them.
      const r = figure(d, 1.25 * C, 0, who, phase, "swing")
      box(d, 0, 0, -0.05, 0, 1.0, 0.47, 0.6, 0.07, mat.timber())
      for (const s of [-1, 1]) {
        box(d, 0, 0, -0.05, s * 0.45, 1.0, 0.025, 0.67, 0.12, mat.timber(), null)
        wheel(d, -0.05 * C, s * 0.53 * C, 0.33 * C, dark(), palette.concreteShade)
        box(d, 0, 0, 1.2, s * 0.24, 0.27, 0.025, r.hand[2] / Z - 0.02, 0.05, plain(palette.timber), null)
      }
      if (goodsOn) goods(d, goodsOn.good, -0.05 * C, 0, 0.67 * Z, goodsOn.count)
    }
    shadow(d, 0, 0, 0.13, 0.06, 6, 0.6)
    return d.asset
  }
  if (load.kind === "basket") {
    // 挑担: the pole over the right shoulder, a basket hanging fore and aft.
    const r = figure(d, 0, 0, who, phase, "carry")
    const y = 0.14, pole = r.shoulder / Z + 0.03
    box(d, 0, 0, 0, y, 0.85, 0.018, pole, 0.035, plain(palette.timber), null)
    for (const x of [-0.72, 0.72]) {
      for (const k of [-1, 1]) box(d, 0, 0, x, y + k * 0.12, 0.008, 0.008, 0.52, pole - 0.52, plain(0x8c7a5b), null)
      can(d, 0, 0, x, y, 0.2, 0.2, 0.32, mat.thatch(), mat.thatch(), 10)
      const g = load.goods[x < 0 ? 0 : 1] ?? load.goods[0]
      if (g) goods(d, g, x * C, y * C, 0.5 * Z, 1)
    }
  } else if (load.kind === "bell") {
    const r = figure(d, 0, 0, who, phase, "forward")
    // A hand-held loudhailer for the evening's announcements.
    cone(d, r.hand[0] + 0.06 * C, r.hand[1], 0.09 * C, r.hand[2] - 0.05 * Z, 0.3 * Z, plain(palette.concrete), 6)
  } else if (load.kind === "service") {
    const r = figure(d, 0, 0, who, phase, load.role === "builder" ? "carry" : load.role === "constable" ? "swing" : "forward")
    const [hu, hv, hz] = r.hand
    switch (load.role) {
      case "watchman": // 治保: a hurricane lantern, a red armband
        can(d, hu, hv, 0, 0, 0.07, hz / Z - 0.28, 0.24, plain(0xf2c45a), plain(palette.ink))
        box(d, 0, 0, 0, (0.15 + 0.04), 0.045, 0.045, r.shoulder / Z - 0.2, 0.08, plain(palette.lacquer), null)
        break
      case "firefighter": // 消防: a bucket of water
        can(d, hu, hv, 0, 0, 0.15, hz / Z - 0.33, 0.3, plain(palette.lacquer), plain(palette.water))
        break
      case "physician": // 赤脚医生: the medicine box with its red cross
        box(d, hu, hv, 0.04, 0, 0.17, 0.09, hz / Z - 0.3, 0.28, plain(palette.lime))
        box(d, hu, hv, 0.04, 0.093, 0.04, 0.005, hz / Z - 0.21, 0.12, plain(palette.lacquer), null)
        box(d, hu, hv, 0.04, 0.093, 0.1, 0.005, hz / Z - 0.17, 0.04, plain(palette.lacquer), null)
        break
      case "constable": // 民兵: a staff
        box(d, hu, hv, 0.02, 0, 0.02, 0.02, 0, 1.8, plain(palette.timber))
        break
      case "builder": // 建筑队: a carrying frame of bricks on the back
        box(d, 0, 0, -0.19, 0, 0.08, 0.17, r.shoulder / Z - 0.55, 0.6, plain(palette.timber), null)
        box(d, 0, 0, -0.24, 0, 0.06, 0.14, r.shoulder / Z - 0.45, 0.4, mat.redBrick())
        break
    }
  } else figure(d, 0, 0, who, phase)
  shadow(d, 0, 0, 0.02, 0.025, 6.5, 0.5)
  return d.asset
}

/** A walking tractor (手扶拖拉机, about 2.6 m with its handlebars) and its 2 m trailer, the driver on the trailer's seat. */
function walkingTractor(d: Drawing, load: (Load & { kind: "cart" }) | null, phase: number) {
  box(d, 0, 0, 1.75, 0, 0.42, 0.28, 0.55, 0.6, plain(palette.lacquer))
  can(d, 0, 0, 1.6, 0.12, 0.06, 1.15, 0.45, plain(dark()), plain(dark()), 6)
  for (const s of [-1, 1]) {
    wheel(d, 1.85 * C, s * 0.45 * C, 0.36 * C, dark(), palette.lacquer)
    box(d, 0, 0, 1.0, s * 0.25, 0.45, 0.02, 1.0, 0.04, plain(palette.concreteShade), null)
  }
  // The trailer: green sides, a bench at the front where the driver sits.
  box(d, 0, 0, -0.35, 0, 1.0, 0.66, 0.55, 0.08, plain(palette.timber))
  for (const s of [-1, 1]) box(d, 0, 0, -0.35, s * 0.64, 1.0, 0.025, 0.63, 0.32, plain(palette.doorGreen), null)
  box(d, 0, 0, -1.33, 0, 0.025, 0.66, 0.63, 0.32, plain(palette.doorGreen), null)
  for (const s of [-1, 1]) wheel(d, -0.45 * C, s * 0.72 * C, 0.3 * C, dark(), palette.concreteShade)
  figure(d, 0.45 * C, 0, { coat: palette.workBlue, hat: "cap" }, phase, "forward", 0.75)
  if (load) goods(d, load.good, -0.55 * C, 0, 0.66 * Z, load.count)
}
/** A lorry of the period's shape (解放-type: 6.6 m long, 2.4 m wide): a green cab and bonnet, a timber-sided bed. */
function truck(d: Drawing, load: (Load & { kind: "cart" }) | null) {
  const green = plain(palette.doorGreen)
  box(d, 0, 0, 2.85, 0, 0.45, 0.62, 0.75, 0.8, green)
  box(d, 0, 0, 2.05, 0, 0.38, 1.1, 0.75, 1.45, green)
  box(d, 0, 0, 2.44, 0, 0.012, 0.85, 1.6, 0.5, plain(palette.glass), null)
  box(d, 0, 0, -0.8, 0, 2.45, 1.18, 1.05, 0.1, plain(palette.timber))
  for (const s of [-1, 1]) box(d, 0, 0, -0.8, s * 1.16, 2.45, 0.025, 1.15, 0.55, plain(palette.timber), null)
  box(d, 0, 0, -3.24, 0, 0.025, 1.18, 1.15, 0.55, plain(palette.timber), null)
  for (const x of [2.6, -1.4, -2.4]) for (const s of [-1, 1]) wheel(d, x * C, s * 1.05 * C, 0.47 * C, dark(), palette.concreteShade)
  if (load) goods(d, load.good, -0.8 * C, 0, 1.15 * Z, load.count)
}

// ——— crews: people at work in the yards ——————————————————————————————————

export type Crew = "hoe" | "hammer" | "saw" | "pick" | "rod" | "loom" | "carry" | "sweep" | "herd" | "trowel" | "read"
export const crewOf = (id: KindId): ReadonlyArray<Crew> => {
  switch (id) {
    case "farm": return ["hoe", "hoe", "carry"]
    case "smithy": return ["hammer", "carry"]
    case "sawmill": case "lumberjack": return ["saw", "carry"]
    case "carpenter": return ["saw"]
    case "quarry": case "mine": return ["pick", "pick", "carry"]
    case "fishery": return ["rod", "carry"]
    case "weaver": return ["carry"]
    case "sheep": return ["herd"]
    case "forester": return ["hoe"]
    case "builder": return ["trowel", "carry"]
    case "market": case "granary": case "warehouse": case "mill": case "bakery": case "smokehouse": return ["carry"]
    case "chapel": case "townhall": return ["read"]
    case "firewatch": case "watchhouse": case "healer": case "hospital": return ["sweep"]
  }
}
const crewCoats = () => [palette.workBlue, mixTone(palette.doorGreen, 0.8), mixTone(palette.workBlue, 0.75), palette.cream, mixTone(palette.tileShade, 1.1)]

/**
 * A kind's crew at their tasks in beat `beat` (0 or 1), standing in its yard (half size `a`); `idle` (the
 * site reports nothing to work on): the same people standing about, empty-handed.
 */
export function crewAsset(id: KindId, a: number, beat: number, idle = false): InkAsset {
  const d = new Drawing(`crew-${id}-${beat}${idle ? "-idle" : ""}`, "Crew", "Commune members at work, in pixel art.")
  d.asset.category = "people"
  crewOf(id).forEach((task, i) => {
    const u = a + 0.07 + (i % 2) * 0.05, v = -a * 0.55 + i * a * 0.5
    const coat = crewCoats()[(i + id.length) % 5]!, hat = i % 3 === 2 ? "hood" : i % 2 === 0 ? "brim" : "cap", long = i % 3 === 2
    if (idle) figure(d, u, v, { coat, hat, long }, 0, "swing")
    else worker(d, u, v, task, (beat + i) % 2, coat, hat, long)
  })
  return d.asset
}

/**
 * One member of a crew at a task, in beat `beat`, at real sizes: a hoe 1.4 m, a sledge 0.9 m on an anvil
 * 0.4 m high, a two-man saw over a log on trestles, a pick at a boulder, a 3 m rod, a sack on the shoulder,
 * a broom, a shepherd's crook, a course of bricks, the day's paper. Tools hang from the figure's hands.
 */
function worker(d: Drawing, u: number, v: number, task: Crew, beat: number, coat: number, hat: PersonDress["hat"], long = false) {
  const up = beat === 0
  const who = { coat, hat, long }
  const steel = plain(palette.concreteShade), wood = plain(palette.timber)
  const at = (x: number, y: number) => [u + x * C, v + y * C] as const
  switch (task) {
    case "hoe": { // 锄地: the hoe raised over the shoulder, then struck into the furrow
      const r = figure(d, u, v, who, 0, up ? "up" : "forward")
      const [hu, hv, hz] = r.hand
      if (up) { box(d, hu, hv, 0, 0, 0.02, 0.02, hz / Z - 0.35, 1.3, wood); box(d, hu, hv, 0.08, 0, 0.1, 0.03, hz / Z + 0.9, 0.08, steel) }
      else { box(d, hu, hv, 0.5, 0, 0.55, 0.02, hz / Z - 0.4, 0.04, wood); box(d, hu, hv, 1.05, 0, 0.03, 0.09, 0.02, hz / Z - 0.4, steel) }
      box(d, ...at(0.9, 0), 0, 0, 0.5, 0.4, 0, 0.05, mat.soil(), mat.soil())
      return
    }
    case "hammer": { // 打铁: the sledge high, then down on the anvil
      const r = figure(d, u, v, who, 0, up ? "up" : "forward")
      const [hu, hv, hz] = r.hand
      box(d, ...at(0.55, 0), 0, 0, 0.2, 0.12, 0, 0.4, plain(palette.ink))
      if (up) { box(d, hu, hv, 0, 0, 0.02, 0.02, hz / Z, 0.6, wood); box(d, hu, hv, 0, 0, 0.07, 0.05, hz / Z + 0.6, 0.1, steel) }
      else box(d, ...at(0.5, r.hand[1] > v ? 0.1 : -0.1), 0, 0, 0.07, 0.05, 0.4, 0.1, steel)
      return
    }
    case "saw": { // 拉锯: the saw through a log on its trestles
      const r = figure(d, u, v, who, 0, "forward")
      for (const y of [-0.55, 0.55]) box(d, ...at(0.7, y), 0, 0, 0.04, 0.3, 0, 0.6, wood, null)
      box(d, ...at(0.7, 0), 0, 0, 0.15, 0.85, 0.6, 0.28, wood, plain(palette.wheat))
      box(d, r.hand[0], v, (up ? 0.25 : 0.1) + 0.05, 0, 0.4, 0.006, r.hand[2] / Z - 0.18, 0.18, steel, null)
      return
    }
    case "pick": { // 开山: the pick swung into the rock
      const r = figure(d, u, v, who, 0, up ? "up" : "forward")
      const [hu, hv, hz] = r.hand
      if (up) { box(d, hu, hv, 0, 0, 0.02, 0.02, hz / Z - 0.1, 0.8, wood); box(d, hu, hv, 0.05, 0, 0.25, 0.025, hz / Z + 0.66, 0.06, steel) }
      else { box(d, hu, hv, 0.35, 0, 0.35, 0.02, hz / Z - 0.35, 0.04, wood); box(d, hu, hv, 0.7, 0, 0.025, 0.025, hz / Z - 0.55, 0.3, steel) }
      box(d, ...at(1.15, 0), 0, 0, 0.4, 0.4, 0, 0.75, plain(palette.brickTop))
      return
    }
    case "rod": { // 打渔: a rod and line over the water
      const r = figure(d, u, v, who, 0, "forward")
      const [hu, hv, hz] = r.hand
      box(d, hu, hv, 1.3, 0, 1.3, 0.012, hz / Z + (up ? 0.6 : 0.3), 0.03, wood, null)
      box(d, hu, hv, 2.6, 0, 0.004, 0.004, 0.05, hz / Z + (up ? 0.6 : 0.3) - 0.05, plain(palette.ink), null)
      return
    }
    case "carry": { // 搬运: a sack on the shoulder, walking
      const r = figure(d, u, v, who, beat, "carry")
      box(d, u, v, 0, 0.1, 0.28, 0.16, r.shoulder / Z, 0.3, plain(palette.cream))
      return
    }
    case "sweep": { // 扫院: a bamboo broom
      const r = figure(d, u, v, who, 0, "forward")
      const [hu, hv] = r.hand
      box(d, hu, hv, up ? 0.15 : 0.05, 0, 0.02, 0.02, 0.15, 1.05, wood)
      box(d, hu, hv, up ? 0.2 : 0.1, 0, 0.12, 0.2, 0, 0.18, mat.thatch())
      return
    }
    case "herd": { // 放牧: a shepherd's crook
      const r = figure(d, u, v, who, beat, "forward")
      box(d, r.hand[0], r.hand[1], 0, 0, 0.02, 0.02, 0, 1.6, wood)
      box(d, r.hand[0], r.hand[1], 0.06, 0, 0.06, 0.02, 1.58, 0.04, wood, null)
      return
    }
    case "trowel": { // 砌墙: laying a course of bricks on a low wall
      const r = figure(d, u, v, who, 0, up ? "forward" : "swing")
      box(d, ...at(0.6, 0), 0, 0, 0.12, 0.6, 0, 0.3 + beat * 0.12, mat.redBrick())
      box(d, r.hand[0], r.hand[1], 0.05, 0, 0.06, 0.04, r.hand[2] / Z - 0.02, 0.02, steel, null)
      return
    }
    case "loom": case "read": { // 读报: the day's paper, held up to read, then lowered to turn the page
      const r = figure(d, u, v, who, 0, "forward")
      box(d, u, v, r.hand[0] / C - u / C + 0.02, 0, 0.012, up ? 0.26 : 0.3, r.hand[2] / Z + (up ? 0.05 : -0.1), up ? 0.36 : 0.25, plain(palette.cream))
      return
    }
  }
}

// ——— trees, crops, stone ——————————————————————————————————————————————

/** A canopy: a low-poly blob lit in bands, with leaf clumps in its surface. */
function blob(d: Drawing, u: number, v: number, z: number, ru: number, rv: number, rz: number, color: number, segments = 8) {
  const lat = 4
  const point = (j: number, i: number): Vertex => {
    const phi = -Math.PI / 2 + (j / lat) * Math.PI, theta = (i / segments) * Math.PI * 2
    return [u + Math.cos(phi) * Math.cos(theta) * ru, v + Math.cos(phi) * Math.sin(theta) * rv, z + Math.sin(phi) * rz]
  }
  const m: Mat = { color, pattern: 12 }
  for (let j = 0; j < lat; j++)
    for (let i = 0; i < segments; i++) {
      const pts = j === 0 ? [point(j, i), point(j + 1, i + 1), point(j + 1, i)] : j === lat - 1 ? [point(j, i), point(j, i + 1), point(j + 1, i)] : [point(j, i), point(j, i + 1), point(j + 1, i + 1), point(j + 1, i)]
      const c = pts.reduce((s, p): Vertex => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0])
      face(d, pts, m, [c[0] - u, c[1] - v, (c[2] - z) / 30])
    }
}

/** A tree in the period's planting, in pixel art; bare in winter (except pines and bamboo), gold in autumn. */
export function treeAsset(type: TreeType, grown: number, id: string, variant = 0.5): InkAsset {
  const d = new Drawing(id, "村边林木 / Village trees", "AG pixel-art tree.")
  d.asset.category = "land"
  d.asset.footprint = 1
  const h = (16 + grown * 22) * (0.9 + variant * 0.2), r = 0.08 + grown * 0.1
  const winter = [12, 1, 2].includes(seasonHint.month), autumn = seasonHint.month >= 9 && seasonHint.month <= 11
  const evergreen = type === "fir" || type === "bamboo"
  const base = type === "willow" ? palette.willow : type === "fir" ? palette.pine : type === "bamboo" ? palette.bamboo : palette.poplar
  const green = autumn && !evergreen ? mixTone(palette.wheat, 0.92) : base
  const bare = winter && !evergreen
  const trunk = type === "poplar" ? 0xd8d2c0 : palette.timber
  if (type === "bamboo") {
    for (let k = 0; k < 5; k++) {
      const x = (pick(variant, k) - 0.5) * 0.14, y = (pick(variant, k + 9) - 0.5) * 0.14, H = h * (0.75 + pick(variant, k + 3) * 0.35)
      block(d, x, y, 0.005, 0.005, 0, H, plain(green))
      blob(d, x, y, H, 0.035, 0.035, 4, mixTone(green, 1.1), 6)
    }
    shadow(d, 0, 0, 0.06, 0.06, h * 0.6, 0.5)
    return d.asset
  }
  block(d, 0, 0, 0.012, 0.012, 0, h * 0.5, plain(trunk))
  if (bare) {
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI * 0.5 + variant
      block(d, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 0.004, 0.004, h * 0.45, h * 0.35, plain(trunk))
    }
    return d.asset
  }
  if (type === "fir") for (let k = 0; k < 3; k++) cone(d, 0, 0, r * (1.2 - k * 0.28), h * (0.3 + k * 0.22), h * 0.36, { color: green, pattern: 12 }, 8)
  else if (type === "poplar") blob(d, 0, 0, h * 0.68, r * 0.55, r * 0.55, h * 0.4, green)
  else if (type === "willow") {
    blob(d, 0, 0, h * 0.72, r * 1.1, r * 1.1, h * 0.22, green)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      block(d, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, 0.006, 0.006, h * 0.32, h * 0.38, plain(mixTone(green, 0.92)), null)
    }
  } else {
    blob(d, 0, 0, h * 0.68, r, r, h * 0.24, green)
    blob(d, r * 0.45, -r * 0.3, h * 0.6, r * 0.7, r * 0.7, h * 0.18, mixTone(green, 1.06))
  }
  shadow(d, 0, 0, r * 0.7, r * 0.7, h * 0.7, 0.6)
  return d.asset
}

/** A field by its stage: tilled soil, sprouts, green rows, ripe grain. */
export function fieldAsset(stage: 0 | 1 | 2 | 3): InkAsset {
  const d = new Drawing(`field-${stage}`, "田畦 / Crop rows", "Raised rows, irrigation furrows and growing crops.")
  d.asset.category = "land"
  d.asset.reference = { type: "field", grown: stage / 3 }
  d.asset.footprint = 1
  face(d, [[-0.48, -0.48, 0.05], [0.48, -0.48, 0.05], [0.48, 0.48, 0.05], [-0.48, 0.48, 0.05]], mat.soil(), [0, 0, 1])
  // The bund around it, and the irrigation ditch along one side when the town has waterworks.
  for (const s of [-1, 1]) block(d, s * 0.47, 0, 0.012, 0.48, 0, 0.8, mat.earth(), mat.earth())
  if (townHints.waterworks > 0) face(d, [[-0.46, 0.43, 0.09], [0.46, 0.43, 0.09], [0.46, 0.47, 0.09], [-0.46, 0.47, 0.09]], { color: palette.water, pattern: 6 }, [0, 0, 1])
  if (stage === 0) return d.asset
  const colour = stage === 3 ? palette.wheat : stage === 2 ? palette.paddy : mixTone(palette.paddy, 1.12)
  const height = stage === 3 ? 5 : stage === 2 ? 3.2 : 1.4
  for (let r = -3; r <= 3; r++) block(d, 0, r * 0.12, 0.42, stage === 1 ? 0.012 : 0.025, 0.05, height, plain(colour), plain(mixTone(colour, stage === 3 ? 1.08 : 1.05)))
  return d.asset
}

/** A stone outcrop: faceted blocks; ore seams in blue. */
export function rockAsset(ore: boolean, variant: number, w = 1, h = 1): InkAsset {
  const d = new Drawing(`rock-${ore}-${variant}`, "山石 / Stone outcrop", "Faceted stone and exposed seams.")
  d.asset.category = "land"
  d.asset.footprint = 1
  for (let k = 0; k < 4; k++) {
    const x = (pick(variant, k) - 0.5) * 0.3 * w, y = (pick(variant, k + 5) - 0.5) * 0.3 * w, s = 0.08 + pick(variant, k + 2) * 0.08
    block(d, x, y, s * w, s * 0.8 * w, 0, (6 + pick(variant, k + 7) * 10) * h, plain(palette.brickTop), plain(palette.stone))
  }
  if (ore) for (let k = 0; k < 3; k++) block(d, (k - 1) * 0.08, 0.05, 0.02, 0.02, 5 + k * 2, 2, plain(palette.workBlue), null)
  shadow(d, 0, 0, 0.18 * w, 0.18 * w, 12 * h, 0.7)
  return d.asset
}

/** What a ruin holds: broken walls, rubble, salvaged tile and a broken beam. */
export function ruinAsset(size: number, cause: "burnt" | "collapsed" | "derelict"): InkAsset {
  const d = new Drawing(`ruin-${cause}-${size}`, "Repair site", "Salvaged masonry, tile stacks and timber awaiting rebuilding.")
  d.asset.category = "construction"
  d.asset.footprint = size
  d.asset.reference = { type: "none" }
  const a = (size * 8 - 2) / 16, wall = cause === "burnt" ? plain(mixTone(palette.brickShade, 0.6)) : mat.greyBrick()
  face(d, [[-a, -a, 0.05], [a, -a, 0.05], [a, a, 0.05], [-a, a, 0.05]], mat.soil(), [0, 0, 1])
  block(d, -a * 0.6, -a * 0.6, a * 0.35, 0.02, 0, cause === "derelict" ? 15 : 7, wall)
  block(d, -a * 0.6 + a * 0.33, -a * 0.6 + a * 0.3, 0.02, a * 0.3, 0, cause === "derelict" ? 12 : 5, wall)
  for (let k = 0; k < 7; k++) block(d, (pick(size, k) - 0.5) * a * 1.4, (pick(size, k + 3) - 0.5) * a * 1.4, 0.03, 0.025, 0, 1.5 + pick(size, k + 6) * 2, k % 2 ? mat.greyBrick() : mat.tile())
  block(d, a * 0.3, a * 0.2, a * 0.4, 0.008, 1, 1, plain(cause === "burnt" ? palette.ink : palette.timber), null)
  return d.asset
}

/** A building site: lashed scaffold poles, brick walls rising course by course, brick stacks and its builders. */
export function siteAsset(size: number, half: number, height: number, build: number, share: number | null): InkAsset {
  const d = new Drawing("construction", "Construction", "A building site in pixel art: scaffold, rising walls, materials, builders.")
  d.asset.category = "construction"
  const a = half / 16, P = size / 2 - 0.05
  face(d, [[-P, -P, 0.04], [P, -P, 0.04], [P, P, 0.04], [-P, P, 0.04]], mat.soil(), [0, 0, 1])
  const walls = Math.max(0, (build - 0.12) / 0.66)
  if (walls > 0) block(d, 0, 0, a, a, 0, Math.max(1.5, height * walls), mat.redBrick(), plain(palette.brickTop))
  if (build > 0.06) {
    const H = Math.max(8, height * Math.min(1, walls + 0.25))
    for (const x of [-a - 0.03, a + 0.03]) for (const y of [-a - 0.03, a + 0.03]) block(d, x, y, 0.004, 0.004, 0, H, plain(palette.adobeShade))
    for (let z = 6; z < H; z += 7) {
      block(d, 0, a + 0.03, a + 0.03, 0.004, z, 0.6, plain(palette.adobeShade), null)
      block(d, a + 0.03, 0, 0.004, a + 0.03, z, 0.6, plain(palette.adobeShade), null)
    }
  }
  const stacks = share === null ? 2 : Math.max(1, Math.ceil(share * 3))
  for (let k = 0; k < stacks; k++) block(d, P - 0.06, -P + 0.08 + k * 0.1, 0.035, 0.03, 0, 3 + (k % 2), mat.redBrick())
  worker(d, -P + 0.08, P - 0.1, "trowel", Math.round(build * 8) % 2, palette.workBlue, "brim")
  if (build > 0.3) worker(d, P - 0.1, P - 0.08, "carry", Math.round(build * 8) % 2, palette.doorGreen, "cap")
  return d.asset
}

/** A park's furnishing: a lamp pole, the blackboard newspaper (黑板报), a well with its hand pump. */
export function propPiece(d: Drawing, prop: "lamp" | "statue" | "fountain", u: number, v: number) {
  if (prop === "lamp") {
    block(d, u, v, 0.008, 0.008, 0, 22, mat.timber())
    block(d, u + 0.03, v, 0.03, 0.004, 21, 0.8, mat.timber(), null)
    block(d, u + 0.055, v, 0.012, 0.012, 18, 2.5, plain(0xf2d27a))
  } else if (prop === "statue") {
    for (const x of [-0.1, 0.1]) block(d, u + x, v, 0.008, 0.008, 0, 14, mat.timber())
    block(d, u, v, 0.12, 0.008, 6, 8, plain(mixTone(palette.doorGreen, 0.7)))
    for (let k = 0; k < 3; k++) block(d, u - 0.02 + (k % 2) * 0.02, v + 0.009, 0.08 - k * 0.015, 0.001, 8 + k * 2, 0.8, plain(palette.lime), null)
    block(d, u + 0.07, v + 0.009, 0.012, 0.001, 12.4, 1.2, plain(palette.lacquer), null)
  } else {
    drum(d, u, v, 0.08, 0, 4, mat.greyBrick(), plain(mixTone(palette.water, 0.7)), 10)
    block(d, u + 0.1, v, 0.012, 0.012, 0, 8, plain(palette.workBlue))
    block(d, u + 0.08, v, 0.02, 0.004, 8, 0.8, plain(palette.workBlue), null)
  }
}

const pick = (variant: number, salt: number) => {
  const x = Math.sin((variant * 997 + salt * 131) * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
export { lit }
