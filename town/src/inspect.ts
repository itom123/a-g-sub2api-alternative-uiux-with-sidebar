/**
 * The town read for people: what one building or home is doing (`inspect`), and the whole town's
 * figures (`ledger`), from a world as the engine saves it (or the viewer's live copy of it). Plain
 * numbers and ids only; AG's page words them in its own language and period (队部, 社员, 口粮, 出工),
 * never Inkline's game words. Reading changes nothing: the town stays watch-only.
 *
 * Original AG design. Sectors follow the usual three: farming, forestry, herding and fishing (农林牧渔);
 * mining, making and building (工矿制造); supply, stores, services and the town's own offices (供销与公共
 * 服务). Mining is industry, though it starts a chain. "Primary, secondary, tertiary" is the analysts'
 * classification (China's statistics adopted it in 1985), so the page names them in the period's words.
 */
import { CONDITION_MAX, goodIds, home, kinds, nextUpgrade, RISK_MAX, type GoodId, type KindId, type Need, type ServiceId, type Tier } from "../inkline/src/game/content/index.ts"
import { statuses, type Status } from "../inkline/src/game/schema.ts"
import type { EnvironmentState, MineReason } from "./environment.ts"

export type Sector = 1 | 2 | 3

/** Each kind's sector. */
export const sectorOf: Readonly<Record<KindId, Sector>> = {
  lumberjack: 1, forester: 1, fishery: 1, farm: 1, sheep: 1,
  quarry: 2, mine: 2, smokehouse: 2, sawmill: 2, smithy: 2, mill: 2, bakery: 2, weaver: 2, carpenter: 2, builder: 2,
  townhall: 3, warehouse: 3, granary: 3, market: 3, chapel: 3, firewatch: 3, healer: 3, hospital: 3, watchhouse: 3
}

export interface GoodCount {
  readonly good: GoodId
  readonly amount: number
}

/** How a place stands: its upkeep (1 whole) and its three risks (0 none, 1 at the brink); where it stands and whether it is stopped. */
export interface Keeping {
  readonly condition: number
  readonly fire: number
  readonly health: number
  readonly order: number
  readonly burning: boolean
  /** Its cell on the grid (its corner), for the player's orders (`commands.ts`). */
  readonly cell: { readonly x: number; readonly y: number }
  /** Stopped: a workplace paused, or a home closed. */
  readonly paused: boolean
  /** What the player holds of it (AG's viewer fills this from the save's control): built or paused by them. */
  readonly held?: "built" | "paused"
}

/** A place still going up: the share of its materials in, and what it still waits for. */
export interface SiteRead {
  readonly share: number
  readonly owed: ReadonlyArray<GoodCount>
  /** Its materials are all in and it is rising. */
  readonly rising: boolean
}

export interface BuildingInspection extends Keeping {
  readonly environment?: { readonly day: number; readonly water: number; readonly rate: number; readonly reason: MineReason; readonly pumpLevel: number; readonly powered: boolean; readonly fuel?: boolean; readonly fuelUsed?: number; readonly toolsUsed?: number; readonly tools: boolean; readonly pumping: boolean }
  readonly type: "building"
  readonly id: number
  readonly kind: KindId
  readonly sector: Sector
  /** 0 as first built; each upgrade one more. */
  readonly level: number
  /** The town's seat (its hall): the page names it by the town's tier (队部, 大队部, 镇委, 市委). */
  readonly hall: boolean
  readonly status: Status
  /** Hands it needs and hands at work (出工). */
  readonly staff: { readonly needed: number; readonly assigned: number } | null
  /** What it makes: from what, how much a batch, a batch every so many seconds, this batch's progress, and all it has made. */
  readonly makes: { readonly input: GoodId | null; readonly inputs: number; readonly output: GoodId; readonly batch: number; readonly seconds: number; readonly progress: number; readonly made: number } | null
  /** What it serves the homes around it. */
  readonly serves: ServiceId | null
  /** What it holds now (goods it has), and how much it may hold of each. */
  readonly stock: ReadonlyArray<GoodCount>
  readonly cap: number | null
  readonly carriers: number
  readonly site: SiteRead | null
  /** It can be upgraded now (a next level, nothing under way); the town's rank and stores decide whether it goes. */
  readonly upgradable: boolean
  /**
   * Stopped by a campaign (AG's viewer fills this from the save's ideology, `events.ts`): which event stopped it and
   * the day it reopens (a 批斗会 took its master, a rally its crew, fighting reached it).
   */
  readonly campaign?: { readonly why: string; readonly until: number }
}

export interface HomeInspection extends Keeping {
  readonly type: "home"
  readonly id: number
  readonly tier: Tier
  readonly residents: number
  /** Who lives there: commune members (社员) in the first tier, workers' families above. */
  readonly crew: "settlers" | "citizens"
  /** The tier's needs: met or not, and how long what was brought lasts (1 just brought, 0 run out). */
  readonly needs: ReadonlyArray<{ readonly need: Need; readonly met: boolean; readonly left: number }>
  readonly sick: boolean
  readonly site: SiteRead | null
}

export interface RuinInspection {
  readonly type: "ruin"
  readonly id: number
  readonly cause: "burnt" | "collapsed" | "derelict"
  readonly cell: { readonly x: number; readonly y: number }
}

export interface ParkInspection {
  readonly type: "park"
  readonly id: number
  readonly ground: string
  readonly prop: string
  readonly cell: { readonly x: number; readonly y: number }
}

export type Inspection = BuildingInspection | HomeInspection | RuinInspection | ParkInspection

/** The whole town's figures. */
export interface TownLedger {
  readonly homes: number
  /** People by home tier: commune members (tier 1), workers' families (tier 2), and those in the finest homes (tier 3). */
  readonly people: { readonly settlers: number; readonly citizens: number; readonly burghers: number; readonly total: number }
  /** Work: hands wanted and hands at work. */
  readonly labour: { readonly jobs: number; readonly employed: number }
  /** For each need, the homes that have it met, of the homes whose tier needs it. */
  readonly needs: ReadonlyArray<{ readonly need: Need; readonly met: number; readonly of: number }>
  /** The town's food in store (fish, smoked fish, steamed buns), and the meals it ate and let rot in the last minute. */
  readonly larder: { readonly stored: number; readonly eaten: number; readonly rotted: number }
  /** Everything in the town's stores (its hall, warehouses and granaries), by good. */
  readonly stores: ReadonlyArray<GoodCount>
  /** The town's spirits, -100 to 100 (干劲). */
  readonly spirit: number
  /** Workplaces by sector, and by what they are doing. */
  readonly sectors: Readonly<Record<Sector, number>>
  readonly works: Readonly<Record<Status, number>>
  /** Workplaces still going up. */
  readonly sites: number
  readonly sick: number
  readonly burning: number
  readonly fields: number
  readonly parks: number
  readonly ruins: number
}

/** A world as the engine saves it: `save.world`, or the viewer's `runtime.snapshot()`. */
export interface WorldData {
  readonly environment?: Pick<EnvironmentState, "throughDay" | "sites">
  readonly entities: ReadonlyArray<{ readonly id: number; readonly components: Readonly<Record<string, unknown>> }>
  readonly resources: Readonly<Record<string, unknown>>
}

type Components = Readonly<Record<string, unknown>>

const share = (value: number, of: number) => (of > 0 ? Math.max(0, Math.min(1, value / of)) : 0)
const goodsOf = (amounts: unknown): Array<GoodCount> => {
  const a = (amounts ?? {}) as Partial<Record<GoodId, number>>
  return goodIds.filter((g) => (a[g] ?? 0) > 0).map((g) => ({ good: g, amount: Math.round(a[g] ?? 0) }))
}

const cellOf = (c: Components) => {
  const t = c["Town/Tile"] as { x?: number; y?: number } | undefined
  return { x: t?.x ?? 0, y: t?.y ?? 0 }
}
const keeping = (c: Components): Keeping => {
  const risk = (c["Town/Risk"] ?? {}) as { fire?: number; health?: number; order?: number }
  const condition = (c["Town/Condition"] as { value?: number } | undefined)?.value ?? CONDITION_MAX
  return {
    condition: share(condition, CONDITION_MAX),
    fire: share(risk.fire ?? 0, RISK_MAX),
    health: share(risk.health ?? 0, RISK_MAX),
    order: share(risk.order ?? 0, RISK_MAX),
    burning: c["Town/Burning"] !== undefined,
    cell: cellOf(c),
    paused: c["Town/Paused"] !== undefined
  }
}

const siteOf = (c: Components): SiteRead | null => {
  const site = c["Town/Site"] as { owed: Record<GoodId, number>; total: number } | undefined
  const rising = c["Town/Rising"] !== undefined
  if (!site && !rising) return null
  const owed = goodsOf(site?.owed)
  const left = owed.reduce((n, g) => n + g.amount, 0)
  return { share: site ? 1 - share(left, site.total) : 1, owed, rising }
}

/** What one entity of the world is: a building, a home, a ruin or a piece of park; null for anything else. */
export const inspect = (world: WorldData, id: number): Inspection | null => {
  const entity = world.entities.find((e) => e.id === id)
  if (!entity) return null
  const c = entity.components
  const building = c["Town/Building"] as { kind: KindId } | undefined
  if (building && kinds[building.kind]) {
    const kind = building.kind
    const staff = c["Town/Staff"] as { needed: number; assigned: number } | undefined
    const recipe = c["Town/Recipe"] as { input: GoodId | null; inputs: number; output: GoodId; batch: number; period: number; progress: number; made: number } | undefined
    const inventory = c["Town/Inventory"] as { stock: Record<GoodId, number>; cap: number } | undefined
    const status = c["Town/Status"] as Status | undefined
    const environment = world.environment?.sites.find(s => s.entity === id)
    return {
      type: "building",
      id,
      kind,
      sector: sectorOf[kind],
      level: (c["Town/Upgraded"] as { level?: number } | undefined)?.level ?? 0,
      hall: c["Town/TownHall"] !== undefined,
      status: status !== undefined && (statuses as ReadonlyArray<string>).includes(status) ? status : "building",
      staff: staff ? { needed: staff.needed, assigned: staff.assigned } : null,
      makes: recipe
        ? { input: recipe.input, inputs: recipe.inputs, output: recipe.output, batch: recipe.batch, seconds: Math.round((recipe.period / 60) * 10) / 10, progress: share(recipe.progress, recipe.period), made: recipe.made }
        : null,
      serves: (c["Town/Service"] as { service?: ServiceId } | undefined)?.service ?? null,
      stock: goodsOf(inventory?.stock),
      cap: inventory?.cap ?? null,
      carriers: (c["Town/Carriers"] as { count?: number } | undefined)?.count ?? 0,
      site: siteOf(c),
      upgradable: c["Town/TownHall"] === undefined && c["Town/Site"] === undefined && c["Town/Rising"] === undefined && c["Town/Works"] === undefined &&
        nextUpgrade(kinds[kind], (c["Town/Upgraded"] as { level?: number } | undefined)?.level ?? 0) !== null,
      ...(environment ? { environment: { day: world.environment!.throughDay, water: share(environment.water, environment.capacity), rate: environment.rate,
        reason: environment.reason, pumpLevel: environment.pumpLevel, powered: environment.powered, tools: environment.tools, pumping: environment.pumping,
        ...(environment.fuel !== undefined ? { fuel: environment.fuel, fuelUsed: environment.totals.fuelUsed ?? 0, toolsUsed: environment.totals.toolsUsed ?? 0 } : {}) } } : {}),
      ...keeping(c)
    }
  }
  const house = c["Town/House"] as ({ tier: Tier; residents: number } & Record<Need, number>) | undefined
  if (house) {
    const needs = home.tiers[house.tier]?.needs ?? []
    return {
      type: "home",
      id,
      tier: house.tier,
      residents: house.residents,
      crew: house.tier === 1 ? "settlers" : "citizens",
      needs: needs.map((need) => ({ need, met: (house[need] ?? 0) > 0, left: share(house[need] ?? 0, home.lasts[need]) })),
      sick: c["Town/Sick"] !== undefined,
      site: siteOf(c),
      ...keeping(c)
    }
  }
  const ruin = c["Town/Ruin"] as { cause: RuinInspection["cause"] } | undefined
  if (ruin) return { type: "ruin", id, cause: ruin.cause, cell: cellOf(c) }
  const park = c["Town/Park"] as { ground: string; prop: string } | undefined
  if (park) return { type: "park", id, ground: park.ground, prop: park.prop, cell: cellOf(c) }
  return null
}

/** The whole town's figures, counted from its world. */
export const ledger = (world: WorldData): TownLedger => {
  const people = { settlers: 0, citizens: 0, burghers: 0 }
  const needs = new Map<Need, { met: number; of: number }>((["food", "bread", "cloth", "faith", "furniture"] as const).map((n) => [n, { met: 0, of: 0 }]))
  const works = Object.fromEntries(statuses.map((s) => [s, 0])) as Record<Status, number>
  const sectors: Record<Sector, number> = { 1: 0, 2: 0, 3: 0 }
  const stores: Partial<Record<GoodId, number>> = {}
  let homes = 0, jobs = 0, employed = 0, sites = 0, sick = 0, burning = 0, fields = 0, parks = 0, ruins = 0
  for (const { components: c } of world.entities) {
    if (c["Town/Burning"] !== undefined) burning += 1
    if (c["Town/Field"] !== undefined) fields += 1
    if (c["Town/Park"] !== undefined) parks += 1
    if (c["Town/Ruin"] !== undefined) ruins += 1
    const going = c["Town/Site"] !== undefined || c["Town/Rising"] !== undefined
    const house = c["Town/House"] as ({ tier: Tier; residents: number } & Record<Need, number>) | undefined
    if (house && !going && c["Town/Paused"] === undefined) {
      homes += 1
      if (house.tier === 1) people.settlers += house.residents
      else people.citizens += house.residents
      if (house.tier === 3) people.burghers += house.residents
      if (c["Town/Sick"] !== undefined) sick += 1
      for (const need of home.tiers[house.tier]?.needs ?? []) {
        const n = needs.get(need)
        if (!n) continue
        n.of += 1
        if ((house[need] ?? 0) > 0) n.met += 1
      }
    }
    const building = c["Town/Building"] as { kind: KindId } | undefined
    if (building && kinds[building.kind]) {
      if (going) sites += 1
      else {
        sectors[sectorOf[building.kind]] += 1
        const status = c["Town/Status"] as Status | undefined
        if (status !== undefined && status in works) works[status] += 1
        const staff = c["Town/Staff"] as { needed: number; assigned: number } | undefined
        if (staff) {
          jobs += staff.needed
          employed += staff.assigned
        }
      }
      if (c["Town/Storage"] !== undefined) {
        const stock: Partial<Record<GoodId, number>> = (c["Town/Inventory"] as { stock?: Record<GoodId, number> } | undefined)?.stock ?? {}
        for (const g of goodIds) stores[g] = (stores[g] ?? 0) + (stock[g] ?? 0)
      }
    }
  }
  const pantry = (world.resources["Town/Pantry"] ?? {}) as { eatenLast?: number; rottedLast?: number }
  const mood = (world.resources["Town/Mood"] ?? {}) as { approval?: number }
  return {
    homes,
    people: { ...people, total: people.settlers + people.citizens },
    labour: { jobs, employed },
    needs: [...needs.entries()].filter(([, n]) => n.of > 0).map(([need, n]) => ({ need, ...n })),
    larder: { stored: Math.round((stores.fish ?? 0) + (stores.smoked ?? 0) + (stores.bread ?? 0)), eaten: pantry.eatenLast ?? 0, rotted: pantry.rottedLast ?? 0 },
    stores: goodsOf(stores),
    spirit: Math.max(-100, Math.min(100, Math.round(mood.approval ?? 0))),
    sectors,
    works,
    sites,
    sick,
    burning,
    fields,
    parks,
    ruins
  }
}
