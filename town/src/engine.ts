import { developmentOf } from "./development.ts"
import { requireSaveWriter, writerRequirement } from "./save-writer.ts"
import { capacityAdoption } from "./capacity.ts"
import { environmentRates, environmentSummary, settleEnvironment, type EnvironmentState } from "./environment.ts"
import { pumpDebit, withdrawPumpSupply } from "./pump-supply.ts"
import { allows, capsFor, excessOf, quotaSummary, type FacilityKind, type QuotaSummary, type Ratings } from "./quota.ts"
import { applyCommands, controlOf, controlSummary, officialMay, pruneMarks, REPAIR_PLANKS, type Command, type ControlSummary, type Domain, type Receipt } from "./commands.ts"
import { campaignOn, FRESH, ideologyOf, ideologySummary, noteRaids, settleEvents, withIdeology, type DayEvent, type Ideology, type IdeologySummary } from "./events.ts"
import { constructionPlan, CONSTRUCTION_STEP_MINUTES, operationPlan, OPERATION_REAL_HOUR_MS, type OperationClock } from "./clocks.ts"

/**
 * The engine: advances one customer's town from what AG knows about them, and nothing else.
 * Same input, same town: the simulation replays exactly, and nothing here reads the clock or
 * chance. The Go service calls it through `cli.ts` and keeps the result.
 *
 * What moves a town:
 * - Using AG earns points (`points.ts`); lifetime points earn minutes of building (`minutesFor`) and
 *   homes (`homesFor`), and the official builds within them. Tiers raise the game's rank and the
 *   seat of government.
 * - Upkeep (`upkeep.ts`, run by AG over the customer's ledger) decides how many of those homes the
 *   town keeps up. Homes beyond that fall into ruin, the farthest from the town hall first, with the
 *   town's other buildings in proportion; the minutes of building they stood for are owed back.
 * - An empty granary halts the town's work. Fed again, the official reopens the works, clears the
 *   ruins and rebuilds, with those owed minutes, as many homes as upkeep keeps.
 * - The town's public fund (公积金: the customer's points beyond what the granary holds, kept by AG) pays
 *   for the official's huddles (碰头会, council sessions), where
 *   it tends what the town's "!" markers and upgrade arrows show (reopening works, buying what a
 *   workshop waits on, selling what piles up, closing what nobody can staff or work, upgrading) and
 *   lays parks and paving, without building anything new. Each session goes in the journal.
 * - Neighbours' trade arrives as goods in the town hall's store (see the Go region tick).
 * - The weather (`weather.ts`, given the calendar day) makes crops and woods grow faster or slower,
 *   and now and then brings a disaster: a fire, a storm, a flood, frost or pests. What falls is owed
 *   back as minutes of rebuilding, which the official spends in its huddles.
 * - The official has a temperament (`temperament.ts`): it decides what the official notices in a
 *   huddle, the mistakes it makes, what it keeps back from the fund, whether it keeps fire watches,
 *   how well it prepares for bad weather and how fast it rebuilds. Growth the customer's use has
 *   earned is built whoever is in office.
 * - The town's 编制 (`quota.ts`) is a real limit: the official builds no kind past its cap, and each
 *   call closes what stands over it (sites first, then idle works, then the farthest from the hall),
 *   so a town that shrinks closes what it can no longer staff or feed.
 *
 * The engine's only chance is `chance.ts`: a pure function of the seed, the day and the game step.
 */
import { condition as wear, CONDITION_MAX, goodIds, goods, kindOrder, kinds, lands, RISK_MAX, step, type Amounts, type CharterValue, type GoodId, type KindId } from "../inkline/src/game/content/index.ts"
import type { Edit } from "../inkline/src/game/edits.ts"
import { headless, type Headless, type Snapshot } from "../inkline/src/game/headless.ts"
import type { Rules } from "../inkline/src/game/rules/config.ts"
import { SAVE_FORMAT, SAVE_VERSION } from "../inkline/src/platform/save.ts"
import { createMayor, read, type World } from "./mayor.ts"
import { nameOf } from "./names.ts"
import { draws, PURPOSE } from "./chance.ts"
import { collapseRules, fedRules } from "./rules.ts"
import { IDEAL, keepsWatches, noticeChance, preparedFactor, rebuildPace, reserveShare, slipChance, temperamentOf, temperaments, termOf, type Temperament, type TemperamentId } from "./temperament.ts"
import { homesFor, householdsFor, minutesFor, tierOf, tiers, type TierIndex } from "./tiers.ts"
import { metroOf, type Metro } from "./metro.ts"
import { geographyOf, geographyPatches, type Geography, type GeographyFacts, type Livelihood } from "./geography.ts"
import { applyLand, landPlanOf, landSummary, type LandPlan, type LandSummary } from "./landplan.ts"
import { keptCap, THRIVING_VITALITY } from "./upkeep.ts"
import { disasterOn, weatherOn, weatherPatches, type Disaster, type Sky, type Strike, type Weather } from "./weather.ts"

/** Every customer's island: large, fair land (room for a city), a 90-minute term stood again and again. */
export const CHARTER = { size: "large", term: 90, land: "fair" } as const satisfies Omit<CharterValue, "seed">

/** The official looks at the town every five game seconds, as the balance bot does. */
const DECIDE_SECONDS = 5
/** Game minutes one call may simulate (about a second of CPU each): the service calls again until `done`. */
export const DEFAULT_BUDGET_MINUTES = 15
/** Game minutes a seat of government's raising is given to finish once its materials are granted. */
const RAISING_MINUTES = 5
/** Rebuilding goes a game minute at a time, so it stops as soon as the homes upkeep allows stand. */
const REBUILD_STEP_MINUTES = 1
/**
 * Rebuilding pauses after a game minute without a new home: the official builds homes a few at a
 * time and only with room for them under the cap, so it stops a little short of it. The minutes not
 * spent stay owed until upkeep allows more homes (rather than going on workshops the town did not
 * have before its fall).
 */
const STALL_MINUTES = 1
/** Game coins the official draws from the purse for each point (a new town on fair land starts with 1,100). */
export const COINS_PER_POINT = 50
/** Game minutes a council session governs after its remedies: policy, upgrades, parks and paving, nothing new. */
const COUNCIL_MINUTES = 1
/** Game minutes the town lives through a disaster (crews fight a fire, the official looks on). */
const DISASTER_MINUTES = 1
/** At most this many more minutes, a quarter at a time, until no fire still burns (a save never holds a fire). */
const FIRE_SETTLE_MINUTES = 2
/** Game minutes of rebuilding owed for each home or building a disaster brings down. */
const REBUILD_PER_LOSS = 0.35
/** Days back a call catches up on disasters it has not yet applied (a town nobody looked at for a while). */
const CATCH_UP_DAYS = 3
/** Planks a repair takes. */
/** Statuses the town draws its "!" over (Inkline's `problemOf`). */
const PROBLEM_STATUSES: ReadonlySet<string> = new Set(["unconnected", "unstaffed", "blocked", "paused", "starved"])
const PRODUCTIVE_KINDS: ReadonlySet<KindId> = new Set(["farm", "mill", "bakery", "fishery", "smokehouse", "lumberjack", "forester", "sawmill", "quarry", "mine", "sheep", "weaver", "smithy", "carpenter"])
// "blocked" is an output store being full (work.ts), not a disconnected or unstaffed factory.
// Successful production filling its warehouse must not reduce the town's operational capacity.
const INOPERATIVE_STATUSES: ReadonlySet<string> = new Set(["unconnected", "unstaffed", "paused", "starved"])

export interface AdvanceInput {
  /** The island's seed: fixed for the customer's life (an HMAC of their id, made by AG). */
  readonly seed: number
  /** The town's name stem, unique in the region (AG chooses it at founding); the seed's own if absent. */
  readonly stem?: string
  /** The town as last saved (a save file's text), or null to found it. */
  readonly save: string | null
  /** Lifetime points (the town's unit, earned by using AG). */
  readonly points: number
  /** Permanent facility allocation earned by qualifying weeks of real usage, 0..4. */
  readonly commitment?: number
  /** Game minutes of building already applied. */
  readonly growthMinutes: number
  /** Game minutes of building owed back for buildings lost to upkeep. */
  readonly rebuildMinutes?: number
  /** Homes upkeep keeps up (AG's `maintain`); all the points have earned when absent. */
  readonly keptHomes?: number
  /** Homes kept ÷ homes earned, for the journal; from `keptHomes` when absent. */
  readonly vitality?: number
  /** The granary is empty today: the works stop. */
  readonly hungry?: boolean
  /** Fed again after hunger (AG says so once, on the first call after): relief arrives. */
  readonly relief?: boolean
  /** Points in the town's purse the official may spend; no limit when absent (tests, scripts). */
  readonly purse?: number
  /** Hold a council session in this call (AG schedules them while the town has something to tend). */
  readonly council?: boolean
  /** Goods neighbours sent (positive) or took (negative), into or out of the town hall's store. */
  readonly goods?: Partial<Record<GoodId, number>>
  /** Durable, already-reserved shipments. Only a committed receipt removes them from the outbox. */
  readonly deliveries?: ReadonlyArray<{ readonly id: string; readonly good: GoodId; readonly amount: number }>
  /**
   * Today's calendar day in Asia/Shanghai (days since 1970-01-01). It brings the weather and the
   * official in office; without it the town has no weather and the old ideal official.
   */
  readonly day?: number
  /** The weather area the town lies in (its region cell ÷ 16); [0, 0] when absent. */
  readonly area?: readonly [number, number]
  /** The last day whose disaster the town has had (AG keeps it); only today's when absent. */
  readonly weatherFrom?: number
  /** Game minutes of rebuilding owed for what disasters brought down. */
  readonly repairMinutes?: number
  /** What lies around the town in AG's world (`geography.ts`); its seed's own land when absent. */
  readonly geography?: GeographyFacts | null
  /** Most game minutes to simulate in this call. */
  readonly budgetMinutes?: number
  /** Written into the save file (milliseconds); the engine itself never reads a clock. */
  readonly savedAt?: number
  /**
   * The player's orders since the last call, oldest first (`commands.ts`): applied before the official works, each
   * answered in `receipts`. At most `ORDERS_PER_CALL` are taken; the rest wait for the next call.
   */
  readonly commands?: ReadonlyArray<Command>
  /**
   * 事件 (`events.ts`): the pull of the towns this one is linked with in AG's region (their mean 派性 and 热度, and how
   * many links), and 武斗 reaching it today from hostile towns (AG draws them from the region's relations).
   */
  readonly influence?: { readonly alignment: number; readonly fervour: number; readonly links: number } | null
  readonly raids?: ReadonlyArray<{ readonly id: string; readonly severity: number }>
}

export interface Summary {
  readonly development?: ReturnType<typeof developmentOf>
  /** The land the town stands on and what it does to the town (`geography.ts`). */
  readonly geography?: Geography
  /** How the town lives: homes fed, fully supplied and sick (`geography.ts`). */
  readonly livelihood?: Livelihood
  /** The land drawn into the town, in brief: its blocked share, river, bridges and terminals (`landplan.ts`). */
  readonly land?: LandSummary
  /** Households kept, core and districts (片区), and the districts' quarters (`metro.ts`). */
  readonly metro?: Metro
  /** The town's 编制: used and cap for every kind, sector and rating (`quota.ts`). */
  readonly quota?: QuotaSummary
  /** Who runs what (`commands.ts`): each domain's switch, the policy line chosen, what the player holds, the official's time held. */
  readonly control?: ControlSummary
  /** The campaign over the town, its 热度 and 派性, the 牛棚, its losses, what waits for an answer, today's events (`events.ts`). */
  readonly ideology?: IdeologySummary
  readonly environment?: ReturnType<typeof environmentSummary>
  readonly operations?: OperationClock
  readonly homes: number
  readonly residents: number
  readonly settlers: number
  readonly citizens: number
  readonly burghers: number
  readonly buildings: number
  readonly productiveWorkplaces: number
  readonly kinds: Partial<Record<KindId, number>>
  readonly ruins: number
  readonly hall: number
  readonly rank: number
  readonly coins: number
  readonly stock: Amounts
  readonly paused: number
  /** Standing buildings with a "!" over them (paused, unstaffed, blocked, starved or off the road). */
  readonly problems: number
  /** Homes and buildings worn below the mending line (a storm or a flood): the official repairs them. */
  readonly damaged: number
  /** The building whose upgrade the official wishes for next (its arrow), if any; set by `advance`. */
  readonly wish?: KindId | null
  /** Game minutes since founding. */
  readonly minutes: number
}

/**
 * What a council session found at a building, one of a closed list: `stopped` (its works paused),
 * `noInput` (waiting on what it works, or a market or town hall with nothing to hand out: `good`
 * says what), `surplus` (what it makes piles up), `unstaffed` (nobody to work it), `growing` (a
 * farm's crops, a fishery's fish or a woodcutter's young trees growing back: nothing to do but
 * wait), `depleted` (stone or ore worked out in reach, or no trees and nothing planted),
 * `unconnected` (off the roads), `upgradeReady` (its upgrade arrow).
 */
export type TendProblem = "stopped" | "noInput" | "surplus" | "unstaffed" | "growing" | "depleted" | "unconnected" | "upgradeReady" | "damaged"
/**
 * What the official did, one of a closed list: `reopen`, `buy` (`good`, from traders), `sell`
 * (`good`, to traders), `merge` (closed a workplace nobody can staff while another of its kind works),
 * `close` (closed a gatherer with nothing left in reach while another works), `upgrade`, `wait`
 * (nothing it can do yet: workers the homes cap leaves short, a road it cannot lay in a session).
 */
export type TendAction = "reopen" | "buy" | "sell" | "merge" | "close" | "upgrade" | "wait" | "repair"
/**
 * A mistake the official made with one remedy, one of a closed list: `forgot` (meant to and did
 * not), `wrongGood` (bought something else than the workshop waits on), `soldShort` (sold what
 * piled up, and also a good another workshop needs), `pausedWorking` (stopped a working building of
 * the kind instead of closing the idle one).
 */
export type Slip = "forgot" | "wrongGood" | "soldShort" | "pausedWorking"
export interface TendItem {
  /** The building, or `home` for a damaged home. */
  readonly building: KindId | "home"
  readonly problem: TendProblem
  readonly action: TendAction
  readonly good?: GoodId
  /** The building no longer shows the problem after the session. */
  readonly fixed: boolean
  /** The official got this one wrong. */
  readonly slip?: Slip
}

export type TownEvent =
  | { readonly kind: "founded"; readonly name: string }
  | { readonly kind: "tierUp"; readonly tier: TierIndex; readonly name: string }
  | { readonly kind: "seatRaised"; readonly level: number }
  | { readonly kind: "built"; readonly building: KindId; readonly count: number }
  | { readonly kind: "homes"; readonly delta: number; readonly total: number }
  | { readonly kind: "residents"; readonly delta: number; readonly total: number }
  | { readonly kind: "cleared"; readonly count: number }
  | { readonly kind: "relief"; readonly coins: number }
  | { readonly kind: "goods"; readonly good: GoodId; readonly delta: number }
  | { readonly kind: "shrank"; readonly homes: number; readonly buildings: number; readonly total: number; readonly vitality: number }
  | { readonly kind: "regrew"; readonly homes: number; readonly total: number; readonly vitality: number }
  | {
      readonly kind: "tended"
      readonly items: ReadonlyArray<TendItem>
      /** Points the session drew from the purse. */
      readonly points: number
      /** Park cells laid, road cells paved, and homes that rose a tier during the session. */
      readonly parks: number
      readonly paving: number
      readonly risen: number
      /** Markers the official did not notice. */
      readonly missed: number
      /** Homes and buildings put back up after a disaster. */
      readonly rebuilt: number
    }
  | {
      /** Facilities closed because they stood over the town's 编制 (`quota.ts`), by kind. */
      readonly kind: "overQuota"
      readonly closed: Partial<Record<FacilityKind, number>>
      readonly total: number
    }
  | {
      readonly kind: "disaster"
      readonly disaster: Disaster
      /** How hard it hit, 0 → 1 (after any preparation). */
      readonly severity: number
      /** The official had prepared (a foresighted temperament): the harm was smaller. */
      readonly prepared: boolean
      /** Homes and buildings lost, homes and buildings damaged, fields whose crops were lost (counts). */
      readonly lost: number
      readonly damaged: number
      readonly crops: number
      readonly sky: Sky
      readonly typhoon: boolean
      /** The calendar day it struck. */
      readonly day: number
    }
  | {
      /** One of the campaign's events (运动, `events.ts`): what happened, how it was answered and what it cost. */
      readonly kind: "campaign"
      readonly event: DayEvent
    }

export interface AdvanceOutput {
  /** Legacy pending goods actually applied; unfilled/undebited quantities remain queued. */
  readonly goodsApplied: Partial<Record<GoodId, number>>
  readonly deliveries: ReadonlyArray<{ readonly id: string; readonly amount: number }>
  readonly save: string
  readonly tier: TierIndex
  readonly name: string
  readonly growthMinutes: number
  /** Game minutes of rebuilding still owed. */
  readonly rebuildMinutes: number
  /** Nothing owed: the town is where its points and its upkeep say it should be. */
  readonly done: boolean
  /** Points drawn from the purse in this call (growth and council). */
  readonly spent: number
  /** Game minutes of rebuilding still owed for what disasters brought down. */
  readonly repairMinutes: number
  /** The day whose weather the town has now had (the input's day), or null without one. */
  readonly weatherDay: number | null
  /** The official in office: its temperament and term (null without a day). */
  readonly official: { readonly temperament: TemperamentId; readonly term: number } | null
  readonly summary: Summary
  readonly events: ReadonlyArray<TownEvent>
  /** An answer to each order taken up in this call: applied, or refused and why. */
  readonly receipts: ReadonlyArray<Receipt>
}

const residentsOf = (w: World) => (w.census.settlers ?? 0) + (w.census.citizens ?? 0)

/** A save file as Inkline writes one, so the viewer and future upgrades read it as any save. */
const fileOf = (town: Headless, title: string, savedAt: number, development?: ReturnType<typeof developmentOf>, extensions: Record<string, unknown> = {}): string =>
  JSON.stringify({ ...extensions, format: SAVE_FORMAT, version: SAVE_VERSION, slot: "manual", savedAt, title, world: town.snapshot(), ...(development ? { agDevelopment: development } : {}) })

const found = (seed: number, rules: Rules): Headless => headless({ ...CHARTER, seed }, { rules })

export const open = (text: string, rules: Rules): Headless => {
  const file = JSON.parse(text) as { format?: unknown; version?: unknown; world?: Snapshot }
  if (file.format !== SAVE_FORMAT || file.version !== SAVE_VERSION || !file.world) throw new Error(`Not a town this engine can open (format ${String(file.format)}, version ${String(file.version)})`)
  const charter = file.world.resources["Town/Charter"] as CharterValue
  const town = headless({ size: charter.size, term: charter.term, land: charter.land, seed: charter.seed }, { rules })
  town.restore(file.world)
  return town
}

/** The town hall's entity in a snapshot. */
const hallOf = (s: Snapshot) => {
  const hall = s.entities.find((e) => e.components["Town/TownHall"] !== undefined)
  if (!hall) throw new Error("A town without a town hall")
  return hall
}

/** The official governs for about `minutes` of game time (building nothing new in council); returns the minutes it did. */
const govern = (town: Headless, rules: Rules, homesCap: number, minutes: number, build = true, watches = true, beforeDecision?: ((snapshot: Snapshot) => boolean) | undefined, ratings?: Ratings, may: (e: Edit) => boolean = () => true): number => {
  const { decide } = createMayor({ rules, homesCap, build, watches, ...(ratings ? { ratings } : {}) })
  const steps = Math.max(1, Math.ceil((minutes * 60) / DECIDE_SECONDS - 1e-9))
  for (let i = 0; i < steps; i++) {
    let snapshot = town.snapshot()
    if (beforeDecision?.(snapshot)) snapshot = town.snapshot()
    // The official never acts in a domain the player holds, nor against what the player built or paused.
    const edits: Array<Edit> = decide(read(snapshot)).filter(may)
    if (snapshot.resources["Town/Fate"].state === "over") edits.push({ type: "nextTerm" })
    town.edit(...edits)
    town.run(DECIDE_SECONDS)
  }
  return (steps * DECIDE_SECONDS) / 60
}

/** An empty granary: every workplace stops (no food made or carried, nothing built) and nothing is bought. */
const halt = (town: Headless) => {
  const w = read(town.snapshot())
  const edits: Array<Edit> = []
  for (const b of w.buildings) if (!b.site && b.kind !== "townhall" && b.status !== "paused") edits.push({ type: "pause", cell: { x: b.tile.x, y: b.tile.y }, on: true })
  for (const g of w.policy.buys) edits.push({ type: "trade", good: g, mode: "none" })
  if (edits.length > 0) {
    town.edit(...edits)
    town.run(1)
  }
}

/** Fed again: every workplace reopens (the official decides from there), but for what the player paused. */
const reopen = (town: Headless, held: (x: number, y: number) => boolean = () => false) => {
  const snapshot = town.snapshot()
  // Only reverse an actual pause edit. An environment-derived status must not buy an extra second
  // of every other workplace's production each time the same input is retried.
  const edits: Array<Edit> = snapshot.entities.filter(e => e.components["Town/Paused"] !== undefined && e.components["Town/Building"] && !e.components["Town/Site"] &&
    !held(e.components["Town/Tile"].x, e.components["Town/Tile"].y))
    .map(e => ({ type: "pause", cell: { x: e.components["Town/Tile"].x, y: e.components["Town/Tile"].y }, on: false }))
  if (edits.length > 0) {
    town.edit(...edits)
    town.run(1)
  }
}

/**
 * Relief for a town fed again after hunger, once: its treasury and the town hall's store topped up
 * to what a new town on its land starts with (more for a higher tier), so the official can always
 * rebuild. A floor, not a gift on top: a town above it gets nothing. The same floor funds growth the
 * customer's use has earned (`grow`), without a journal line: what a town builds follows how much
 * its customer uses AG, never the game's own purse.
 */
const relieve = (town: Headless, tier: TierIndex): Array<TownEvent> => {
  const start = lands[CHARTER.land]
  // The core stops growing at the city: its floors do too (a 大城市's core is a city's).
  const scale = 1 + Math.min(3, tier)
  let coins = 0
  town.change((s) => {
    const treasury = s.resources["Town/Treasury"] as { coins: number }
    const floor = start.coins * scale
    if (treasury.coins < floor) {
      coins = floor - treasury.coins
      treasury.coins = floor
    }
    const inventory = hallOf(s).components["Town/Inventory"] as { stock: Record<GoodId, number>; cap: number }
    for (const g of goodIds) {
      const want = Math.min(inventory.cap, (start.stock[g] ?? 0) * scale)
      if ((inventory.stock[g] ?? 0) < want) inventory.stock[g] = want
    }
  })
  return coins > 0 ? [{ kind: "relief", coins }] : []
}

interface Purse {
  left: number
  spent: number
}

/** Past this a home's sickness sign is up (Inkline's `risk.warn`). */
const RISK_WARN = 5000

/** How the town lives: of its standing, lived-in homes, the shares fed, fully supplied and sick. */
const livelihoodOf = (w: World): Livelihood => {
  const homes = w.homes.filter((h) => !h.site && h.residents > 0)
  const n = homes.length
  const share = (k: number) => (n > 0 ? Math.round((k / n) * 1000) / 1000 : 1)
  return {
    homes: n,
    fed: share(Math.min(n, w.census.food ?? 0)),
    provided: share(homes.filter((h) => h.provided).length),
    sick: n > 0 ? Math.round((homes.filter((h) => h.risk.health >= RISK_WARN).length / n) * 1000) / 1000 : 0
  }
}

/** Goods a town eats: never topped up from the purse. */
const FOOD: ReadonlySet<GoodId> = new Set<GoodId>(["fish", "smoked", "wheat", "flour", "bread"])

/**
 * The official draws on the purse: the town's coins topped up to its working floor (what a new town
 * on its land starts with, more for a higher tier, times `scale`: a thrifty official keeps less in
 * hand, a showy one more), and when the purse allows, its store topped up to the same start at
 * traders' prices. Never past what the purse holds; returns the points drawn.
 */
const fund = (town: Headless, tier: TierIndex, purse: Purse, scale = 1): number => {
  const start = lands[CHARTER.land]
  const level = 1 + Math.min(3, tier)
  let drawn = 0
  town.change((s) => {
    const treasury = s.resources["Town/Treasury"] as { coins: number }
    const coinsShort = Math.max(0, start.coins * level * scale - treasury.coins)
    const coinsPoints = Math.min(purse.left, coinsShort / COINS_PER_POINT)
    if (coinsPoints > 0) {
      treasury.coins += Math.floor(coinsPoints * COINS_PER_POINT)
      purse.left -= coinsPoints
      drawn += coinsPoints
    }
    const inventory = hallOf(s).components["Town/Inventory"] as { stock: Record<GoodId, number>; cap: number }
    // AG: the purse pays for earned construction, never food: a town feeds itself from its land, its trade and its
    // neighbours (owner, 8 December: "all cities are now too comfy").
    const short = goodIds.filter((g) => !FOOD.has(g)).map((g) => [g, Math.max(0, Math.min(inventory.cap, (start.stock[g] ?? 0) * level) - (inventory.stock[g] ?? 0))] as const).filter(([, n]) => n > 0)
    const cost = short.reduce((sum, [g, n]) => sum + n * goods[g].price, 0) / COINS_PER_POINT
    if (cost > 0 && cost <= purse.left) {
      for (const [g, n] of short) inventory.stock[g] = (inventory.stock[g] ?? 0) + n
      purse.left -= cost
      drawn += cost
    }
  })
  purse.spent += drawn
  return drawn
}

const cellOf = (b: World["buildings"][number]) => `${b.tile.x},${b.tile.y}`

/** Statuses of a facility doing nothing useful: closed first when a kind stands over its cap. */
const IDLE_STATUSES: ReadonlySet<string> = new Set(["unstaffed", "starved", "paused", "unconnected", "idle"])

/** The 编制's input for a world: homes and facilities standing or rising (sites count). */
const quotaInput = (w: World, ratings: Ratings) => {
  const counts: Partial<Record<KindId, number>> = {}
  for (const b of w.buildings) if (b.kind !== "townhall") counts[b.kind] = (counts[b.kind] ?? 0) + 1
  return { homes: w.homes.length, buildings: w.buildings.filter((b) => b.kind !== "townhall").length, ratings, counts }
}

/**
 * The 编制 kept: of each kind over its cap, building sites go first, then idle works, then the farthest
 * from the town hall, removed as a council removes a building. A closure the quota orders costs the town
 * nothing: the demolition fee is waived while it runs (a broke town must still close what it may not
 * keep), and part of the materials come back to the store as in any demolition. Chain caps follow what
 * they feed on (a mill for each farm kept), so it settles in a few passes. Only what actually went is
 * counted, once. `rules` must be the rules object the town runs under (the engine's mutable `fed`).
 */
export const enforceQuota = (town: Headless, ratings: Ratings, rules: Rules, held: (x: number, y: number) => boolean = () => false): { readonly closed: Partial<Record<FacilityKind, number>>; readonly total: number } => {
  const closed: Partial<Record<FacilityKind, number>> = {}
  let total = 0
  const live = rules as { salvage: Rules["salvage"] }
  const salvage = live.salvage
  // The engine passes its own mutable copy (`fed`). Frozen rules cannot waive the fee: the town pays as usual,
  // and a broke town closes what it can afford now and the rest at a later call.
  let waived = false
  try {
    live.salvage = { ...salvage, fee: 0 }
    waived = true
  } catch {
    waived = false
  }
  try {
    for (let pass = 0; pass < 6; pass++) {
      const w = read(town.snapshot())
      const input = quotaInput(w, ratings)
      const excess = excessOf(capsFor(input), input.counts)
      const kindsOver = Object.entries(excess).filter(([, n]) => (n ?? 0) > 0) as Array<[FacilityKind, number]>
      if (kindsOver.length === 0) break
      const hall = w.buildings.find((b) => b.kind === "townhall")?.tile
      const far = (t: Tile) => (hall ? Math.hypot(t.x + t.size / 2 - (hall.x + hall.size / 2), t.y + t.size / 2 - (hall.y + hall.size / 2)) : 0)
      // What the player built goes last: the 编制 binds it as any, but the official's own go first.
      const rank = (b: World["buildings"][number]) => (held(b.tile.x, b.tile.y) ? 3 : 0) + (b.site ? 0 : IDLE_STATUSES.has(b.status) ? 1 : 2)
      const edits: Array<Edit> = []
      for (const [kind, n] of kindsOver) {
        const doomed = w.buildings.filter((b) => b.kind === kind)
          .sort((a, b) => rank(a) - rank(b) || far(b.tile) - far(a.tile) || a.tile.y - b.tile.y || a.tile.x - b.tile.x)
          .slice(0, n)
        for (const b of doomed) edits.push({ type: "remove", cell: { x: b.tile.x, y: b.tile.y } })
      }
      if (edits.length === 0) break
      town.edit(...edits)
      town.run(1)
      // Count what actually went, by kind: a removal the game refused is not a closure.
      const after = quotaInput(read(town.snapshot()), ratings).counts
      let gone = 0
      for (const [kind] of kindsOver) {
        const n = Math.max(0, (input.counts[kind] ?? 0) - (after[kind] ?? 0))
        if (n > 0) {
          closed[kind] = (closed[kind] ?? 0) + n
          gone += n
        }
      }
      total += gone
      if (gone === 0) break
    }
  } finally {
    if (waived) live.salvage = salvage
  }
  return { closed, total }
}

interface Tended {
  readonly items: Array<Omit<TendItem, "fixed"> & { readonly cell: string }>
  /** Markers the official did not notice. */
  readonly missed: number
}

/**
 * A council session's remedies, building by building, for what its "!" says: works stopped are
 * reopened; a workshop waiting on its input buys it, and a market or town hall with nothing to hand
 * out buys fish; what piles up is sold; a gatherer with nothing left in reach, or a workplace nobody
 * can staff, is closed when another of its kind is at work. What cannot be helped yet (workers the
 * homes cap leaves short, a road it cannot reach) is noted as waiting. Homes and buildings a storm or
 * a flood wore below the mending line are repaired with planks from the stores (bought when short).
 *
 * The official's temperament decides what it notices (`noticeChance`: the rest are `missed`) and how
 * often a remedy goes wrong (`slipChance`, see `Slip`).
 */
const tend = (town: Headless, t: Temperament, next: () => number, rules: Rules, may: (e: Edit) => boolean = () => true, holds: (d: Domain) => boolean = () => false): Tended => {
  const snap = town.snapshot()
  const w = read(snap)
  const edits: Array<Edit> = []
  const items: Array<Omit<TendItem, "fixed"> & { readonly cell: string }> = []
  let missed = 0
  const working = (k: KindId) => w.buildings.some((b) => b.kind === k && !b.site && b.status === "working")
  const trading = (g: GoodId) => edits.some((e) => e.type === "trade" && e.good === g)
  const buy = (g: GoodId) => {
    if (!w.policy.buys.includes(g) && !trading(g)) edits.push({ type: "trade", good: g, mode: "buy" })
  }
  const sell = (g: GoodId) => {
    if (!w.policy.sells.includes(g) && !w.policy.buys.includes(g) && !trading(g)) edits.push({ type: "trade", good: g, mode: "sell" })
  }
  const noticed = () => {
    if (next() < noticeChance(t)) return true
    missed++
    return false
  }
  const slips = () => next() < slipChance(t)
  const oneOf = <T>(list: ReadonlyArray<T>): T | undefined => list[Math.floor(next() * list.length)]
  /** Goods some workshop in town works up: selling one of them is a mistake. */
  const needed = [...new Set(w.buildings.filter((b) => !b.site).map((b) => kinds[b.kind].recipe?.input).filter((g): g is GoodId => typeof g === "string"))]
  for (const b of w.buildings) {
    if (b.site || !PROBLEM_STATUSES.has(b.status)) continue
    if (!noticed()) continue
    const kind = kinds[b.kind]
    const cell = { x: b.tile.x, y: b.tile.y }
    const e0 = edits.length, i0 = items.length
    const note = (problem: TendProblem, action: TendAction, good?: GoodId, slip?: Slip) =>
      items.push({ building: b.kind, problem, action, ...(good ? { good } : {}), ...(slip ? { slip } : {}), cell: cellOf(b) })
    /** Instead of closing this one, the official stops another of its kind that was working. */
    const pauseOther = () => {
      const other = oneOf(w.buildings.filter((o) => o.kind === b.kind && !o.site && o.status === "working"))
      if (other) edits.push({ type: "pause", cell: { x: other.tile.x, y: other.tile.y }, on: true })
    }
    const buying = (g: GoodId) => {
      if (slips()) {
        const wrong = oneOf(goodIds.filter((x) => x !== g && !needed.includes(x) && !w.policy.buys.includes(x)))
        if (wrong) buy(wrong)
        note("noInput", "buy", g, "wrongGood")
      } else {
        buy(g)
        note("noInput", "buy", g)
      }
    }
    if (b.status === "paused") {
      if (slips()) note("stopped", "reopen", undefined, "forgot")
      else {
        edits.push({ type: "pause", cell, on: false })
        note("stopped", "reopen")
      }
    } else if (b.status === "blocked") {
      const g = kind.recipe?.output
      if (g) {
        sell(g)
        const other = oneOf(needed.filter((n) => n !== g))
        if (other && slips()) {
          sell(other)
          note("surplus", "sell", g, "soldShort")
        } else note("surplus", "sell", g)
      } else note("surplus", "wait")
    } else if (b.status === "starved") {
      const input = kind.recipe?.input ?? null
      if (input) buying(input)
      else if (kind.service?.service === "goods") buying("fish")
      else if (kind.service?.service === "repair") buying("planks")
      else if (kind.gathers && (kind.gathers.source === "field" || kind.gathers.source === "water" || (kind.gathers.source === "tree" && w.buildings.some((f) => f.kind === "forester" && !f.site && Math.abs(f.tile.x - b.tile.x) <= 5 && Math.abs(f.tile.y - b.tile.y) <= 5)))) {
        // Crops, fish and planted trees come back by themselves.
        note("growing", "wait")
      } else if (kind.gathers && b.kind !== "townhall" && working(b.kind)) {
        if (slips()) {
          pauseOther()
          note("depleted", "close", undefined, "pausedWorking")
        } else {
          edits.push({ type: "remove", cell })
          note("depleted", "close")
        }
      } else note(kind.gathers ? "depleted" : "noInput", "wait")
    } else if (b.status === "unstaffed") {
      if (b.kind !== "townhall" && working(b.kind)) {
        if (slips()) {
          pauseOther()
          note("unstaffed", "merge", undefined, "pausedWorking")
        } else {
          edits.push({ type: "remove", cell })
          note("unstaffed", "merge")
        }
      } else note("unstaffed", "wait")
    } else note("unconnected", "wait")
    // A remedy in a domain the player holds, or on what the player built or paused, is theirs: not noted, not done.
    if (!edits.slice(e0).every(may)) {
      edits.length = e0
      items.length = i0
    }
  }
  // Repairs: what a storm or a flood wore below the mending line (unless the player holds repairs).
  let planks = w.stock.planks ?? 0
  const mended = new Set<number>()
  for (const e of holds("repair") ? [] : snap.entities) {
    const c = e.components
    if (!standing(c) || c["Town/TownHall"] !== undefined) continue
    const house = c["Town/House"] !== undefined
    const b = c["Town/Building"] as { kind: KindId } | undefined
    if ((!house && !b) || (c["Town/Condition"] as { value: number }).value >= rules.condition.mend) continue
    if (!noticed()) continue
    const tile = c["Town/Tile"] as Tile
    const building: KindId | "home" = house ? "home" : b!.kind
    const cell = `${tile.x},${tile.y}`
    if (slips()) items.push({ building, problem: "damaged", action: "repair", slip: "forgot", cell })
    else if (planks >= REPAIR_PLANKS) {
      planks -= REPAIR_PLANKS
      mended.add(e.id)
      items.push({ building, problem: "damaged", action: "repair", cell })
    } else {
      buy("planks")
      items.push({ building, problem: "damaged", action: "wait", good: "planks", cell })
    }
  }
  if (mended.size > 0)
    town.change((sn) => {
      let owed = mended.size * REPAIR_PLANKS
      for (const e of sn.entities) {
        if (mended.has(e.id)) e.components["Town/Condition"] = { value: CONDITION_MAX }
        const inv = e.components["Town/Inventory"] as { stock: Record<GoodId, number> } | undefined
        if (owed > 0 && e.components["Town/Storage"] !== undefined && inv && (inv.stock.planks ?? 0) > 0) {
          const n = Math.min(owed, inv.stock.planks)
          inv.stock.planks -= n
          owed -= n
        }
      }
    })
  const allowed = edits.filter(may)
  if (allowed.length > 0) {
    town.edit(...allowed)
    town.run(1)
  }
  return { items, missed }
}

/** Match the census: only Town/Storage inventories, in stable entity order. Nothing is clamped away. */
const exchange = (town: Headless, requested: Partial<Record<GoodId, number>>): { events: Array<TownEvent>; applied: Partial<Record<GoodId, number>> } => {
  const events: Array<TownEvent> = [], applied: Partial<Record<GoodId, number>> = {}
  town.change((s) => {
    const shelves = [...s.entities].filter(e => e.components["Town/Storage"] && e.components["Town/Inventory"])
      .sort((a, b) => a.id - b.id)
      .map(e => e.components["Town/Inventory"] as { stock: Partial<Record<GoodId, number>>; cap: number; accepts: ReadonlyArray<GoodId> })
    for (const g of goodIds) {
      const raw = requested[g] ?? 0
      if (!Number.isSafeInteger(raw) || Math.abs(raw) > 1_000_000_000) throw new Error("Invalid shipment quantity")
      const delta = Math.trunc(raw)
      if (delta === 0) continue
      let remaining = Math.abs(delta)
      for (const inventory of shelves) {
        const was = inventory.stock[g] ?? 0
        if (!Number.isSafeInteger(was) || was < 0 || !Number.isSafeInteger(inventory.cap) || inventory.cap < 0) throw new Error("Invalid warehouse inventory")
        if (delta > 0 && !inventory.accepts.includes(g)) continue
        const n = Math.min(remaining, delta > 0 ? Math.max(0, inventory.cap - was) : was)
        if (n <= 0) continue
        inventory.stock[g] = was + Math.sign(delta) * n
        remaining -= n
        if (remaining === 0) break
      }
      const moved = Math.sign(delta) * (Math.abs(delta) - remaining)
      if (moved !== 0) { applied[g] = moved; events.push({ kind: "goods", good: g, delta: moved }) }
    }
  })
  return { events, applied }
}

/**
 * The tier's rank and seat of government. The game never raises its own rank (see `rules.ts`), so
 * the rank is set here; the seat is raised as a player would, with its materials and coins granted
 * by the crown so it cannot stall. Returns whether a raising is under way.
 */
const seat = (town: Headless, tier: TierIndex): boolean => {
  const want = tiers[tier]!
  let raising = false
  town.change((s) => {
    const fate = s.resources["Town/Fate"] as { rank: number }
    if (fate.rank < want.rank) fate.rank = want.rank
  })
  const s = town.snapshot()
  const hall = hallOf(s)
  const level = (hall.components["Town/Upgraded"] as { level: number } | undefined)?.level ?? 0
  if (hall.components["Town/Works"] !== undefined) {
    // The raising is AG's grant. What it still owes that the town's stores cannot give it (the town's own needs took
    // the grant from the hall's store, or the town makes none of it: a desert town weaves no cloth) is delivered to
    // it, so a seat never waits forever and its town is not left unfinished.
    town.change((snap) => {
      const works = hallOf(snap).components["Town/Works"] as { owed: Record<string, number> } | undefined
      if (!works) return
      const stored = (g: string) => snap.entities.reduce((n, e) =>
        n + (e.components["Town/Storage"] !== undefined ? ((e.components["Town/Inventory"] as { stock: Record<string, number> } | undefined)?.stock[g] ?? 0) : 0), 0)
      for (const g of Object.keys(works.owed)) if ((works.owed[g] ?? 0) > 0 && stored(g) < works.owed[g]!) works.owed[g] = 0
    })
    return true
  }
  if (level >= want.hall) return false
  const up = level === 0 ? kinds.townhall.upgrade : kinds.townhall.upgrade?.next
  if (!up) return false
  town.change((snap) => {
    const h = hallOf(snap)
    const inventory = h.components["Town/Inventory"] as { stock: Record<GoodId, number>; cap: number }
    for (const [g, n] of Object.entries(up.cost.materials) as Array<[GoodId, number]>) inventory.stock[g] = Math.min(inventory.cap, Math.max(inventory.stock[g] ?? 0, n))
    const treasury = snap.resources["Town/Treasury"] as { coins: number }
    treasury.coins += up.cost.coins
  })
  const tile = hall.components["Town/Tile"] as { x: number; y: number }
  town.edit({ type: "upgrade", cell: { x: tile.x, y: tile.y } })
  town.run(1)
  raising = town.snapshot().entities.some((e) => e.components["Town/TownHall"] !== undefined && e.components["Town/Works"] !== undefined)
  return raising
}

/** Whether the town hall is being raised to its next seat right now. */
const townHallRaising = (s: Snapshot): boolean =>
  s.entities.some((e) => e.components["Town/TownHall"] !== undefined && e.components["Town/Works"] !== undefined)

type Entity = Snapshot["entities"][number]
interface Tile { readonly x: number; readonly y: number; readonly size: number }

/** A home or building wear can bring down: standing, not a site, not being raised, not burning. */
const standing = (c: Entity["components"]) =>
  c["Town/Tile"] !== undefined && c["Town/Condition"] !== undefined && c["Town/Site"] === undefined && c["Town/Rising"] === undefined && c["Town/Burning"] === undefined

/** Homes, standing or not (a site counts: the official will finish it), as the official counts them. */
const homesIn = (s: Snapshot) => s.entities.filter((e) => e.components["Town/House"] !== undefined && e.components["Town/Tile"] !== undefined)

/** A number in [0, 1) from the seed and the game step: the engine's only chance, fixed by its input. */
const noise = (seed: number, tick: number) => (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(tick | 0, 0x85ebca6b)) >>> 0

interface Fallen {
  readonly town: Headless
  readonly homes: number
  readonly buildings: number
  /** The share of the town's standing homes and buildings that fell. */
  readonly share: number
}

/**
 * Upkeep the granary could not pay is paid in homes. The homes farthest from the town hall fall
 * into ruin first (a home site out there is given up before any home falls), and the town's other
 * buildings with them in proportion, the farthest first; the town hall never falls. They fall as an
 * unmended building does in the game: one step of wear under rules where wear comes every step,
 * with them at their last point of condition and everything else held where it was.
 */
const shrink = (town: Headless, cap: number, seed: number, title: string, rules: Rules): Fallen => {
  const before = town.snapshot()
  const hall = hallOf(before).components["Town/Tile"] as Tile
  const cx = hall.x + hall.size / 2
  const cy = hall.y + hall.size / 2
  const distance = (e: Entity) => {
    const t = e.components["Town/Tile"] as Tile
    return Math.hypot(t.x + t.size / 2 - cx, t.y + t.size / 2 - cy)
  }
  const farthestFirst = (a: Entity, b: Entity) => distance(b) - distance(a) || b.id - a.id
  let excess = homesIn(before).length - cap
  if (excess <= 0) return { town, homes: 0, buildings: 0, share: 0 }

  const sites = homesIn(before).filter((e) => e.components["Town/Site"] !== undefined).sort(farthestFirst).slice(0, excess)
  if (sites.length > 0) {
    town.edit(...sites.map((e) => ({ type: "remove", cell: { x: (e.components["Town/Tile"] as Tile).x, y: (e.components["Town/Tile"] as Tile).y } }) as const))
    town.run(1)
  }
  const s = town.snapshot()
  excess = homesIn(s).length - cap
  const homes = homesIn(s).filter((e) => standing(e.components)).sort(farthestFirst)
  const works = s.entities
    .filter((e) => e.components["Town/Building"] !== undefined && (e.components["Town/Building"] as { kind: KindId }).kind !== "townhall" && standing(e.components))
    .sort(farthestFirst)
  const falling = homes.slice(0, Math.max(0, Math.min(excess, homes.length)))
  if (falling.length === 0) return { town, homes: 0, buildings: 0, share: 0 }
  const expected = (works.length * falling.length) / homes.length
  const tick = (s.resources["Town/Time"] as { step: number }).step
  const buildings = Math.min(works.length, Math.floor(expected) + (noise(seed, tick) / 2 ** 32 < expected % 1 ? 1 : 0))
  const doomed = new Set([...falling, ...works.slice(0, buildings)].map((e) => e.id))
  return { town: collapse(town, doomed, title, rules), homes: falling.length, buildings, share: (falling.length + buildings) / (homes.length + works.length) }
}

/**
 * Brings down the given homes and buildings as an unmended building falls in the game: one step of
 * wear under rules where wear comes every step, with them at their last point of condition and
 * everything else held where it was. Then a second for the town to settle: walkers and fields whose
 * building fell go with it.
 */
const collapse = (town: Headless, doomed: ReadonlySet<number>, title: string, rules: Rules): Headless => {
  if (doomed.size === 0) return town
  const worn = open(fileOf(town, title, 0), collapseRules())
  worn.change((snap) => {
    for (const e of snap.entities) {
      if (!standing(e.components)) continue
      const value = (e.components["Town/Condition"] as { value: number }).value
      e.components["Town/Condition"] = { value: doomed.has(e.id) ? 1 : value + 1 }
    }
  })
  worn.run(step.dt)
  const after = open(fileOf(worn, title, 0), rules)
  after.run(1)
  return after
}

/** Homes and buildings standing (not the town hall): what a disaster can bring down. */
const struckable = (s: Snapshot) =>
  s.entities.filter((e) => standing(e.components) && e.components["Town/TownHall"] === undefined && (e.components["Town/House"] !== undefined || e.components["Town/Building"] !== undefined))

const burning = (town: Headless) => town.snapshot().entities.some((e) => e.components["Town/Burning"] !== undefined)

interface Struck {
  readonly town: Headless
  readonly lost: number
  readonly damaged: number
  readonly crops: number
}

/**
 * A disaster strikes, at `severity` (already softened by the official's preparation):
 * - a fire is lit in one home or building (wooden cottages and hot workshops most often; a second
 *   close by when it is severe) and burns as the game's fires do: a fire watch's crews put it out,
 *   or it burns down and may catch its neighbours;
 * - a storm wears down a few homes and buildings (more in a typhoon); worn to nothing, they fall;
 * - a flood drowns the crops of fields near water and wears down buildings at the water's edge;
 * - frost or pests kill the crops of a share of the fields (they are planted again).
 * Then the town lives through a game minute (and until no fire burns), without the official.
 */
const strike = (town: Headless, s: Strike, w: Weather, severity: number, seed: number, title: string, rules: Rules): Struck => {
  const next = draws(PURPOSE.strike, seed, w.day)
  const snap = town.snapshot()
  const targets = struckable(snap)
  const tileOf = (e: Entity) => e.components["Town/Tile"] as Tile
  const waters = snap.entities.filter((e) => e.components["Town/Water"] !== undefined && e.components["Town/Tile"] !== undefined).map(tileOf)
  const fields = snap.entities.filter((e) => e.components["Town/Field"] !== undefined && e.components["Town/Tile"] !== undefined)
  const within = (t: Tile, x: number, y: number, r: number) => x >= t.x - r && x <= t.x + t.size - 1 + r && y >= t.y - r && y <= t.y + t.size - 1 + r
  const nearWater = (t: Tile, r: number) => waters.some((c) => within(t, c.x, c.y, r))
  const shuffled = <T>(list: ReadonlyArray<T>) => list.map((e) => [next(), e] as const).sort((a, b) => a[0] - b[0]).map(([, e]) => e)
  const conditionOf = (e: Entity) => (e.components["Town/Condition"] as { value: number }).value
  const ignite: Array<number> = []
  const worn = new Map<number, number>()
  const doomed = new Set<number>()
  const drowned = new Set<number>()
  const hurt = (e: Entity, harm: number) => {
    const value = conditionOf(e) - Math.round(harm)
    if (value <= 0) doomed.add(e.id)
    else worn.set(e.id, value)
  }
  switch (s.disaster) {
    case "fire": {
      const weight = (e: Entity) => {
        const h = e.components["Town/House"] as { tier: number } | undefined
        if (h) return h.tier <= 1 ? 3 : 1
        return kinds[(e.components["Town/Building"] as { kind: KindId }).kind].hot ? 3 : 1
      }
      const total = targets.reduce((n, e) => n + weight(e), 0)
      let r = next() * total
      const first = targets.find((e) => (r -= weight(e)) < 0)
      if (first) {
        ignite.push(first.id)
        const at = tileOf(first)
        const close = targets.filter((e) => e.id !== first.id && within(tileOf(e), at.x, at.y, 2))
        if (severity > 0.8 && close.length > 0) ignite.push(close[Math.floor(next() * close.length)]!.id)
      }
      break
    }
    case "storm": {
      const k = Math.min(targets.length, 1 + Math.floor(severity * (w.typhoon ? 5 : 2.5)))
      for (const e of shuffled(targets).slice(0, k)) hurt(e, (250 + 450 * severity) * (0.7 + 0.3 * next()))
      break
    }
    case "flood": {
      for (const f of fields) if (nearWater(tileOf(f), 2) && next() < severity) drowned.add(f.id)
      const low = targets.filter((e) => nearWater(tileOf(e), 1))
      for (const e of shuffled(low).slice(0, Math.min(low.length, Math.floor(severity * 3)))) hurt(e, (200 + 300 * severity) * (0.7 + 0.3 * next()))
      break
    }
    case "frost":
      for (const f of fields) if (next() < 0.4 + 0.6 * severity) drowned.add(f.id)
      break
    case "pests":
      for (const f of fields) if (next() < 0.2 + 0.5 * severity) drowned.add(f.id)
      break
  }
  // Only fields with a crop on them lose one.
  const crops = fields.filter((f) => drowned.has(f.id) && (f.components["Town/Field"] as { growth: number }).growth > 0).length
  if (ignite.length > 0 || worn.size > 0 || drowned.size > 0)
    town.change((sn) => {
      for (const e of sn.entities) {
        const risk = e.components["Town/Risk"] as { fire: number } | undefined
        if (ignite.includes(e.id) && risk) e.components["Town/Risk"] = { ...risk, fire: RISK_MAX }
        const value = worn.get(e.id)
        if (value !== undefined) e.components["Town/Condition"] = { value }
        if (drowned.has(e.id)) e.components["Town/Field"] = { growth: 0 }
      }
    })
  const after = collapse(town, doomed, title, rules)
  after.run(DISASTER_MINUTES * 60)
  for (let extra = 0; extra < FIRE_SETTLE_MINUTES * 60 && burning(after); extra += 15) after.run(15)
  const standingNow = struckable(after.snapshot())
  const ids = new Set(standingNow.map((e) => e.id))
  const damaged = standingNow.filter((e) => worn.has(e.id) && conditionOf(e) < rules.condition.mend).length
  return { town: after, lost: targets.filter((e) => !ids.has(e.id)).length, damaged, crops }
}

export const summarize = (snapshot: Snapshot): Summary => {
  const w = read(snapshot)
  const standingBuildings = w.buildings.filter((b) => !b.site)
  const counts: Partial<Record<KindId, number>> = {}
  for (const b of standingBuildings) counts[b.kind] = (counts[b.kind] ?? 0) + 1
  return {
    homes: w.homes.filter((h) => !h.site).length,
    residents: residentsOf(w),
    settlers: w.census.settlers ?? 0,
    citizens: w.census.citizens ?? 0,
    burghers: w.census.burghers ?? 0,
    buildings: standingBuildings.length,
    kinds: counts,
    ruins: w.ruins.length,
    hall: w.hall,
    rank: w.fate.rank,
    coins: w.coins,
    stock: w.stock,
    paused: standingBuildings.filter((b) => b.status === "paused").length,
    problems: standingBuildings.filter((b) => PROBLEM_STATUSES.has(b.status)).length,
    productiveWorkplaces: standingBuildings.filter((b) => PRODUCTIVE_KINDS.has(b.kind) && !INOPERATIVE_STATUSES.has(b.status)).length,
    damaged: struckable(snapshot).filter((e) => (e.components["Town/Condition"] as { value: number }).value < wear.mend).length,
    minutes: Math.floor((w.tick - w.charter.founded) / 3600)
  }
}

/** New buildings between two summaries (the town hall's raising is told as `seatRaised`). */
const builtBetween = (before: Summary, after: Summary): Array<TownEvent> => {
  const events: Array<TownEvent> = []
  for (const [kind, n] of Object.entries(after.kinds) as Array<[KindId, number]>) {
    if (kind === "townhall") continue
    const more = n - (before.kinds[kind] ?? 0)
    if (more > 0) events.push({ kind: "built", building: kind, count: more })
  }
  return events
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000

export const advance = (input: AdvanceInput): AdvanceOutput => {
  const previous = (input.save ? JSON.parse(input.save) : {}) as Record<string, unknown> & {
    savedAt?: number
    agDevelopment?: { commitment?: number; points?: number }
    agConstruction?: { version?: number; pendingMinutes?: number; lastFundMinute?: number }
    agOperations?: Partial<OperationClock>
    agEnvironment?: EnvironmentState
    agLand?: LandPlan
    agControl?: unknown
    agIdeology?: unknown
  }
  // Check before opening, simulating, delivering goods, or replacing any save field.
  requireSaveWriter(previous)
  // The fresh snapshot replaces the old world. Keep only its extension fields alive during work.
  delete previous.world
  const hasDay = input.day !== undefined && Number.isFinite(input.day)
  const day = hasDay ? Math.trunc(input.day!) : 0
  const capacity = previous.agCapacity !== undefined || hasDay ? capacityAdoption(previous.agCapacity, day) : undefined
  const [ax, ay] = input.area ?? [0, 0]
  const weather = hasDay ? weatherOn(day, ax, ay) : null
  const priorCommitment = previous.agDevelopment?.commitment ?? 0
  const development = developmentOf(input.points, Math.max(Number.isFinite(input.commitment) ? input.commitment! : 0, Number.isFinite(priorCommitment) ? priorCommitment : 0))
  // The land the town stands on: its pace of crops, woods and fish, its sickness, fire and wear (`geography.ts`).
  const geography = geographyOf(input.geography, input.seed)
  // The town's ideology (`events.ts`) bears on its rules too: a tense town is less content and less orderly.
  let ideology: Ideology | null = ideologyOf(previous.agIdeology)
  let land = withIdeology(geographyPatches(geography, previous.agLand?.terminals.water?.kind ?? "none"), ideology)
  const pace = { field: land.find((p) => p.path === "grown.field")!.value as number, tree: land.find((p) => p.path === "grown.tree")!.value as number }
  const rulesOn = (w: Weather | null) => fedRules([...land, ...weatherPatches(w, development.protection, pace)])
  const fed = structuredClone(rulesOn(weather))
  const tier = tierOf(input.points)
  const term = hasDay ? termOf(input.seed, day) : 0
  // The official in office: the term's own, or the radicals' who seized the hall in this term (`events.ts`).
  const appointedOn = (d: number) => ({ temperament: temperamentOf(input.seed, tier.index, termOf(input.seed, d)), term: termOf(input.seed, d) })
  const seizedIn = (s: Ideology | null, appointed: Temperament) =>
    s?.seized && s.seized.term === term ? (temperaments.find((t) => t.id === s.seized!.temperament) ?? appointed) : appointed
  let official = hasDay ? seizedIn(ideology, temperamentOf(input.seed, tier.index, term)) : IDEAL
  let watches = keepsWatches(official)
  const name = nameOf(input.seed, tier.index, input.stem)
  const events: Array<TownEvent> = []
  const founding = !input.save
  let town = input.save ? open(input.save, fed) : found(input.seed, fed)
  if (founding) events.push({ kind: "founded", name })
  // The land drawn into the town (`landplan.ts`): water, ridges, dunes, reeds and the airstrip are written into
  // the world once (again when the land changes), terminals as the tier grows; nothing built moves. Only a call
  // that works the town lays it: a bookkeeping call (no time to run: a delivery settled, a save adopted) leaves
  // the world as it was.
  const priorLand = previous.agLand && previous.agLand.version === 1 ? previous.agLand : null
  const works = founding || (input.budgetMinutes ?? DEFAULT_BUDGET_MINUTES) > 0
  const landPlan = works ? landPlanOf(geography, input.seed, town.snapshot(), tier.index, priorLand) : priorLand
  if (landPlan && landPlan !== priorLand) {
    town.change((s) => applyLand(s, landPlan, priorLand))
    if ((landPlan.terminals.water?.kind ?? "none") !== (priorLand?.terminals.water?.kind ?? "none")) {
      land = withIdeology(geographyPatches(geography, landPlan.terminals.water?.kind ?? "none"), ideology)
      Object.assign(fed, structuredClone(rulesOn(weather)))
    }
  }
  let budget = Math.max(0, input.budgetMinutes ?? DEFAULT_BUDGET_MINUTES)
  let growth = Math.max(0, input.growthMinutes)
  let rebuild = Math.max(0, input.rebuildMinutes ?? 0)
  let repair = Math.max(0, input.repairMinutes ?? 0)
  const target = Math.max(growth, minutesFor(input.points))
  const earned = homesFor(input.points)
  const kept = Math.min(earned, Math.max(0, input.keptHomes ?? earned))
  const vitality = round4(input.vitality ?? (earned > 0 ? kept / earned : 1))
  const cap = keptCap(kept)
  const whole = vitality >= THRIVING_VITALITY
  const hungry = input.hungry ?? false
  let environment = hasDay ? settleEnvironment(previous.agEnvironment, input.seed, day, [ax, ay], town.snapshot(), development, hungry) : undefined
  const pumpCost = environment ? pumpDebit(previous.agEnvironment?.supply, environment.supply) : { wood: 0, tools: 0 }
  if (pumpCost.wood > 0 || pumpCost.tools > 0) town.change(s => withdrawPumpSupply(s, pumpCost))
  if (environment) Object.assign(fed, { sitePace: environmentRates(environment, day) })
  const purse: Purse = { left: Math.max(0, input.purse ?? Number.POSITIVE_INFINITY), spent: 0 }
  const legacy = exchange(town, input.goods ?? {})
  events.push(...legacy.events)
  const deliveries: Array<{ id: string; amount: number }> = []
  const seenDeliveries = new Set<string>()
  for (const delivery of input.deliveries ?? []) {
    if (!delivery.id || seenDeliveries.has(delivery.id) || !goodIds.includes(delivery.good) ||
        !Number.isSafeInteger(delivery.amount) || delivery.amount < 1 || delivery.amount > 1_000) throw new Error("Invalid shipment")
    seenDeliveries.add(delivery.id)
    const arrived = exchange(town, { [delivery.good]: delivery.amount })
    const amount = arrived.applied[delivery.good] ?? 0
    if (amount > 0) { deliveries.push({ id: delivery.id, amount }); events.push(...arrived.events) }
  }
  // The player's hand (`commands.ts`): their orders first, each answered; then the official works around what they
  // hold. The time the official would have spent building or mending while the player holds those domains is kept
  // for it, and given back when the player hands them back.
  const orders = applyCommands(town, input.commands ?? [], controlOf(previous.agControl), {
    allows: (kind) => {
      const q = quotaInput(read(town.snapshot()), development)
      return allows(capsFor(q), q.counts, kind)
    },
    homesRoom: () => cap - homesIn(town.snapshot()).length,
    hungry, tier: tier.index, term,
    stopped: (x, y) => (ideology?.stopped ?? []).some((q) => q.x === x && q.y === y)
  })
  let control = orders.control
  const holds = (d: Domain) => control.switches[d] === "manual"
  // 事件 (`events.ts`): the days since the last call (the wave, the day's events, the 牛棚) and the player's answers,
  // 平反 and stance. A town is quiet on the day it is founded (a raid reaching it then is noted, and does nothing). A
  // seizure puts the radicals' official in the hall.
  const eventReceipts: Array<Receipt> = []
  if (hasDay && founding) ideology = noteRaids({ ...FRESH, day }, day, (input.raids ?? []).map((r) => r.id))
  else if (hasDay) {
    const settled = settleEvents(town, ideology, {
      seed: input.seed, day, area: [ax, ay], tier: tier.index, officialOn: appointedOn, manual: holds("events"),
      influence: input.influence ?? null, raids: input.raids ?? [], orders: orders.events, purse,
      playerPaused: (x, y) => control.marks.some((m) => m.what === "paused" && m.x === x && m.y === y)
    }, fed)
    ideology = settled.ideology
    official = settled.official
    watches = keepsWatches(official)
    for (const event of settled.events) events.push({ kind: "campaign", event })
    eventReceipts.push(...settled.receipts)
    land = withIdeology(geographyPatches(geography, landPlan?.terminals.water?.kind ?? "none"), ideology)
    Object.assign(fed, structuredClone(rulesOn(weather)))
  } else for (const o of orders.events) eventReceipts.push({ id: o.id, applied: false, reason: "nothingThere" })
  const stoppedCells = new Set((ideology?.stopped ?? []).map((q) => `${q.x},${q.y}`))
  const campaignStopped = (x: number, y: number) => stoppedCells.has(`${x},${y}`)
  const may = officialMay(control, campaignStopped)
  const marked = (what: "built" | "paused") => {
    const cells = new Set(control.marks.filter((m) => m.what === what).map((m) => `${m.x},${m.y}`))
    return (x: number, y: number) => cells.has(`${x},${y}`)
  }
  const held = { build: control.held.build, repair: control.held.repair }
  if (holds("build")) { held.build += rebuild; rebuild = 0 } else { rebuild += held.build; held.build = 0 }
  if (holds("repair")) { held.repair += repair; repair = 0 } else { repair += held.repair; held.repair = 0 }
  const start = summarize(town.snapshot())

  // Fed again after a fall: the works reopen, relief arrives (once), and the official rebuilds with
  // the minutes the fallen buildings stood for, a minute at a time while it is still adding homes
  // upkeep keeps (once the town is whole again, the rest of them go on its other buildings).
  if (!hungry) {
    const paused = marked("paused")
    reopen(town, (x, y) => paused(x, y) || campaignStopped(x, y))
  }
  if (!hungry && input.relief) events.push(...relieve(town, tier.index))
  const homesNow = () => homesIn(town.snapshot()).length
  let stalled = 0
  const rebuilding = () => !hungry && rebuild > 1e-9 && ((homesNow() < cap && stalled < STALL_MINUTES) || whole)
  if (rebuilding()) {
    while (rebuilding() && budget > 1e-9) {
      const was = homesNow()
      const minutes = govern(town, fed, cap, Math.min(REBUILD_STEP_MINUTES, rebuild, budget), true, watches, undefined, development, may)
      rebuild = Math.max(0, rebuild - minutes)
      budget -= minutes
      stalled = homesNow() > was ? 0 : stalled + minutes
    }
  }
  const rebuilt = summarize(town.snapshot())
  if (rebuilt.homes > start.homes) events.push({ kind: "regrew", homes: rebuilt.homes - start.homes, total: rebuilt.homes, vitality })

  // Growth the points have earned and the town has not built yet. A town founded after its customer
  // stopped is built to what they earned first, then falls to what upkeep keeps: it shows what they
  // built, then its decline.
  // A new level: from the points the last call saw (every city level is the game's own city rank, so the
  // rank alone cannot tell a 大城市 from a 城市); older saves without them fall back to the rank.
  const priorPoints = previous.agDevelopment?.points
  const priorTier = typeof priorPoints === "number" && Number.isFinite(priorPoints) ? tierOf(priorPoints).index : null
  if (priorTier !== null ? tier.index > priorTier : tier.rank > start.rank) events.push({ kind: "tierUp", tier: tier.index, name })
  let raising = seat(town, tier.index)
  const construction = constructionPlan(growth, target, previous.agConstruction?.pendingMinutes, budget, raising ? RAISING_MINUTES : 0)
  let lastFundMinute = previous.agConstruction?.lastFundMinute
  if (construction.minutes > 0) {
    // Earned construction has its own material allocation. The public fund pays for discretionary
    // councils; filling the granary must never confiscate the development the customer's use earned.
    // Historical growth is still built before applying hunger, even when catch-up spans calls.
    // Material allocation happens once per simulation minute, not once per HTTP/tick call.
    // Splitting the same usage into small calls therefore cannot replenish the stores more often.
    const minutes = govern(town, fed, founding || hungry ? earned : cap, construction.minutes, true, watches,
      snapshot => {
        const minute = Math.floor(snapshot.resources["Town/Time"].step / 3600)
        if (minute === lastFundMinute) return false
        fund(town, tier.index, { left: Number.POSITIVE_INFINITY, spent: 0 })
        lastFundMinute = minute
        return true
      }, development, may)
    budget -= minutes
    // Held by the player, the earned building time ran without the official building: it is the official's later.
    if (holds("build")) held.build += minutes
    raising = raising && townHallRaising(town.snapshot())
  }
  growth = construction.growth
  const grown = summarize(town.snapshot())
  if (grown.hall > start.hall) events.push({ kind: "seatRaised", level: grown.hall })
  events.push(...builtBetween(start, grown))
  if (grown.homes !== rebuilt.homes) events.push({ kind: "homes", delta: grown.homes - rebuilt.homes, total: grown.homes })
  if (grown.ruins < start.ruins) events.push({ kind: "cleared", count: start.ruins - grown.ruins })

  // The weather's disasters: today's, and any the town has not had in the last few days. None while
  // the granary is empty (the works stand idle) or on the day the town is founded.
  if (weather && !hungry && !founding) {
    const from = Math.max(day - CATCH_UP_DAYS + 1, Math.trunc(input.weatherFrom ?? day - 1) + 1)
    for (let d = from; d <= day; d++) {
      const w = d === day ? weather : weatherOn(d, ax, ay)
      const hit = disasterOn(input.seed, w)
      if (!hit) continue
      const severity = round4(hit.severity * preparedFactor(official) * (1 - development.protection))
      const struck = strike(town, hit, w, severity, input.seed, name, fed)
      town = struck.town
      if (struck.lost > 0) repair += Math.max(0.5, struck.lost * REBUILD_PER_LOSS)
      events.push({ kind: "disaster", disaster: hit.disaster, severity, prepared: official.foresight >= 0.5, lost: struck.lost, damaged: struck.damaged, crops: struck.crops, sky: w.sky, typhoon: w.typhoon, day: d })
    }
  }
  // Repairs the player holds wait for them (or for the official, when they hand repairs back).
  if (holds("repair")) { held.repair += repair; repair = 0 }

  // A huddle (碰头会, a council session): the official tends what the "!" markers show, then governs a minute
  // without building anything new (upgrades, parks, paving), then rebuilds what disasters brought
  // down at its own pace. All of it is paid from the purse, less what the official keeps back.
  if (input.council && !hungry) {
    const drawnBefore = purse.spent
    const session: Purse = { left: purse.left * (1 - reserveShare(official)), spent: 0 }
    const inHand = official === IDEAL ? 1 : (1.25 - 0.5 * official.thrift) * (1 + 0.6 * official.vanity)
    fund(town, tier.index, session, inHand)
    const was = read(town.snapshot())
    const levels = new Map(was.buildings.filter((b) => !b.site).map((b) => [cellOf(b), b.level]))
    const tiersOf = (w: World) => new Map(w.homes.filter((h) => !h.site).map((h) => [`${h.tile.x},${h.tile.y}`, h.tier]))
    const homeTiers = tiersOf(was)
    const look = draws(PURPOSE.notice, input.seed, day, (town.snapshot().resources["Town/Time"] as { step: number }).step)
    const { items: remedies, missed } = tend(town, official, look, fed, may, holds)
    govern(town, fed, cap, COUNCIL_MINUTES, false, watches, undefined, development, may)
    let rebuilt = 0
    if (repair > 1e-9 && budget > 1e-9) {
      const minutes = Math.min(repair, rebuildPace(official), budget)
      fund(town, tier.index, session, inHand)
      const standingBefore = struckable(town.snapshot()).length
      govern(town, fed, cap, minutes, true, watches, undefined, development, may)
      rebuilt = Math.max(0, struckable(town.snapshot()).length - standingBefore)
      repair = Math.max(0, repair - minutes)
      budget -= minutes
    }
    purse.left -= session.spent
    purse.spent += session.spent
    const now = read(town.snapshot())
    const statusAt = new Map(now.buildings.filter((b) => !b.site).map((b) => [cellOf(b), b.status]))
    const items: Array<TendItem> = remedies.map(({ cell, ...item }) => {
      const status = statusAt.get(cell)
      const failed = item.slip === "forgot" || item.slip === "wrongGood" || item.slip === "pausedWorking"
      // A repair mends at once, whatever else the building is waiting on.
      if (item.problem === "damaged") return { ...item, fixed: item.action === "repair" && !failed }
      return { ...item, fixed: item.action !== "wait" && !failed && (status === undefined || !PROBLEM_STATUSES.has(status)) }
    })
    for (const b of now.buildings) if (!b.site && b.level > (levels.get(cellOf(b)) ?? b.level)) items.push({ building: b.kind, problem: "upgradeReady", action: "upgrade", fixed: true })
    const parks = now.parks.size - was.parks.size
    const paving = now.paved.size - was.paved.size
    let risen = 0
    for (const [cell, tierNow] of tiersOf(now)) if (tierNow > (homeTiers.get(cell) ?? tierNow)) risen++
    if (items.length > 0 || parks > 0 || paving > 0 || risen > 0 || missed > 0 || rebuilt > 0)
      events.push({ kind: "tended", items, points: round4(purse.spent - drawnBefore), parks: Math.max(0, parks), paving: Math.max(0, paving), risen, missed, rebuilt })
  }

  // Upkeep not paid: homes beyond what it keeps fall, and the minutes they stood for are owed back.
  const fallen = shrink(town, cap, input.seed, name, fed)
  town = fallen.town
  if (fallen.homes > 0) {
    rebuild += Math.max(0, growth - rebuild) * fallen.share
    events.push({ kind: "shrank", homes: fallen.homes, buildings: fallen.buildings, total: summarize(town.snapshot()).homes, vitality })
  }

  // The 编制 kept: whatever stands over its cap (built before quotas, or left over a smaller town) closes.
  const overQuota = enforceQuota(town, development, fed, marked("built"))
  if (overQuota.total > 0) events.push({ kind: "overQuota", closed: overQuota.closed, total: overQuota.total })

  // An empty granary: the works stand idle until the customer is back.
  if (hungry) halt(town)

  // Ordinary production continues on its own clock after construction reaches the land/time cap.
  // No new mayor decisions, construction credit, material grants or public-fund spending are made.
  const operations = operationPlan(previous.agOperations, previous.savedAt, input.savedAt ?? 0, budget, hungry, founding)
  const beforeWork = summarize(town.snapshot())
  for (let i = 0; i < Math.round(operations.minutes / CONSTRUCTION_STEP_MINUTES); i++) {
    if (hasDay) {
      const at = operations.start + (i + 1) * CONSTRUCTION_STEP_MINUTES * OPERATION_REAL_HOUR_MS
      const workDay = Math.floor((at + 8 * OPERATION_REAL_HOUR_MS) / (24 * OPERATION_REAL_HOUR_MS))
      Object.assign(fed, rulesOn(weatherOn(workDay, ax, ay)),
        { sitePace: environment ? environmentRates(environment, workDay) : undefined })
    }
    if (town.snapshot().resources["Town/Fate"].state === "over") town.edit({ type: "nextTerm" })
    town.run(DECIDE_SECONDS)
  }
  if (operations.minutes > 0) {
    Object.assign(fed, rulesOn(weather),
      { sitePace: environment ? environmentRates(environment, day) : undefined })
    const worked = summarize(town.snapshot())
    events.push(...builtBetween(beforeWork, worked))
    if (worked.homes !== beforeWork.homes) events.push({ kind: "homes", delta: worked.homes - beforeWork.homes, total: worked.homes })
  }

  // Adopt newly finished mines without backdating their rain; project a stopped face into the
  // existing status vocabulary. No Paused component is installed, so old writers can recover it.
  if (environment) {
    environment = settleEnvironment(environment, input.seed, day, [ax, ay], town.snapshot(), development, hungry)
    const stopped = new Set(environment.sites.filter(s => s.stopped).map(s => s.entity))
    if (stopped.size) town.change(s => { for (const e of s.entities) if (stopped.has(e.id)) e.components["Town/Status"] = "paused" })
  }
  const snapshot = town.snapshot()
  const after = summarize(snapshot)
  if (Math.abs(after.residents - start.residents) >= 5) events.push({ kind: "residents", delta: after.residents - start.residents, total: after.residents })
  // Done: the points' growth built and its seat standing; and when fed, rebuilding paused (the
  // official has stopped adding homes, or the minutes owed for them are used up).
  const done = growth >= minutesFor(input.points) - 1e-9 && !operations.pending && !townHallRaising(snapshot) && after.hall >= tier.hall && !rebuilding()
  const wish = createMayor({ rules: fed, homesCap: cap, build: false, watches, ratings: development }).upgradeWish(read(snapshot))
  const quota = quotaSummary(quotaInput(read(snapshot), development), kindOrder)
  // The households standing (the core's homes as built, the districts as drawn) and what they are entitled to (`metro.ts`).
  const metro = metroOf(input.seed, tier.index, input.keptHomes ?? householdsFor(input.points), homesFor(input.points), after.homes)
  const livelihood = livelihoodOf(read(snapshot))
  // What the player built or paused and is still standing so; the official's time held for it.
  control = pruneMarks({ ...control, held: { build: round4(held.build), repair: round4(held.repair) } }, snapshot)
  return {
    goodsApplied: legacy.applied,
    deliveries,
    save: fileOf(town, name, input.savedAt ?? 0, development, {
      ...previous,
      agCompatibility: writerRequirement(previous.agCompatibility),
      ...(capacity ? { agCapacity: capacity } : {}),
      agConstruction: { ...previous.agConstruction, version: 1, pendingMinutes: construction.pending, lastFundMinute },
      agOperations: { ...previous.agOperations, ...operations.clock },
      // The districts past the core, for the viewer to draw (`metro.ts`).
      agMetro: metro,
      // The land, for the viewer to draw and to run the same rules (`geography.ts`).
      agGeography: geography,
      ...(landPlan ? { agLand: landPlan } : {}),
      ...(environment ? { agEnvironment: environment } : {}),
      // Who runs what (`commands.ts`).
      agControl: control,
      // The campaign over the town and what it has done (`events.ts`).
      ...(ideology ? { agIdeology: ideology } : {})
    }),
    tier: tier.index,
    name,
    growthMinutes: growth,
    rebuildMinutes: rebuild,
    done,
    spent: round4(purse.spent),
    repairMinutes: round4(repair),
    weatherDay: hasDay ? day : null,
    // The official appointed for the term (AG keeps it, and its term's journal line); a seizure's radicals, who govern
    // in its place, are the campaign's (`summary.ideology.seized`).
    official: hasDay ? { temperament: temperamentOf(input.seed, tier.index, term).id, term } : null,
    summary: { ...after, development, geography, livelihood, ...(landPlan ? { land: landSummary(landPlan) } : {}), quota, metro, control: controlSummary(control), ...(ideology && hasDay ? { ideology: ideologySummary(ideology, campaignOn(day, [ax, ay])) } : {}), operations: operations.clock, ...(environment ? { environment: environmentSummary(environment) } : {}), wish: wish ? (read(snapshot).buildings.find((b) => b.tile.x === wish.tile.x && b.tile.y === wish.tile.y)?.kind ?? null) : null },
    events,
    receipts: [...orders.receipts, ...eventReceipts]
  }
}
