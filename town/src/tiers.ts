/**
 * 用量小镇's ladder: lifetime points (the town's own unit, earned by using AG: see `points.ts`)
 * decide a town's tier, its official (who governs it on the customer's behalf), its seat of
 * government, how many homes it may have, and how many minutes of building it has earned. Using AG
 * grows a town; money alone never does, and top-ups never count.
 *
 * Seats of government carry the period names the owner chose (队部, 大队部, 镇委, 市委).
 *
 * Thresholds and within-tier construction now follow meaningful volume. Typical reference use
 * reaches Village in two active days, Town in 18 and City in 175. Heavier use arrives sooner.
 * Infrastructure and building quality continue developing beyond the finite housing footprint.
 */

export type TierIndex = 0 | 1 | 2 | 3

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
  /** The game's own rank the tier is shown as (0 hamlet … 3 city). */
  readonly rank: TierIndex
  /** Homes the official may build at the start and at the end of the tier. */
  readonly homes: readonly [number, number]
  /** Minutes of building earned at the start and at the end of the tier. */
  readonly minutes: readonly [number, number]
}

export const tiers: ReadonlyArray<Tier> = [
  {
    index: 0, from: 0,
    settlement: { zh: "聚落", en: "Hamlet" }, official: { zh: "组长", en: "Group head" }, seat: { zh: "队部", en: "Team office" },
    suffix: "屯", hall: 0, rank: 0, homes: [8, 36], minutes: [4, 18]
  },
  {
    index: 1, from: 150,
    settlement: { zh: "村庄", en: "Village" }, official: { zh: "村书记", en: "Village secretary" }, seat: { zh: "大队部", en: "Brigade office" },
    suffix: "村", hall: 1, rank: 1, homes: [36, 84], minutes: [18, 45]
  },
  {
    index: 2, from: 1_500,
    settlement: { zh: "城镇", en: "Town" }, official: { zh: "镇长", en: "Town head" }, seat: { zh: "镇委", en: "Town committee" },
    suffix: "镇", hall: 2, rank: 2, homes: [84, 160], minutes: [45, 85]
  },
  {
    index: 3, from: 15_000,
    settlement: { zh: "城市", en: "City" }, official: { zh: "市长", en: "Mayor" }, seat: { zh: "市委", en: "City committee" },
    suffix: "市", hall: 2, rank: 3, homes: [160, 240], minutes: [85, 192.5]
  }
]

const clean = (points: number) => Math.max(0, Number.isFinite(points) ? points : 0)

export const tierOf = (points: number): Tier => {
  const v = clean(points)
  let found = tiers[0]!
  for (const tier of tiers) if (v >= tier.from) found = tier
  return found
}

/** Linear progress within a tier; a city continues until physical construction limits. */
export const progressFor = (points: number): number => {
  const v = clean(points)
  const tier = tierOf(v)
  const next = tiers[tier.index + 1]
  return Math.max(0, (v - tier.from) / ((next?.from ?? tier.from * 2) - tier.from))
}

const lerp = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t

/** First capacity stage: enough earned work for the existing city's service lanes and infill. */
export const MAX_MINUTES = 300
/** A bounded first expansion on the original land; larger districts remain a separate stage. */
export const MAX_HOMES = 320
/** The released pre-expansion entitlement, used only for upkeep before adoption. */
export const LEGACY_MAX_HOMES = 240

/** Minutes of building lifetime points have earned; never less for more. */
export const minutesFor = (points: number): number => {
  const tier = tierOf(points)
  const t = progressFor(points)
  return Math.min(MAX_MINUTES, lerp(tier.minutes, tier.index === 3 ? t : Math.min(1, t)))
}

/** Homes the official may build for lifetime points; never fewer for more. */
export const homesFor = (points: number): number => {
  const tier = tierOf(points)
  const t = progressFor(points)
  return Math.min(MAX_HOMES, Math.round(lerp(tier.homes, tier.index === 3 ? t : Math.min(1, t))))
}

/**
 * A town's condition, from its upkeep (see `upkeep.ts`): `founding` until the engine has made it;
 * fed, `thriving` (all it has earned kept up) or `recovering` (regaining homes); unfed or held
 * below what it has earned, `hungry`, `famine` or `ruined` by the share of homes kept; and
 * `abandoned` with less than a home left.
 */
export type Condition = "founding" | "thriving" | "recovering" | "hungry" | "famine" | "ruined" | "abandoned"
