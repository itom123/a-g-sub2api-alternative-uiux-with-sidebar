/**
 * The land a town stands on (owner, 8 December 2026: "if they do nothing, it depends on their geography to
 * see if they can live well"). AG's world (the server's persisted atlas) says what lies within a few cells
 * of the town: plain, farmland, forest, hills, desert, marsh, mountain, rock, sea or lake, rivers, relief and
 * deposits. From those facts this module draws the town's land kind and five multipliers around 1 (fields,
 * water, timber, stone, fish) and a harshness from 0 (kind land) to 1 (harsh land).
 *
 * They act through the game's own rules: crops, woods and fish come back faster or slower; sickness, fire
 * and disorder rise with harshness (a marsh breeds sickness, a dry desert burns); buildings wear and need
 * mending. A fertile river plain feeds an untended town; a desert or a mountain town goes short unless its
 * player irrigates, trades or uses AG more. Nothing here touches 工分, the ledger or earned rights.
 *
 * A town without a world (switched off, or not yet placed) gets a land drawn from its seed on its own
 * channel, so every town has a geography. Original AG balance, in game units.
 */
import type { RulePatch } from "../inkline/src/game/rules/config.ts"
import { shippedRules } from "../inkline/src/game/rules/config.ts"

export type Terrain = "plain" | "farmland" | "forest" | "hills" | "desert" | "marsh" | "mountain" | "sea" | "lake" | "rock"
export const TERRAINS: ReadonlyArray<Terrain> = ["plain", "farmland", "forest", "hills", "desert", "marsh", "mountain", "sea", "lake", "rock"]

/** What the server's world says lies around a town. */
export interface GeographyFacts {
  readonly version: 1
  /** Shares of each terrain within five cells of the town (they sum to 1). */
  readonly shares: Partial<Record<Terrain, number>>
  /** A river within two cells; the sea within four; a lake within three. */
  readonly river: boolean
  readonly coast: boolean
  readonly lake: boolean
  /** Mean elevation (0 to 1) and relief (its spread, 0 to about 0.3). */
  readonly elevation: number
  readonly relief: number
  /** Which sides the sea lies on (bits: 1 north, 2 east, 4 south, 8 west), for the viewer. */
  readonly seaSides?: number
  /** Where the nearest river runs past (the same bits), for the viewer. */
  readonly riverSides?: number
}

export type LandKind = "riverPlain" | "farmland" | "plain" | "hills" | "mountain" | "forest" | "desert" | "marsh" | "coast"

export interface Geography {
  readonly version: 1
  readonly kind: LandKind
  readonly facts: GeographyFacts
  readonly fertility: number
  readonly water: number
  readonly timber: number
  readonly stone: number
  readonly fish: number
  readonly harshness: number
  /** The land was drawn from the seed: the town has no place in the world yet. */
  readonly drawn: boolean
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo))
const round = (v: number) => Math.round(v * 1000) / 1000

/** A number in [0, 1) from the seed, on the geography's own channel. */
const draw = (seed: number, salt: number) => {
  let h = (Math.imul((seed >>> 0) ^ 0x6e2a5f17, 0x9e3779b1) ^ Math.imul(salt + 0x1b873593, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 0x1_0000_0000
}

/** A land for a town without a place in the world: drawn from its seed, never the same for every town. */
export const drawnFacts = (seed: number): GeographyFacts => {
  const lands: ReadonlyArray<{ shares: Partial<Record<Terrain, number>>; river: boolean; coast: boolean; lake: boolean; elevation: number; relief: number }> = [
    { shares: { farmland: 0.45, plain: 0.35, forest: 0.1, lake: 0.1 }, river: true, coast: false, lake: true, elevation: 0.25, relief: 0.03 },
    { shares: { plain: 0.5, farmland: 0.2, hills: 0.2, forest: 0.1 }, river: false, coast: false, lake: false, elevation: 0.4, relief: 0.08 },
    { shares: { hills: 0.45, forest: 0.25, plain: 0.2, mountain: 0.1 }, river: true, coast: false, lake: false, elevation: 0.6, relief: 0.15 },
    { shares: { desert: 0.55, plain: 0.25, rock: 0.1, hills: 0.1 }, river: false, coast: false, lake: false, elevation: 0.45, relief: 0.06 },
    { shares: { marsh: 0.35, plain: 0.25, lake: 0.2, farmland: 0.2 }, river: true, coast: false, lake: true, elevation: 0.15, relief: 0.02 },
    { shares: { sea: 0.35, plain: 0.35, farmland: 0.2, hills: 0.1 }, river: false, coast: true, lake: false, elevation: 0.2, relief: 0.05 },
    { shares: { mountain: 0.4, rock: 0.15, hills: 0.25, forest: 0.2 }, river: false, coast: false, lake: false, elevation: 0.8, relief: 0.22 },
    { shares: { forest: 0.55, hills: 0.2, plain: 0.15, lake: 0.1 }, river: true, coast: false, lake: true, elevation: 0.5, relief: 0.1 }
  ]
  const land = lands[Math.floor(draw(seed, 1) * lands.length)]!
  const sides = (salt: number) => 1 << Math.floor(draw(seed, salt) * 4)
  return { version: 1, ...land, ...(land.coast ? { seaSides: sides(2) } : {}), ...(land.river ? { riverSides: sides(3) } : {}) }
}

/** The land's kind: what a visitor would call it. */
const kindOf = (f: GeographyFacts): LandKind => {
  const s = (t: Terrain) => f.shares[t] ?? 0
  if (f.coast && s("sea") >= 0.2) return "coast"
  if (s("desert") >= 0.3) return "desert"
  if (s("mountain") + s("rock") >= 0.3) return "mountain"
  if (s("marsh") >= 0.25) return "marsh"
  if (f.river && s("plain") + s("farmland") >= 0.4) return "riverPlain"
  if (s("forest") >= 0.35) return "forest"
  if (s("hills") >= 0.3) return "hills"
  if (s("farmland") >= 0.3) return "farmland"
  return "plain"
}

/** The town's geography: its facts from the world, or its seed's when it has no place in it yet. */
export const geographyOf = (facts: GeographyFacts | null | undefined, seed: number): Geography => {
  const drawn = !facts || facts.version !== 1 || typeof facts.shares !== "object"
  const f = drawn ? drawnFacts(seed) : facts!
  const s = (t: Terrain) => clamp(f.shares[t] ?? 0, 0, 1)
  const river = f.river ? 1 : 0, coast = f.coast ? 1 : 0, lake = f.lake ? 1 : 0
  const fertility = clamp(1 + 0.5 * s("farmland") + 0.25 * s("plain") + 0.3 * river + 0.1 * lake - 0.9 * s("desert") - 0.6 * s("mountain") - 0.4 * s("rock") - 0.25 * s("hills") - 0.2 * s("marsh"), 0.35, 1.6)
  const water = clamp(0.7 + 0.5 * river + 0.3 * lake + 0.15 * coast + 0.4 * s("marsh") - 0.9 * s("desert") - 0.2 * s("mountain"), 0.3, 1.6)
  const timber = clamp(0.6 + 1.3 * s("forest") + 0.3 * s("hills") - 0.6 * s("desert") - 0.2 * s("marsh"), 0.3, 1.8)
  const stone = clamp(0.6 + 1.1 * (s("hills") + s("mountain") + s("rock")) - 0.3 * s("marsh"), 0.4, 2)
  const fish = clamp(0.5 + 0.8 * coast + 0.5 * river + 0.4 * lake + 0.3 * s("marsh") - 0.5 * s("desert"), 0.3, 1.8)
  const relief = clamp(f.relief, 0, 0.4)
  const harshness = clamp(0.45 - 0.3 * (fertility - 1) - 0.2 * (water - 1) + 0.6 * relief + 0.3 * s("desert") + 0.25 * s("mountain") + 0.2 * s("marsh"), 0, 1)
  return { version: 1, kind: kindOf(f), facts: f, fertility: round(fertility), water: round(water), timber: round(timber), stone: round(stone), fish: round(fish), harshness: round(harshness), drawn }
}

/**
 * The land in the game's rules. Fields and woods grow, and fish come back, at the land's pace; food bought
 * from traders costs what the land makes it cost (dear in a desert, cheap on a river plain), so a town on
 * poor land drains its treasury feeding itself; sickness, fire and disorder are back (they were switched off:
 * "all cities are now too comfy"): a marsh breeds sickness, a dry land burns, a harsh one frays; buildings
 * wear (eight times slower than the game's own), so a town needs its builders.
 */
export const geographyPatches = (g: Geography, freight: Freight = "none"): Array<RulePatch> => {
  const r = shippedRules
  const share = (t: Terrain) => g.facts.shares[t] ?? 0
  const field = 1 / (g.fertility * Math.sqrt(g.water))
  // Bulk goods come cheaper by water (水运): a landing a little, a wharf more, a port most (`landplan.ts`).
  const bulk = FREIGHT[freight]
  const crops = clamp(2.2 - g.fertility * (0.5 + 0.5 * g.water), 0.7, 2.5) * bulk
  const catch_ = clamp(2 - g.fish, 0.6, 2.5)
  const patches: Array<RulePatch> = [
    { path: "grown.field", value: Math.max(1, Math.round(r.grown.field * field)) },
    { path: "grown.tree", value: Math.max(1, Math.round(r.grown.tree / g.timber)) },
    { path: "restockTicks", value: Math.max(1, Math.round(r.restockTicks / g.fish)) },
    { path: "condition.every", value: Math.max(1, Math.round(r.condition.every * 8)) },
    { path: "goods.wheat.price", value: round(r.goods.wheat.price * crops) },
    { path: "goods.flour.price", value: round(r.goods.flour.price * crops) },
    { path: "goods.bread.price", value: round(r.goods.bread.price * crops) },
    { path: "goods.fish.price", value: round(r.goods.fish.price * catch_) },
    { path: "goods.smoked.price", value: round(r.goods.smoked.price * catch_) },
    ...(bulk < 1 ? (["wood", "planks", "stone", "ore"] as const).map((k) => ({ path: `goods.${k}.price`, value: round(r.goods[k].price * bulk) })) : [])
  ]
  const fire = (0.25 + 0.5 * g.harshness) * (1 + 1.2 * share("desert") + 0.4 * share("hills"))
  const health = (0.25 + 0.6 * g.harshness) * (1 + 1.5 * share("marsh"))
  const order = 0.15 + 0.35 * g.harshness
  for (const k of ["wooden", "stone", "building", "hot", "near", "crowded", "worn"] as const)
    patches.push({ path: `risk.fire.${k}`, value: round(r.risk.fire[k] * fire) })
  for (const k of ["base", "hungry", "crowded", "squalid", "dust", "water"] as const)
    patches.push({ path: `risk.health.${k}`, value: round(r.risk.health[k] * health) })
  for (const k of ["base", "unrest", "squalid", "vacant", "wealth"] as const)
    patches.push({ path: `risk.order.${k}`, value: round(r.risk.order[k] * order) })
  return patches
}

/** The town's water terminal, by kind ("none" without one), and what it takes off bulk goods' prices. */
export type Freight = "none" | "jetty" | "wharf" | "port"
const FREIGHT: Readonly<Record<Freight, number>> = { none: 1, jetty: 0.95, wharf: 0.88, port: 0.8 }

/** How the town lives: shares of its homes fed, fully supplied (bread, cloth, culture) and sick. */
export interface Livelihood {
  readonly homes: number
  readonly fed: number
  readonly provided: number
  readonly sick: number
}
