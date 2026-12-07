/**
 * A town's 大方针 (policy line): drawn once per town from its seed through the temperament of its
 * founding official (`temperament.ts`), and kept for good. It decides what the town's open land is
 * planned for as the customer's use earns development: which works of the three sectors (farming,
 * forestry, herding and fishing, 农林牧渔; mines, mills and power, 工矿制造; supply, stations and services,
 * 供销与公共服务) rise first, and how big. Every line keeps all three sectors; it only leads with its own.
 * Mining is industry, not farming, though it starts a chain. "Primary, secondary, tertiary" is the
 * analysts' classification (China's statistics adopted it in 1985); the town's own words are the
 * period's.
 *
 * This is the viewer's planning of the land around the engine's town. The engine's own buildings and
 * every rule of points, tiers and upkeep are untouched by it. Original AG design, not a claim about
 * how any real county was planned.
 */
import { temperamentOf, type TemperamentId } from "./temperament.ts"

export type PolicyId = "industry" | "grain" | "waterworks" | "steel" | "commerce" | "welfare" | "civic" | "sidelines"
export type Sector = 1 | 2 | 3
export type LandmarkKind =
  | "openPitMine" | "coalMine" | "oilField" | "orchard" | "fishPonds" | "terraces" | "forestFarm" | "teaGarden"
  | "steelWorks" | "powerStation" | "chemicalWorks" | "cementWorks" | "textileMill" | "furnaces" | "tractorStation" | "reservoir"
  | "railwayStation" | "departmentStore" | "exhibitionHall" | "stadium" | "cinema" | "school" | "canteen" | "aqueduct"

export interface Policy {
  readonly id: PolicyId
  readonly zh: string
  readonly en: string
  /** What it plans, in order: the first comes with the first development, the rest as use earns more. */
  readonly plan: ReadonlyArray<LandmarkKind>
}

export const landmarks: Readonly<Record<LandmarkKind, { readonly zh: string; readonly en: string; readonly sector: Sector; readonly size: readonly [number, number] }>> = {
  openPitMine: { zh: "露天矿", en: "Open-pit mine", sector: 2, size: [5, 5] },
  coalMine: { zh: "煤矿", en: "Coal mine", sector: 2, size: [3, 3] },
  oilField: { zh: "油田", en: "Oil field", sector: 2, size: [4, 3] },
  orchard: { zh: "果园", en: "Orchard", sector: 1, size: [3, 3] },
  fishPonds: { zh: "鱼塘", en: "Fish ponds", sector: 1, size: [3, 3] },
  terraces: { zh: "梯田", en: "Terraced fields", sector: 1, size: [4, 4] },
  forestFarm: { zh: "林场", en: "Forest farm", sector: 1, size: [3, 3] },
  teaGarden: { zh: "茶园", en: "Tea garden", sector: 1, size: [3, 3] },
  steelWorks: { zh: "钢铁厂", en: "Steel works", sector: 2, size: [4, 4] },
  powerStation: { zh: "发电厂", en: "Power station", sector: 2, size: [4, 3] },
  chemicalWorks: { zh: "化肥厂", en: "Fertiliser works", sector: 2, size: [3, 3] },
  cementWorks: { zh: "水泥厂", en: "Cement works", sector: 2, size: [3, 3] },
  textileMill: { zh: "纺织厂", en: "Textile mill", sector: 2, size: [3, 3] },
  furnaces: { zh: "土高炉", en: "Backyard furnaces", sector: 2, size: [2, 2] },
  tractorStation: { zh: "拖拉机站", en: "Tractor station", sector: 2, size: [2, 2] },
  reservoir: { zh: "水库", en: "Reservoir", sector: 2, size: [4, 3] },
  railwayStation: { zh: "火车站", en: "Railway station", sector: 3, size: [5, 2] },
  departmentStore: { zh: "百货大楼", en: "Department store", sector: 3, size: [2, 2] },
  exhibitionHall: { zh: "展览馆", en: "Exhibition hall", sector: 3, size: [3, 3] },
  stadium: { zh: "体育场", en: "Stadium", sector: 3, size: [4, 3] },
  cinema: { zh: "电影院", en: "Cinema", sector: 3, size: [2, 2] },
  school: { zh: "学校", en: "School", sector: 3, size: [3, 2] },
  canteen: { zh: "食堂", en: "Canteen", sector: 3, size: [2, 2] },
  aqueduct: { zh: "渡槽", en: "Aqueduct", sector: 2, size: [6, 1] }
}

export const policies: Readonly<Record<PolicyId, Policy>> = {
  // Each plan leads with its own sector and turns through the other two, so a town has all three by its third work.
  industry: { id: "industry", zh: "工业学大庆", en: "Industry after Daqing", plan: ["oilField", "fishPonds", "departmentStore", "chemicalWorks", "openPitMine", "powerStation", "railwayStation", "steelWorks"] },
  grain: { id: "grain", zh: "以粮为纲", en: "Grain first", plan: ["orchard", "tractorStation", "canteen", "fishPonds", "chemicalWorks", "school", "reservoir", "railwayStation"] },
  waterworks: { id: "waterworks", zh: "农业学大寨", en: "Farming after Dazhai", plan: ["terraces", "aqueduct", "school", "fishPonds", "reservoir", "cinema", "cementWorks", "powerStation"] },
  steel: { id: "steel", zh: "以钢为纲", en: "Steel first", plan: ["coalMine", "orchard", "canteen", "furnaces", "openPitMine", "steelWorks", "railwayStation", "cementWorks"] },
  commerce: { id: "commerce", zh: "搞活流通", en: "Trade and supply", plan: ["orchard", "textileMill", "departmentStore", "fishPonds", "cementWorks", "railwayStation", "cinema", "exhibitionHall"] },
  welfare: { id: "welfare", zh: "改善民生", en: "Welfare first", plan: ["fishPonds", "textileMill", "school", "orchard", "reservoir", "canteen", "cinema", "stadium"] },
  civic: { id: "civic", zh: "城市建设", en: "City building", plan: ["forestFarm", "cementWorks", "cinema", "orchard", "powerStation", "exhibitionHall", "stadium", "departmentStore"] },
  sidelines: { id: "sidelines", zh: "多种经营", en: "Mixed sidelines", plan: ["fishPonds", "textileMill", "canteen", "orchard", "tractorStation", "railwayStation", "forestFarm", "teaGarden"] }
}

/** The line each temperament leans to. */
const leaning: Readonly<Record<TemperamentId, PolicyId>> = {
  handsOn: "industry", steady: "grain", shrewd: "commerce", softHearted: "welfare", hasty: "steel", showy: "civic", careless: "sidelines", tightFisted: "waterworks"
}

/** A town's policy line, from its seed: its founding official's temperament leads it. */
export function policyOf(seed: number): Policy & { readonly temperament: TemperamentId } {
  const official = temperamentOf(seed >>> 0, 0, 0)
  return { ...policies[leaning[official.id]], temperament: official.id }
}

/**
 * How many of its plan a town has built, and how big, for its earned development (the viewer's
 * `townHints.development`, log₂ of points over 1,500) and industry: one work in a hamlet, more and
 * larger as use earns them.
 */
export function plannedWorks(policy: Policy, development: number, industry: number): ReadonlyArray<{ readonly kind: LandmarkKind; readonly grand: boolean }> {
  const count = Math.min(policy.plan.length, 1 + Math.max(0, Math.floor(development)) + Math.min(2, Math.floor(industry / 3)))
  return policy.plan.slice(0, count).map((kind, i) => ({ kind, grand: development >= 3 && i < count - 1 }))
}
