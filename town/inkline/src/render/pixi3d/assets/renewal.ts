/**
 * AG change (not upstream): the dispatch from Inkline's model entry points to AG's own families. Since the
 * pixel-art redesign (7 December 2026) every building, home, person, load, tree, field, stone, park piece and
 * ruin comes from `commune.ts` and `commune-life.ts`; this file keeps the names the rest of the renderer calls.
 */
import { kinds, type GoodId, type KindId, type PropId, type Tier } from "../../../game/content/index.ts"
import { U } from "../../../game/world/iso.ts"
import type { PersonDress, Load, CartLook } from "../../art.ts"
import type { Drawing, InkAsset, Side, Vertex } from "./primitives.ts"
import type { TreeType } from "./land.ts"
import { townHints } from "./period.ts"
import { fieldAsset, goods, propPiece, rockAsset, ruinAsset, treeAsset, walkerAsset } from "./commune-life.ts"
import { communeBuilding, communeHome, buildingHeight as communeBuildingHeight, homeHeight as communeHomeHeight } from "./commune.ts"

const industry = new Set<KindId>(["smithy", "sawmill", "weaver", "carpenter", "bakery", "smokehouse"])

export const renewalBuildingHeight = (id: KindId, level = 0, variant = 0.5) => communeBuildingHeight(id, level, variant)
export const renewalHomeHeight = (tier: Tier, n = 0.3) => communeHomeHeight(tier, n)
/** Where a working building's smoke rises: its chimney's top (see `commune.ts`'s workshops, furnace and kiln). */
export const renewalSmokeOrigin = (id: KindId): Vertex | null => {
  const a = kinds[id].half * U
  if (id === "builder") return [a * 0.82, -a * 0.6, 64]
  if (id === "smithy" && townHints.development === 0) return [a * 0.3, -a * 0.35, 36]
  if (!industry.has(id)) return null
  const dev = townHints.development
  return [-a * 0.7, -a * 0.8 * 0.6, (dev >= 1 ? 22 : 18) + 24 + Math.min(3, dev) * 6 + 2]
}
export const renewalBuilding = (id: KindId, level: number, doors: Partial<Record<Side, boolean>>, fit = 1, variant = 0.5): InkAsset =>
  communeBuilding({ id, level, doors, fit: Math.max(0.25, fit), variant })
export const renewalHome = (tier: Tier, n: number, doors: Partial<Record<Side, boolean>>, fit = 1): InkAsset => communeHome(tier, n, doors, fit)
export const renewalField = (stage: 0 | 1 | 2 | 3): InkAsset => fieldAsset(stage)
export const renewalTree = (type: TreeType, grown: number, id: string, variant = 0.5): InkAsset => treeAsset(type, grown, id, variant)
export const renewalRock = (ore: boolean, variant: number, w = 1, h = 1): InkAsset => rockAsset(ore, variant, w, h)
export const renewalPerson = (id: string, title: string, dress: PersonDress, load: Load, cart: CartLook | null, phase: number): InkAsset => walkerAsset(id, title, dress, load, cart, phase)
/** A load of goods at a point: logs, planks, stone, ore, tools, fish, grain, rice, buns, wool, cloth, furniture. */
export const renewalCargo = (d: Drawing, good: GoodId, count: number, u: number, v: number, z: number) => goods(d, good, u, v, z, count)
export const renewalParkProp = (d: Drawing, prop: PropId, u: number, v: number) => propPiece(d, prop === "lamp" || prop === "statue" ? prop : "fountain", u, v)
export const renewalRuin = (size: number, cause: "burnt" | "collapsed" | "derelict"): InkAsset => ruinAsset(size, cause)
