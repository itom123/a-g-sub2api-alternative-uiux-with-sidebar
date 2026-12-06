/**
 * The official's temperament (脾气). Each official who takes office (at every new tier, and at every
 * change of term, about a season) has one, drawn from the town's seed, and it decides how they run
 * the town between the customer's growth: how closely they watch it, how they spend its public fund
 * (公积金), whether they prepare for bad weather, how they deal with neighbours, and how often they
 * get things wrong. Use always grows the town; the official decides how well it is kept.
 *
 * Every trait is 0 → 1. A temperament has its strengths and its failings: a careless official
 * misses things, a hasty one fixes fast and makes mistakes, a showy one spends on parks and skimps
 * on fire watches, a tight-fisted one keeps the fund full and lets things wait, a soft-hearted one
 * gives to neighbours what the town could use. AG's Go service draws the same official (`chance.ts`).
 */
import { chance, PURPOSE } from "./chance.ts"
import type { TierIndex } from "./tiers.ts"

export type TemperamentId = "handsOn" | "steady" | "shrewd" | "softHearted" | "hasty" | "showy" | "careless" | "tightFisted"

export interface Temperament {
  readonly id: TemperamentId
  readonly zh: string
  readonly en: string
  /** Notices problems, holds huddles on time, mends and rebuilds promptly. */
  readonly diligence: number
  /** Keeps the fund for a rainy day: a bigger reserve, less on show. */
  readonly thrift: number
  /** Prepares for bad weather and keeps fire watches. */
  readonly foresight: number
  /** Acts fast: more mistakes when not careful. */
  readonly boldness: number
  /** Spends on parks, paving and statues. */
  readonly vanity: number
  /** Gives to neighbours: gifts, grain, help after a disaster. */
  readonly generosity: number
  /** Drives a good bargain with neighbours. */
  readonly shrewdness: number
  /** How often the temperament is drawn, against the others. */
  readonly weight: number
}

export const temperaments: ReadonlyArray<Temperament> = [
  { id: "handsOn", zh: "实干", en: "Hands-on", diligence: 0.9, thrift: 0.5, foresight: 0.6, boldness: 0.55, vanity: 0.2, generosity: 0.5, shrewdness: 0.5, weight: 14 },
  { id: "steady", zh: "稳当", en: "Steady", diligence: 0.75, thrift: 0.7, foresight: 0.9, boldness: 0.2, vanity: 0.15, generosity: 0.5, shrewdness: 0.45, weight: 14 },
  { id: "shrewd", zh: "精明", en: "Shrewd", diligence: 0.7, thrift: 0.6, foresight: 0.6, boldness: 0.5, vanity: 0.25, generosity: 0.3, shrewdness: 0.9, weight: 13 },
  { id: "softHearted", zh: "老好人", en: "Soft-hearted", diligence: 0.6, thrift: 0.25, foresight: 0.5, boldness: 0.3, vanity: 0.3, generosity: 0.95, shrewdness: 0.2, weight: 13 },
  { id: "hasty", zh: "急性子", en: "Hasty", diligence: 0.6, thrift: 0.3, foresight: 0.3, boldness: 0.9, vanity: 0.35, generosity: 0.5, shrewdness: 0.4, weight: 12 },
  { id: "showy", zh: "好面子", en: "Showy", diligence: 0.5, thrift: 0.2, foresight: 0.35, boldness: 0.6, vanity: 0.95, generosity: 0.55, shrewdness: 0.4, weight: 12 },
  { id: "careless", zh: "马大哈", en: "Careless", diligence: 0.3, thrift: 0.4, foresight: 0.2, boldness: 0.5, vanity: 0.4, generosity: 0.6, shrewdness: 0.3, weight: 10 },
  { id: "tightFisted", zh: "抠门", en: "Tight-fisted", diligence: 0.6, thrift: 0.95, foresight: 0.65, boldness: 0.2, vanity: 0.1, generosity: 0.1, shrewdness: 0.7, weight: 12 }
]

/**
 * The official AG used before temperaments (and still uses when the engine is given no calendar
 * day: tests and scripts): notices everything, never slips, keeps no reserve.
 */
export const IDEAL: Temperament = { id: "handsOn", zh: "实干", en: "Hands-on", diligence: 1, thrift: 0, foresight: 1, boldness: 0, vanity: 0.2, generosity: 0.5, shrewdness: 0.5, weight: 0 }

/** Days in an official's term: a new official takes office about every season. */
export const TERM_DAYS = 91

/** The term a calendar day falls in for a town (each town's terms start on a day of its own). */
export const termOf = (seed: number, day: number): number => Math.floor((Math.trunc(day) + ((seed >>> 0) % TERM_DAYS)) / TERM_DAYS)

/** The first calendar day of a town's term. */
export const termStart = (seed: number, term: number): number => term * TERM_DAYS - ((seed >>> 0) % TERM_DAYS)

/** The temperament of the official in office for a tier and term. */
export const temperamentOf = (seed: number, tier: TierIndex, term: number): Temperament => {
  const total = temperaments.reduce((n, t) => n + t.weight, 0)
  const r = chance(PURPOSE.temperament, seed, tier, term) * total
  let acc = 0
  for (const t of temperaments) {
    acc += t.weight
    if (r < acc) return t
  }
  return temperaments[0]!
}

/** The share of the public fund an official keeps back from a huddle's spending. */
export const reserveShare = (t: Temperament): number => Math.min(0.9, 0.55 * t.thrift + 0.25 * t.foresight * t.thrift)

/** The chance an official notices one marker in a huddle. */
export const noticeChance = (t: Temperament): number => 0.4 + 0.6 * t.diligence

/** The chance an official gets one remedy wrong. */
export const slipChance = (t: Temperament): number => (t.weight === 0 ? 0 : 0.03 + 0.25 * t.boldness * (1 - t.diligence))

/** Game minutes of rebuilding after a disaster an official manages in one huddle. */
export const rebuildPace = (t: Temperament): number => 0.5 + 2.5 * t.diligence

/** Whether the official keeps fire watches, healers and watch houses. */
export const keepsWatches = (t: Temperament): boolean => t.foresight >= 0.3 && t.vanity < 0.9

/** How much an official's preparation softens a disaster (1: not at all). */
export const preparedFactor = (t: Temperament): number => 1 - 0.45 * t.foresight

/** Hours between huddles an official holds while the town shows markers. */
export const huddleHours = (t: Temperament): number => 4 + 8 * (1 - t.diligence)
