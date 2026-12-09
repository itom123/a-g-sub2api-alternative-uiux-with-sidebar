/**
 * Weather (天气) and natural disasters (灾害). Every calendar day in Asia/Shanghai has its weather,
 * the same for every town in one area of the region (a 16 × 16 block of cells), so neighbours share
 * a storm and can help each other through it. The year is East China's: the plum rains (梅雨) in
 * June, typhoons from July to September, dry autumns, cold snaps and snow in winter. Rainy and dry
 * days come in spells, and a long spell turns into a drought (旱) or waterlogging (涝).
 *
 * The weather changes how fast crops and woods grow, and now and then it brings a disaster on a
 * town: a fire (more likely in a drought or a heatwave), a storm that damages buildings, a flood,
 * frost that kills the crops, or pests. How much harm it does is up to the town: a fire watch puts a
 * fire out, a prepared official limits the damage, and the official's temperament decides how soon
 * things are mended (see `temperament.ts`). Disasters never touch a customer's points or what their
 * use has earned; what falls is rebuilt.
 *
 * Everything here is a pure function of the day, the area and the town's seed (`chance.ts`); AG's Go
 * service computes the same weather for the page and to know when a disaster is due.
 */
import { shippedRules, type RulePatch } from "../inkline/src/game/rules/config.ts"
import { chance, PURPOSE } from "./chance.ts"

export type Sky = "clear" | "cloudy" | "rain" | "downpour" | "gale" | "snow" | "frost" | "heat"
export const SKIES: ReadonlyArray<Sky> = ["clear", "cloudy", "rain", "downpour", "gale", "snow", "frost", "heat"]

/** Chance of each sky by month, January to December, in `SKIES` order. */
export const CLIMATE: ReadonlyArray<ReadonlyArray<number>> = [
  // clear cloudy rain downpour gale snow frost heat
  [0.40, 0.25, 0.10, 0.00, 0.05, 0.08, 0.12, 0.00],
  [0.35, 0.25, 0.15, 0.00, 0.05, 0.07, 0.13, 0.00],
  [0.35, 0.25, 0.28, 0.02, 0.05, 0.00, 0.05, 0.00],
  [0.38, 0.22, 0.32, 0.04, 0.04, 0.00, 0.00, 0.00],
  [0.38, 0.22, 0.30, 0.06, 0.04, 0.00, 0.00, 0.00],
  [0.20, 0.22, 0.40, 0.15, 0.03, 0.00, 0.00, 0.00],
  [0.35, 0.15, 0.22, 0.10, 0.08, 0.00, 0.00, 0.10],
  [0.38, 0.15, 0.20, 0.08, 0.09, 0.00, 0.00, 0.10],
  [0.42, 0.20, 0.20, 0.05, 0.09, 0.00, 0.00, 0.04],
  [0.55, 0.20, 0.17, 0.02, 0.06, 0.00, 0.00, 0.00],
  [0.50, 0.25, 0.15, 0.00, 0.05, 0.00, 0.05, 0.00],
  [0.45, 0.25, 0.10, 0.00, 0.05, 0.05, 0.10, 0.00]
]

/** Cells on a side of a weather area (the region is 48 cells, so nine areas). */
export const AREA_CELLS = 16
/** The chance a day keeps yesterday's sky (when its month allows it): weather comes in spells. */
export const PERSIST = 0.35
/** Days a spell is reckoned back over, before which the sky is the month's own draw. */
export const MEMORY = 7
/** A drought: April to October, at most this many wet days in the last `SPELL_DAYS`. */
export const DROUGHT_WET_DAYS = 1
export const SPELL_DAYS = 14
/** Waterlogging: this many downpours in the last four days (or a downpour after three wet days). */
export const FLOOD_DOWNPOURS = 2
/** Typhoon months: a gale from July to September is a typhoon (台风). */
export const TYPHOON_MONTHS: ReadonlyArray<number> = [7, 8, 9]

export type Spell = "drought" | "flood"
export type Disaster = "fire" | "storm" | "flood" | "frost" | "pests"
export const DISASTERS: ReadonlyArray<Disaster> = ["storm", "flood", "frost", "fire", "pests"]

export interface Weather {
  /** The calendar day (days since 1970-01-01, Asia/Shanghai). */
  readonly day: number
  /** 1 (January) to 12. */
  readonly month: number
  readonly sky: Sky
  readonly spell: Spell | null
  /** A gale in the typhoon months. */
  readonly typhoon: boolean
}

/** The month (1–12) of a calendar day number. */
export const monthOf = (day: number): number => new Date(Math.trunc(day) * 86_400_000).getUTCMonth() + 1

/** The weather area a region cell lies in. */
export const areaOf = (x: number, y: number): readonly [number, number] => [Math.floor(Math.max(0, x) / AREA_CELLS), Math.floor(Math.max(0, y) / AREA_CELLS)]

const pick = (odds: ReadonlyArray<number>, r: number): Sky => {
  let acc = 0
  for (let i = 0; i < SKIES.length; i++) {
    acc += odds[i]!
    if (r < acc) return SKIES[i]!
  }
  return "clear"
}

/** The month's own draw for a day (before spells). */
const drawn = (day: number, ax: number, ay: number): Sky => pick(CLIMATE[monthOf(day) - 1]!, chance(PURPOSE.sky, day, ax, ay))

/** The skies of `count` days ending on `day`, oldest first. */
export const skies = (day: number, ax: number, ay: number, count: number): Array<Sky> => {
  const first = day - count + 1
  let sky = drawn(first - MEMORY, ax, ay)
  const out: Array<Sky> = []
  for (let d = first - MEMORY + 1; d <= day; d++) {
    const odds = CLIMATE[monthOf(d) - 1]!
    const keep = chance(PURPOSE.keep, d, ax, ay) < PERSIST && odds[SKIES.indexOf(sky)]! > 0
    if (!keep) sky = drawn(d, ax, ay)
    if (d >= first) out.push(sky)
  }
  return out
}

const wet = (s: Sky) => s === "rain" || s === "downpour" || s === "snow"

/** A day's weather in an area. */
export const weatherOn = (day: number, ax: number, ay: number): Weather => {
  const days = skies(day, ax, ay, SPELL_DAYS)
  const sky = days[days.length - 1]!
  const month = monthOf(day)
  const lastFour = days.slice(-4)
  const downpours = lastFour.filter((s) => s === "downpour").length
  const wetBefore = days.slice(-5, -1).filter(wet).length
  const flood = downpours >= FLOOD_DOWNPOURS || (sky === "downpour" && wetBefore >= 3)
  const drought = !flood && month >= 4 && month <= 10 && days.filter(wet).length <= DROUGHT_WET_DAYS
  return { day, month, sky, spell: flood ? "flood" : drought ? "drought" : null, typhoon: sky === "gale" && TYPHOON_MONTHS.includes(month) }
}

/** A disaster's chance on a day of this weather, by kind. */
export const disasterOdds = (w: Weather): Record<Disaster, number> => {
  const dry = w.spell === "drought"
  const fire = 0.004 * (dry ? 5 : 1) * (w.sky === "heat" ? 2.5 : 1) * (w.sky === "gale" ? 2 : 1) * (wet(w.sky) ? 0.25 : 1)
  return {
    storm: w.sky === "gale" ? (w.typhoon ? 0.4 : 0.15) : 0,
    flood: w.spell === "flood" ? 0.2 : 0,
    frost: w.sky === "frost" || w.sky === "snow" ? 0.12 : 0,
    fire,
    pests: w.month >= 5 && w.month <= 9 && (w.sky === "rain" || w.sky === "cloudy" || w.sky === "heat") ? 0.012 : 0
  }
}

export interface Strike {
  readonly disaster: Disaster
  /** How hard it hits before any preparation, 0.3 → 1. */
  readonly severity: number
}

/** The disaster that strikes a town on a day of this weather, if any (at most one a day). */
export const disasterOn = (seed: number, w: Weather): Strike | null => {
  const odds = disasterOdds(w)
  const r = chance(PURPOSE.disaster, w.day, seed)
  let acc = 0
  for (const d of DISASTERS) {
    acc += odds[d]
    if (r < acc) return { disaster: d, severity: 0.3 + 0.7 * chance(PURPOSE.severity, w.day, seed) }
  }
  return null
}

/** How the day's weather changes growth: game time for a field's crop and a tree to ripen, as multiples. */
export type GrowthWeather = Pick<Weather, "sky"> & Partial<Pick<Weather, "spell">>
export const growthFactors = (w: GrowthWeather): { readonly field: number; readonly tree: number } => {
  if (w.sky === "frost" || w.sky === "snow") return { field: 8, tree: 2 }
  if (w.spell === "drought") return { field: 2.5, tree: 1.5 }
  if (w.spell === "flood") return { field: 1.5, tree: 1 }
  if (w.sky === "heat") return { field: 1.3, tree: 1.1 }
  if (w.sky === "rain") return { field: 0.8, tree: 0.85 }
  return { field: 1, tree: 1 }
}

/** The rule patches for a day's weather (rules are chosen per run of the engine, never saved). */
export const weatherPatches = (w: GrowthWeather | null, protection = 0, base: { readonly field: number; readonly tree: number } = shippedRules.grown): Array<RulePatch> => {
  if (!w) return []
  const raw = growthFactors(w)
  const resilience = Math.max(0, Math.min(.7, protection))
  const f = { field: raw.field > 1 ? 1 + (raw.field - 1) * (1 - resilience) : raw.field,
    tree: raw.tree > 1 ? 1 + (raw.tree - 1) * (1 - resilience) : raw.tree }
  const patches: Array<RulePatch> = []
  // AG: on the town's own land's pace (`geography.ts`), the game's when none is given.
  if (f.field !== 1) patches.push({ path: "grown.field", value: Math.round(base.field * f.field) })
  if (f.tree !== 1) patches.push({ path: "grown.tree", value: Math.round(base.tree * f.tree) })
  return patches
}
