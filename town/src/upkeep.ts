/**
 * Upkeep: what keeping a town costs, and what happens when it is not paid. The bigger a town, the
 * more each of its homes costs to keep, so a big town falls fast when its customer stops and slows
 * as it shrinks, until it is small enough for how often they use AG.
 *
 * Everything is in the town's own unit (`points.ts`): a customer earns points on each day of use, and
 * those points both grow the town (the ladder in `tiers.ts` counts them for life) and fill its
 * granary. A town keeping S homes eats U(S) = u·S^β points a day, with β = 3/2: twice the homes eat
 * 2.8 times as much (roads, water and order cost more per home in a bigger place). `u` is set so a
 * legacy reference reward feeds a 200-home city for 10 days; a smaller town far longer (an 18-home town
 * eats 0.05 points a day).
 *
 * The granary holds at most `GRANARY_DAYS` days of the earned town's upkeep; each day's upkeep comes
 * out of it. A day it cannot pay is paid in homes: κ homes fall for each point short. With nothing
 * coming in,
 *
 *   dS/dt = −κ·u·S^β   ⇒   S(t) = S₀ / (1 + ½·κ·u·√S₀·t)²,   half-life t½ = 2(√2 − 1) / (κ·u·√S₀)
 *
 * so a 200-home city halves in 9 days, an 18-home town in 30, a 6-home hamlet in 52. On a steady
 * income of I points a day, a town settles where upkeep meets income: S* = (I/u)^(1/β). Weekly use
 * keeps any town up; monthly light use keeps about 48 homes; a bigger town shrinks to that.
 *
 * Fed again, a town regains `RECOVERY_SHARE` of the homes it lost each day, but only as many as its
 * granary can feed for `STOCK_DAYS` days, and never more than it has earned: a visit a month
 * regrows it to what a month's points keep, not past it, so it does not rebuild and fall again.
 *
 * Points the full granary cannot hold go to the town's public fund (公积金): what its official spends on the
 * council sessions (fixing what the town's markers show,
 * upgrades, parks and paving) and on grain for neighbours. AG records what is spent, by day; the
 * purse never feeds the granary, so a town still declines when its customer stops.
 *
 * AG's Go service runs the same law over each customer's ledger (`backend/internal/town`); the
 * engine's `describe` publishes these numbers and sample ledgers so the two are checked against
 * each other.
 */
// Preserve the original feeding cost while rewarding heavier use more generously.
export const FEED_ANCHOR_POINTS = 6 + 20 * Math.LN2
import { householdsFor, LEGACY_MAX_HOMES, tiers, type Condition } from "./tiers.ts"

export const UPKEEP_POWER = 1.5
/** The feeding anchor: a typical day of use feeds a town of this many homes … */
export const FEED_ANCHOR_HOMES = 200
/** … for this many days. */
export const FEED_ANCHOR_DAYS = 10
/** The decline anchor: a town of this many homes, unfed, … */
export const HALF_LIFE_ANCHOR_HOMES = 18
/** … halves in this many days. */
export const HALF_LIFE_ANCHOR_DAYS = 30
/** u: points a day for one home (a town of one). */
export const UPKEEP_PER_HOME = FEED_ANCHOR_POINTS / FEED_ANCHOR_DAYS / FEED_ANCHOR_HOMES ** UPKEEP_POWER
/** κ: homes that fall for each point of upkeep the granary cannot pay. */
export const HOMES_PER_UNPAID_POINT = (2 * (Math.SQRT2 - 1)) / (UPKEEP_PER_HOME * Math.sqrt(HALF_LIFE_ANCHOR_HOMES) * HALF_LIFE_ANCHOR_DAYS)
/** The granary holds this many days of the earned town's upkeep. */
export const GRANARY_DAYS = 120
/** A fed town regains this share of its lost homes each day … */
export const RECOVERY_SHARE = 0.5
/** … only as far as its granary holds this many days of upkeep at the new size. */
export const STOCK_DAYS = 30
/** Points over this many days decide the size a town can keep (`sustainable`). */
export const SUSTAIN_WINDOW_DAYS = 30

/** Conditions by vitality (homes kept ÷ homes earned). */
export const THRIVING_VITALITY = 0.98
export const HUNGRY_VITALITY = 0.85
export const FAMINE_VITALITY = 0.4
/** Fewer homes kept than this and the last residents have gone. */
export const ABANDONED_BELOW_HOMES = 1
/** A fed town regaining at least this share of its earned homes in a day is recovering. */
export const RISING_SHARE = 0.01

/** The smallest town's homes. */
export const SMALLEST_HOMES = tiers[0]!.homes[0]

/** U(S): points a day to keep `homes` homes. */
export const upkeepFor = (homes: number): number => UPKEEP_PER_HOME * Math.max(0, homes) ** UPKEEP_POWER

/** S*: homes an income of `pointsPerDay` keeps, once the town has settled. */
export const sustainableHomes = (pointsPerDay: number): number => (Math.max(0, pointsPerDay) / UPKEEP_PER_HOME) ** (1 / UPKEEP_POWER)

/** Days an unfed town of `homes` homes takes to halve. */
export const halfLifeDays = (homes: number): number => (2 * (Math.SQRT2 - 1)) / (HOMES_PER_UNPAID_POINT * UPKEEP_PER_HOME * Math.sqrt(Math.max(1e-9, homes)))

/** Homes the engine keeps standing for `kept` homes kept up (none once abandoned). */
export const keptCap = (kept: number): number => (kept < ABANDONED_BELOW_HOMES ? 0 : Math.round(kept))

/**
 * A town's condition from its upkeep (see `maintain`). Fed: whole (`thriving`), regaining homes
 * (`recovering`), or held below what it has earned by how little it is used (`hungry`). Unfed (the
 * granary empty): `hungry`, `famine` or `ruined` by the share of homes kept.
 */
export const conditionFor = (u: { readonly started: boolean; readonly fed: boolean; readonly rising: boolean; readonly vitality: number; readonly kept: number }): Condition => {
  if (!u.started) return "thriving"
  if (u.kept < ABANDONED_BELOW_HOMES) return "abandoned"
  if (u.fed) return u.vitality >= THRIVING_VITALITY ? "thriving" : u.rising ? "recovering" : "hungry"
  return u.vitality >= HUNGRY_VITALITY ? "hungry" : u.vitality >= FAMINE_VITALITY ? "famine" : "ruined"
}

/** One day of a customer's ledger, by day number (0 is any fixed day; days without a row had no use). */
export interface LedgerDay {
  readonly day: number
  /** Points the day's use earned (`pointsOf`; 0 without use). */
  readonly points: number
  /** Points of grain neighbours sent that day. */
  readonly aid?: number
  /** Points the official spent from the purse that day (building, council sessions, aid sent). */
  readonly spent?: number
}

export interface Upkept {
  /** The customer has used AG (no upkeep is charged before the first day of use). */
  readonly started: boolean
  /** Today's upkeep is paid (from the granary and today's points so far). */
  readonly fed: boolean
  /** A fed town regaining homes today. */
  readonly rising: boolean
  /** Lifetime points (what grows the town). */
  readonly points: number
  /** Points earned today so far. */
  readonly today: number
  /** Homes the lifetime points have earned (Z). */
  readonly earned: number
  /** Homes kept up (S, fractional). */
  readonly kept: number
  /** kept ÷ earned. */
  readonly vitality: number
  /** Points in the granary: after today's ration when fed, what there is when not. */
  readonly granary: number
  /** The most the granary holds: GRANARY_DAYS days of the earned town's upkeep. */
  readonly granaryCap: number
  /** U(kept): points a day at today's size. */
  readonly upkeep: number
  /** The day the granary ran empty (unfed only). */
  readonly ranOut: number | null
  /** Homes the last SUSTAIN_WINDOW_DAYS days of the customer's own points keep, settled. */
  readonly sustainable: number
  /** Lifetime grain from neighbours, in points. */
  readonly aid: number
  /** Points in the purse (公帑) for the official to spend. */
  readonly purse: number
  /** Points spent from the purse over the last SUSTAIN_WINDOW_DAYS days. */
  readonly spent30: number
  readonly condition: Condition
}

const finite = (n: number | undefined) => (n !== undefined && Number.isFinite(n) && n > 0 ? n : 0)

/**
 * Runs the law over a customer's ledger from their first day of use to `today` (the day under way,
 * not closed: a fed town shows today's regrowth at once, an unfed one loses homes when the day
 * closes). Days are whole numbers; rows may come in any order.
 */
export const maintain = (ledger: ReadonlyArray<LedgerDay>, today: number, capacityFrom = Number.NEGATIVE_INFINITY): Upkept => {
  const rows = new Map<number, { points: number; aid: number; spent: number }>()
  let aidTotal = 0
  let lifetime = 0
  for (const row of ledger) {
    const was = rows.get(row.day) ?? { points: 0, aid: 0, spent: 0 }
    const points = finite(row.points)
    const aid = finite(row.aid)
    rows.set(row.day, { points: was.points + points, aid: was.aid + aid, spent: was.spent + finite(row.spent) })
    if (row.day <= today) {
      aidTotal += aid
      lifetime += points
    }
  }
  const first = [...rows.entries()].filter(([day, r]) => r.points > 0 && day <= today).reduce<number | null>((a, [day]) => (a === null || day < a ? day : a), null)
  if (first === null) {
    const earned = householdsFor(0)
    return {
      started: false, fed: true, rising: false, points: 0, today: 0, earned, kept: earned, vitality: 1, granary: 0,
      granaryCap: GRANARY_DAYS * upkeepFor(earned), upkeep: upkeepFor(earned), ranOut: null, sustainable: 0, aid: aidTotal,
      purse: 0, spent30: 0, condition: "thriving"
    }
  }
  let sum = 0
  let lost = 0 // D: homes lost to want of upkeep and not yet regained
  let granary = 0
  let ranOut: number | null = null
  let earned = 0
  let kept = 0
  let fed = true
  let rising = false
  let shown = 0
  let purse = 0
  for (let day = first; day <= today; day++) {
    const row = rows.get(day)
    sum += row?.points ?? 0
    // An existing customer's history was maintained at the released 240-home limit. Only
    // adoption and later days incur the new entitlement, including when replayed next year.
    // Households, core and districts: the higher the level, the more it takes to keep (owner, 9 December).
    earned = day < capacityFrom ? Math.min(LEGACY_MAX_HOMES, householdsFor(sum)) : householdsFor(sum)
    // Re-denominate existing losses once at adoption. Otherwise a fully abandoned old
    // 240-home city would spontaneously regain 80 unfunded homes when its ceiling rises.
    if (day === capacityFrom && earned > LEGACY_MAX_HOMES) lost *= earned / LEGACY_MAX_HOMES
    kept = Math.max(0, earned - lost)
    const upkeep = upkeepFor(kept)
    const store = granary + (row?.points ?? 0) + (row?.aid ?? 0)
    // A hair short (floating point) is not short.
    if (store >= upkeep - 1e-9) {
      // What the full granary cannot hold goes to the purse.
      purse += Math.max(0, store - upkeep - GRANARY_DAYS * upkeepFor(earned))
      purse = Math.max(0, purse - (row?.spent ?? 0))
      granary = Math.min(Math.max(0, store - upkeep), GRANARY_DAYS * upkeepFor(earned))
      let next = earned - lost * (1 - RECOVERY_SHARE)
      if (next > kept) next = Math.max(kept, Math.min(next, (granary / (STOCK_DAYS * UPKEEP_PER_HOME)) ** (1 / UPKEEP_POWER)))
      rising = next - kept >= RISING_SHARE * earned
      lost = Math.max(0, earned - next)
      kept = next
      fed = true
      ranOut = null
      shown = granary
    } else {
      fed = false
      rising = false
      ranOut ??= day
      shown = store
      purse = Math.max(0, purse - (row?.spent ?? 0))
      // The day under way is not over: its homes fall when it closes (if nothing comes in first).
      if (day === today) break
      lost = Math.min(earned, lost + HOMES_PER_UNPAID_POINT * (upkeep - store))
      granary = 0
    }
  }
  let window = 0
  let spent30 = 0
  for (let day = today - SUSTAIN_WINDOW_DAYS + 1; day <= today; day++) {
    window += rows.get(day)?.points ?? 0
    spent30 += rows.get(day)?.spent ?? 0
  }
  const vitality = earned > 0 ? Math.min(1, kept / earned) : 1
  return {
    started: true, fed, rising, points: lifetime, today: rows.get(today)?.points ?? 0, earned, kept, vitality, granary: shown,
    granaryCap: GRANARY_DAYS * upkeepFor(earned), upkeep: upkeepFor(kept), ranOut,
    sustainable: sustainableHomes(window / SUSTAIN_WINDOW_DAYS), aid: aidTotal, purse, spent30,
    condition: conditionFor({ started: true, fed, rising, vitality, kept })
  }
}
