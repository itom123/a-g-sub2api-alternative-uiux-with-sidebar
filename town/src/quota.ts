/**
 * 编制: how many of each facility a town may run. Every limit the town page shows is one the engine
 * keeps: the official never builds past it (`mayor.ts`), each engine call closes what stands over it
 * (`engine.ts`: building sites first, then idle works, then the farthest from the hall), and a
 * player's own building is refused at it.
 *
 * The three AG ratings are quotas too. 工业 N 级 allows N heavy works (the mine and the smithy): a town at
 * 工业 0 级 has neither and buys or trades its tools. 水利 adds farms (irrigation). 电力 runs drainage
 * pumps (`environment.ts`). Caps grow with the homes the town has built, so a town that shrinks closes
 * what it can no longer staff or feed.
 *
 * Original AG balance, calibrated on the live towns of 8 December 2026 so food and cloth still flow:
 * the chain ratios are the official's own (a bakery for about 16 homes, a weaver for about 14).
 */
import type { KindId } from "../inkline/src/game/content/index.ts"

/** The period's words for the three sectors: 农林牧渔, 工矿制造, 供销与公共服务. */
export type Sector = 1 | 2 | 3
/** Every facility the quota governs: all kinds but the town hall, which stands outside it. */
export type FacilityKind = Exclude<KindId, "townhall">

export const SECTOR: Readonly<Record<FacilityKind, Sector>> = {
  farm: 1, sheep: 1, fishery: 1, lumberjack: 1, forester: 1,
  quarry: 2, mine: 2, sawmill: 2, smithy: 2, mill: 2, bakery: 2, smokehouse: 2, weaver: 2, carpenter: 2,
  market: 3, warehouse: 3, granary: 3, chapel: 3, firewatch: 3, healer: 3, hospital: 3, watchhouse: 3, builder: 3
}

/** Heavy works: what 工业 N 级 counts. */
export const HEAVY: ReadonlySet<FacilityKind> = new Set<FacilityKind>(["mine", "smithy"])

/**
 * Kinds that share one cap, the first kind's: a healer and a hospital both serve health, and a mine
 * and a smithy are both heavy works, together no more than 工业's level. A group's excess falls on its
 * later kinds first: a smithy is kept before a mine (tools are what a town is short of; ore can be bought).
 */
export const GROUPS: ReadonlyArray<{ readonly id: "health" | "heavy"; readonly kinds: ReadonlyArray<FacilityKind> }> = [
  { id: "health", kinds: ["healer", "hospital"] },
  { id: "heavy", kinds: ["smithy", "mine"] }
]

export interface Ratings {
  readonly waterworks: number
  readonly power: number
  readonly industry: number
}

export interface QuotaInput {
  /** Homes built (standing or rising): the town's size. */
  readonly homes: number
  /** Facilities standing or rising, town hall excluded (the builder's cap counts them). */
  readonly buildings: number
  /** The ratings the town has actually built (`development.ts`). */
  readonly ratings: Ratings
  /** Facilities of each kind, standing or rising. */
  readonly counts: Partial<Record<KindId, number>>
}

export type Caps = Readonly<Record<FacilityKind, number>>

const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)

/**
 * The cap for each kind. Chain caps read the upstream kind's count within its own cap (a mill for
 * each farm the town may keep, not for each farm that stands over quota).
 */
export const capsFor = (q: QuotaInput): Caps => {
  const h = whole(q.homes)
  const r = { waterworks: whole(q.ratings.waterworks), power: whole(q.ratings.power), industry: whole(q.ratings.industry) }
  const n = (k: KindId) => whole(q.counts[k] ?? 0)
  const kept = (k: FacilityKind, cap: number) => Math.min(n(k), cap)

  const farm = 1 + Math.floor(h / 10) + r.waterworks
  const sheep = 1 + Math.floor(h / 12)
  const fishery = 1 + Math.floor(h / 20)
  const lumberjack = 1 + Math.floor(h / 40)
  const health = 1 + Math.floor(h / 40)
  const mill = Math.min(kept("farm", farm), 1 + Math.floor(h / 30))
  return {
    farm,
    sheep,
    fishery,
    lumberjack,
    forester: Math.max(1, kept("lumberjack", lumberjack)),
    quarry: 1 + Math.floor(h / 80),
    sawmill: 1 + Math.floor(h / 80),
    // The heavy group's cap is the smithy's (its first kind): 工业's level, mines and smithies together.
    smithy: r.industry,
    mine: r.industry,
    mill,
    bakery: Math.min(kept("mill", mill) + 1, 1 + Math.floor(h / 24)),
    smokehouse: Math.floor(kept("fishery", fishery) / 3),
    weaver: Math.min(kept("sheep", sheep), 1 + Math.floor(h / 30)),
    carpenter: 1 + Math.floor(h / 120),
    market: 1 + Math.floor(h / 30),
    warehouse: Math.floor(h / 25),
    granary: h >= 40 ? 1 + Math.floor(h / 70) : 0,
    chapel: 1 + Math.floor(h / 35),
    firewatch: 1 + Math.floor(h / 30),
    healer: health,
    hospital: health,
    watchhouse: 1 + Math.floor(h / 40),
    builder: 1 + Math.floor((h + whole(q.buildings)) / 80)
  }
}

/** The cap a group of kinds shares, or null for a kind in no group. */
export const groupOf = (kind: FacilityKind) => GROUPS.find((g) => g.kinds.includes(kind)) ?? null

/** Whether one more of `kind` keeps the town within its 编制. */
export const allows = (caps: Caps, counts: Partial<Record<KindId, number>>, kind: KindId): boolean => {
  if (kind === "townhall") return false
  const n = (k: KindId) => whole(counts[k] ?? 0)
  if (n(kind) + 1 > caps[kind]) return false
  const group = groupOf(kind)
  if (group && group.kinds.reduce((sum, k) => sum + n(k), 0) + 1 > caps[group.kinds[0]!]) return false
  return true
}

/**
 * How many of each kind stand over quota. A group's excess falls on its later kinds first (a healer
 * is kept before a hospital is, being the cheaper to run), within each kind's own cap.
 */
export const excessOf = (caps: Caps, counts: Partial<Record<KindId, number>>): Partial<Record<FacilityKind, number>> => {
  const out: Partial<Record<FacilityKind, number>> = {}
  const n = (k: KindId) => whole(counts[k] ?? 0)
  for (const kind of Object.keys(SECTOR) as Array<FacilityKind>) {
    const over = n(kind) - caps[kind]
    if (over > 0) out[kind] = over
  }
  for (const group of GROUPS) {
    const cap = caps[group.kinds[0]!]
    let over = group.kinds.reduce((sum, k) => sum + n(k) - (out[k] ?? 0), 0) - cap
    for (const k of [...group.kinds].reverse()) {
      if (over <= 0) break
      const left = n(k) - (out[k] ?? 0)
      const take = Math.min(left, over)
      if (take > 0) out[k] = (out[k] ?? 0) + take
      over -= take
    }
  }
  return out
}

export interface QuotaKind {
  readonly kind: FacilityKind
  readonly sector: Sector
  readonly used: number
  readonly cap: number
}

export interface QuotaSummary {
  readonly version: 1
  /** Every facility kind, in the game's own order. */
  readonly kinds: ReadonlyArray<QuotaKind>
  /** The three sectors' totals. */
  readonly sectors: ReadonlyArray<{ readonly sector: Sector; readonly used: number; readonly cap: number }>
  /** What each rating allows: heavy works (工业), drainage pumps (电力), extra farms (水利). */
  readonly ratings: {
    readonly industry: { readonly level: number; readonly heavy: number; readonly heavyCap: number }
    readonly power: { readonly level: number }
    readonly waterworks: { readonly level: number; readonly farms: number }
  }
}

/** The 编制 the town page reads: used and cap for each kind, each sector, and each rating. */
export const quotaSummary = (q: QuotaInput, order: ReadonlyArray<KindId>): QuotaSummary => {
  const caps = capsFor(q)
  const used = (k: KindId) => whole(q.counts[k] ?? 0)
  const kinds = order.filter((k): k is FacilityKind => k !== "townhall" && k in SECTOR)
    .map((kind) => ({ kind, sector: SECTOR[kind], used: used(kind), cap: caps[kind] }))
  // A group's shared cap counts once in its sector.
  const counted = new Set<FacilityKind>()
  const sectors = ([1, 2, 3] as const).map((sector) => {
    let cap = 0, sum = 0
    for (const k of kinds) {
      if (k.sector !== sector) continue
      sum += k.used
      const group = groupOf(k.kind)
      if (group) {
        if (counted.has(group.kinds[0]!)) continue
        counted.add(group.kinds[0]!)
        cap += caps[group.kinds[0]!]
      } else cap += k.cap
    }
    return { sector, used: sum, cap }
  })
  const heavy = kinds.filter((k) => HEAVY.has(k.kind))
  return {
    version: 1,
    kinds,
    sectors,
    ratings: {
      industry: { level: whole(q.ratings.industry), heavy: heavy.reduce((s, k) => s + k.used, 0), heavyCap: caps.smithy },
      power: { level: whole(q.ratings.power) },
      waterworks: { level: whole(q.ratings.waterworks), farms: whole(q.ratings.waterworks) }
    }
  }
}
