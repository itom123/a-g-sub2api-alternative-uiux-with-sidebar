/**
 * 用量小镇's ladder: lifetime points (the town's own unit, earned by using AG: see `points.ts`)
 * decide a town's tier, its official (who governs it on the customer's behalf), its seat of
 * government, how many households it has earned, and how many minutes of building its core has
 * earned. Using AG grows a town; money alone never does, and top-ups never count.
 *
 * Seats of government carry the period names the owner chose (队部, 大队部, 镇委, 市委); every city level
 * keeps 市长 and 市委.
 *
 * Twelve levels (owner, 8 December 2026: "at least 12 levels … to allow users to grow further"). The
 * first four keep their thresholds, so no existing town moves; eight more go past the old city, to a
 * million points. Typical reference use reaches Village in two active days, Town in 18 and City in
 * 175; the top levels take years of heavy use.
 *
 * Two measures grow with them:
 * - `homes` and `minutes`: the core (城区), the island Inkline simulates home by home. Its curve is the
 *   one the released ladder had (240 homes at 30,000 points, 320 by 45,000), continued by the Large
 *   city row and capped by its land (`MAX_HOMES`).
 * - `households`: every household the town has earned, core and districts (片区) together. Up to the
 *   city they are the core's homes; past it, the districts take what the core's plots cannot hold.
 *   Upkeep counts households, so the higher the level, the more it takes to keep (`upkeep.ts`).
 */

export type TierIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11

export interface Words {
  readonly zh: string
  readonly en: string
}

export interface Tier {
  readonly index: TierIndex
  /** Lifetime points at which the tier begins. */
  readonly from: number
  readonly settlement: Words
  /** The official who runs the town: builds, trades with neighbours, keeps what upkeep allows. */
  readonly official: Words
  /** The seat of government (the town hall at this tier's level of upgrade). */
  readonly seat: Words
  /** Suffix of the town's generated name at this tier: 青溪屯, 青溪村, 青溪镇, 青溪市. */
  readonly suffix: string
  /** The town hall's level of upgrade the tier stands at: 0 town hall, 1 guildhall, 2 city hall. */
  readonly hall: 0 | 1 | 2
  /** The game's own rank the tier is shown as (0 hamlet … 3 city; every city level is the game's city). */
  readonly rank: 0 | 1 | 2 | 3
  /** Core homes the official may build at the start and at the end of the tier (the island's own curve). */
  readonly homes: readonly [number, number]
  /** Minutes of core building earned at the start and at the end of the tier. */
  readonly minutes: readonly [number, number]
  /** Households earned at the start and at the end of the tier, core and districts together. */
  readonly households: readonly [number, number]
}

const city = { official: { zh: "市长", en: "Mayor" }, seat: { zh: "市委", en: "City committee" }, suffix: "市", hall: 2, rank: 3 } as const
/** Past the old city the core is full: its homes and minutes stay at their caps. */
const full = { homes: [320, 320], minutes: [300, 300] } as const

export const tiers: ReadonlyArray<Tier> = [
  {
    index: 0, from: 0,
    settlement: { zh: "聚落", en: "Hamlet" }, official: { zh: "组长", en: "Group head" }, seat: { zh: "队部", en: "Team office" },
    suffix: "屯", hall: 0, rank: 0, homes: [8, 36], minutes: [4, 18], households: [8, 36]
  },
  {
    index: 1, from: 150,
    settlement: { zh: "村庄", en: "Village" }, official: { zh: "村书记", en: "Village secretary" }, seat: { zh: "大队部", en: "Brigade office" },
    suffix: "村", hall: 1, rank: 1, homes: [36, 84], minutes: [18, 45], households: [36, 84]
  },
  {
    index: 2, from: 1_500,
    settlement: { zh: "城镇", en: "Town" }, official: { zh: "镇长", en: "Town head" }, seat: { zh: "镇委", en: "Town committee" },
    suffix: "镇", hall: 2, rank: 2, homes: [84, 160], minutes: [45, 85], households: [84, 160]
  },
  { index: 3, from: 15_000, settlement: { zh: "城市", en: "City" }, ...city, homes: [160, 240], minutes: [85, 192.5], households: [160, 240] },
  // The released city's core curve continues through the Large city (80 homes and 107.5 minutes for every
  // 15,000 points), so the core reaches its 320 homes at 45,000 points exactly as before.
  { index: 4, from: 30_000, settlement: { zh: "大城市", en: "Large city" }, ...city, homes: [240, 400], minutes: [192.5, 407.5], households: [240, 900] },
  { index: 5, from: 60_000, settlement: { zh: "特大城市", en: "Megacity" }, ...city, ...full, households: [900, 1_800] },
  { index: 6, from: 100_000, settlement: { zh: "超大城市", en: "Super-metropolis" }, ...city, ...full, households: [1_800, 3_500] },
  { index: 7, from: 160_000, settlement: { zh: "大都会", en: "Metropolis" }, ...city, ...full, households: [3_500, 7_000] },
  { index: 8, from: 250_000, settlement: { zh: "城市群", en: "Conurbation" }, ...city, ...full, households: [7_000, 14_000] },
  { index: 9, from: 400_000, settlement: { zh: "巨构都市", en: "Megastructure city" }, ...city, ...full, households: [14_000, 28_000] },
  { index: 10, from: 650_000, settlement: { zh: "穹顶城", en: "Arcology" }, ...city, ...full, households: [28_000, 56_000] },
  { index: 11, from: 1_000_000, settlement: { zh: "终极城景", en: "Ultimate cityscape" }, ...city, ...full, households: [56_000, 100_000] }
]

const clean = (points: number) => Math.max(0, Number.isFinite(points) ? points : 0)

export const tierOf = (points: number): Tier => {
  const v = clean(points)
  let found = tiers[0]!
  for (const tier of tiers) if (v >= tier.from) found = tier
  return found
}

/** Linear progress within a tier; the last tier continues past its end (to its caps). */
export const progressFor = (points: number): number => {
  const v = clean(points)
  const tier = tierOf(v)
  const next = tiers[tier.index + 1]
  return Math.max(0, (v - tier.from) / ((next?.from ?? tier.from * 2) - tier.from))
}

const lerp = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t
const LAST = tiers.length - 1

/** First capacity stage: enough earned work for the existing city's service lanes and infill. */
export const MAX_MINUTES = 300
/** A bounded first expansion on the original land; the districts hold the rest. */
export const MAX_HOMES = 320
/** The released pre-expansion entitlement, used only for upkeep before adoption. */
export const LEGACY_MAX_HOMES = 240
/** The most households a town holds, core and districts together. */
export const MAX_HOUSEHOLDS = 100_000

/** Minutes of core building lifetime points have earned; never less for more. */
export const minutesFor = (points: number): number => {
  const tier = tierOf(points)
  const t = progressFor(points)
  return Math.min(MAX_MINUTES, lerp(tier.minutes, tier.index === LAST ? t : Math.min(1, t)))
}

/** Core homes the official may build for lifetime points; never fewer for more. */
export const homesFor = (points: number): number => {
  const tier = tierOf(points)
  const t = progressFor(points)
  return Math.min(MAX_HOMES, Math.round(lerp(tier.homes, tier.index === LAST ? t : Math.min(1, t))))
}

/** Households lifetime points have earned, core and districts; the core's homes until the city is full. */
export const householdsFor = (points: number): number => {
  const tier = tierOf(points)
  const t = progressFor(points)
  return Math.min(MAX_HOUSEHOLDS, Math.round(lerp(tier.households, tier.index === LAST ? t : Math.min(1, t))))
}

/**
 * A town's condition, from its upkeep (see `upkeep.ts`): `founding` until the engine has made it;
 * fed, `thriving` (all it has earned kept up) or `recovering` (regaining homes); unfed or held
 * below what it has earned, `hungry`, `famine` or `ruined` by the share of homes kept; and
 * `abandoned` with less than a home left.
 */
export type Condition = "founding" | "thriving" | "recovering" | "hungry" | "famine" | "ruined" | "abandoned"
