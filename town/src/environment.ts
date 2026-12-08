/**
 * Original AG mine-water model, in game units, not an engineering or historical reconstruction.
 * Calendar days are authoritative: opening a page never pumps a second day's water. Legacy towns
 * adopt at today's boundary without replaying an unseen disaster or moving an existing entity.
 * The saved substrate describes runoff and groundwater; it does not replace the island's terrain.
 */
import type { Snapshot } from "../inkline/src/game/headless.ts"
import { entrances } from "../inkline/src/game/world/grid.ts"
import type { Development } from "./development.ts"
import { weatherOn, type Weather } from "./weather.ts"

export const ENVIRONMENT_VERSION = 1
export const ENVIRONMENT_CATCH_UP_DAYS = 30
const SIDE = 16
const EPS = 1e-9
const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v))
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const round = (v: number) => Math.round(v * 1e9) / 1e9

export interface Substrate {
  readonly version: 1
  readonly generator: "ag-substrate-1"
  readonly size: 16
  /** Fixed, coherent subsurface cells. No standing home, road, tree or resource is relocated. */
  readonly permeability: ReadonlyArray<number>
  readonly aquifer: ReadonlyArray<number>
}
export type MineReason = "clear" | "waterlogged" | "flooded" | "recovering" | "noPower" | "noTools" | "unconnected" | "noDrainage"
export interface MineCondition {
  readonly entity: number
  readonly kind: "mine" | "quarry"
  readonly capacity: number
  readonly water: number
  readonly stopped: boolean
  readonly rate: number
  readonly reason: MineReason
  /** Explicit attached drainage equipment and its current service, not a second fictional factory. */
  readonly pumpLevel: number
  readonly pumpCapacity: number
  readonly outletCapacity: number
  readonly powered: boolean
  readonly tools: boolean
  readonly connected: boolean
  readonly pumping: boolean
  readonly wet: number
  readonly snow: number
  readonly totals: { readonly rain: number; readonly groundwater: number; readonly drained: number; readonly seeped: number; readonly overflow: number }
}
export interface EnvironmentState {
  readonly version: 1
  readonly profile: Substrate
  readonly throughDay: number
  readonly skippedDays: number
  readonly sites: ReadonlyArray<MineCondition>
  /** Start-of-day conditions for the existing bounded ordinary-work catch-up. */
  readonly history: ReadonlyArray<{ readonly day: number; readonly rates: Readonly<Record<number, number>> }>
}

// Independent hash channel: art/official random draws cannot change the town's groundwater.
const noise = (seed: number, x: number, y: number, channel: number) => {
  let n = (seed ^ Math.imul(x + 71, 0x45d9f3b) ^ Math.imul(y + 113, 0x27d4eb2d) ^ channel) >>> 0
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return ((n ^ n >>> 16) >>> 0) / 0x1_0000_0000
}
const field = (seed: number, channel: number) => Array.from({ length: SIDE * SIDE }, (_, i) => {
  const x = i % SIDE / 4, y = Math.floor(i / SIDE) / 4
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const a = noise(seed, ix, iy, channel) * (1 - fx) + noise(seed, ix + 1, iy, channel) * fx
  const b = noise(seed, ix, iy + 1, channel) * (1 - fx) + noise(seed, ix + 1, iy + 1, channel) * fx
  return round(a * (1 - fy) + b * fy)
})
export const substrateFor = (seed: number): Substrate => ({
  version: 1, generator: "ag-substrate-1", size: SIDE,
  permeability: field(seed, 0x173f2891), aquifer: field(seed, 0x6512cb31)
})
const checkedProfile = (profile: Substrate): Substrate => {
  if (profile?.version !== 1 || profile.generator !== "ag-substrate-1" || profile.size !== SIDE ||
      ![profile.permeability, profile.aquifer].every(a => Array.isArray(a) && a.length === SIDE * SIDE && a.every(v => finite(v) && v >= 0 && v <= 1)))
    throw new Error("Unsupported or invalid saved Town substrate")
  return profile
}

export interface WaterInput {
  readonly water: number
  readonly capacity: number
  readonly rain: number
  readonly groundwater: number
  readonly seepage: number
  readonly pump: number
  readonly outlet: number
}
/** Every unit enters, leaves through a named path, or remains. Overflow is recorded, never lost. */
export const waterBalance = (input: WaterInput) => {
  if (!Object.values(input).every(v => finite(v) && v >= 0) || input.capacity <= 0)
    throw new Error("Invalid mine water balance")
  const available = input.water + input.rain + input.groundwater
  const seeped = Math.min(available, input.seepage)
  const drained = Math.min(available - seeped, input.pump, input.outlet)
  const left = Math.max(0, available - seeped - drained)
  const overflow = Math.max(0, left - input.capacity)
  return { water: round(Math.min(input.capacity, left)), drained, seeped, overflow }
}

interface Site { readonly entity: number; readonly kind: "mine" | "quarry"; readonly cell: number; readonly level: number; readonly connected: boolean }
const sitesOf = (world: Snapshot): Site[] => {
  const roads = new Set(world.entities.filter(e => e.components["Town/Road"] !== undefined)
    .map(e => `${e.components["Town/Tile"].x},${e.components["Town/Tile"].y}`))
  return world.entities.flatMap(e => {
  const c = e.components, kind = c["Town/Building"]?.kind, tile = c["Town/Tile"]
  if (!["mine", "quarry"].includes(kind) || !tile || c["Town/Site"] || c["Town/Rising"]) return []
  return [{ entity: e.id, kind, cell: Math.floor(clamp(tile.y / 64, 0, .999) * SIDE) * SIDE + Math.floor(clamp(tile.x / 64, 0, .999) * SIDE),
    level: c["Town/Upgraded"]?.level ?? 0, connected: entrances(tile).some(c => roads.has(`${c.x},${c.y}`)) }]
  })
}
const zeros = () => ({ rain: 0, groundwater: 0, drained: 0, seeped: 0, overflow: 0 })
const rates = (sites: ReadonlyArray<MineCondition>) => Object.fromEntries(sites.map(s => [s.entity, s.rate]))
const rainOf = (w: Weather) => w.sky === "downpour" ? 8 : w.sky === "rain" ? 2 : w.sky === "gale" && w.typhoon ? 5 : 0

/** Hysteresis: crossing the stop line closes the face; falling below the recovery line reopens it. */
export const mineRate = (water: number, capacity: number, wasStopped: boolean) => {
  const share = clamp(water / capacity)
  const stopped = wasStopped ? share > .28 : share >= .72
  return { stopped, rate: stopped ? 0 : share >= .5 ? .35 : share >= .2 ? .7 : 1 }
}
const describe = (site: MineCondition, w: Weather): MineCondition => {
  const state = mineRate(site.water, site.capacity, site.stopped)
  const pumping = site.water > EPS && site.powered && site.tools && site.connected && site.pumpCapacity > 0 && site.outletCapacity > 0
  const reason: MineReason = !site.connected ? "unconnected" : state.stopped ? (pumping ? "recovering" : "flooded") :
    site.water / site.capacity >= .2 ? "waterlogged" : site.pumpLevel > 0 && !site.powered ? "noPower" :
    site.pumpLevel > 0 && !site.tools ? "noTools" : site.pumpLevel === 0 ? "noDrainage" : "clear"
  return { ...site, ...state, reason, pumping, wet: w.sky === "downpour" ? 1 : w.sky === "rain" ? .65 : site.water > .1 ? .35 : 0,
    snow: w.sky === "snow" ? .8 : w.sky === "frost" ? .2 : 0 }
}

/**
 * Daily hydrology is a deliberately bounded first slice. Existing usage-earned water/power service
 * pays for attached drainage modules. It is not a fuel/electricity network or a new terrain atlas.
 * Today's new equipment does not retroactively drain yesterday's water.
 */
export const settleEnvironment = (previous: EnvironmentState | undefined, seed: number, day: number,
  area: readonly [number, number], world: Snapshot, development: Development, hungry = false): EnvironmentState => {
  if (!Number.isSafeInteger(day)) throw new Error("Invalid environment day")
  if (previous && (previous.version !== 1 || !Number.isSafeInteger(previous.throughDay) || previous.throughDay > day))
    throw new Error("Unsupported or backwards saved Town environment")
  const profile = previous ? checkedProfile(previous.profile) : substrateFor(seed)
  const current = sitesOf(world)
  const old = new Map(previous?.sites.map(s => [s.entity, s]))
  const hasTools = world.entities.some(e => (e.components["Town/Inventory"]?.stock?.tools ?? 0) > 0)
  const make = (s: Site): MineCondition => old.get(s.entity) ?? {
    entity: s.entity, kind: s.kind, capacity: (s.kind === "mine" ? 12 : 8) + Math.max(0, s.level) * 4,
    water: 0, stopped: false, rate: 1, reason: "clear", pumpLevel: 0, pumpCapacity: 0, outletCapacity: 0,
    powered: false, tools: hasTools, connected: s.connected, pumping: false, wet: 0, snow: 0, totals: zeros()
  }
  const start = Math.max(previous?.throughDay ?? day, day - ENVIRONMENT_CATCH_UP_DAYS)
  // New mines adopt today rather than receiving rain from before they existed.
  let sites = current.filter(s => old.has(s.entity)).map(make)
  const history = [...(previous?.history ?? [])]
  const record = (d: number) => { const i = history.findIndex(h => h.day === d); const value = { day: d, rates: rates(sites) }; if (i < 0) history.push(value); else history[i] = value }
  for (let d = start; d < day; d++) {
    const w = weatherOn(d, ...area)
    sites = sites.map(s => {
      const info = current.find(c => c.entity === s.entity)!
      const permeability = profile.permeability[info.cell]!, aquifer = profile.aquifer[info.cell]!
      const rain = rainOf(w) * (1.2 - permeability * .6)
      const groundwater = .12 + aquifer * .6
      const pumped = s.powered && s.tools && s.connected ? s.pumpCapacity : 0
      const balance = waterBalance({ water: s.water, capacity: s.capacity, rain, groundwater,
        seepage: .12 + permeability * .5, pump: pumped, outlet: s.outletCapacity })
      return describe({ ...s, water: balance.water, totals: {
        ...s.totals,
        rain: s.totals.rain + rain, groundwater: s.totals.groundwater + groundwater,
        drained: s.totals.drained + balance.drained, seeped: s.totals.seeped + balance.seeped, overflow: s.totals.overflow + balance.overflow
      } }, weatherOn(d + 1, ...area))
    })
    record(d + 1)
  }
  const worked = new Map(sites.map(s => [s.entity, s]))
  sites = current.map(info => {
    const s = worked.get(info.entity) ?? make(info)
    const pumpLevel = Math.max(0, development.waterworks)
    return describe({ ...s, capacity: Math.max(s.capacity, (info.kind === "mine" ? 12 : 8) + Math.max(0, info.level) * 4), pumpLevel, pumpCapacity: Math.min(16, pumpLevel * 1.6),
      outletCapacity: Math.min(18, pumpLevel * 1.8), powered: development.power > 0 && !hungry,
      tools: hasTools, connected: info.connected }, weatherOn(day, ...area))
  })
  const currentRates = { day, rates: rates(sites) }
  const kept = history.filter(h => h.day >= day - 3 && h.day < day)
  return { ...previous, version: 1, profile, throughDay: day,
    skippedDays: (previous?.skippedDays ?? 0) + Math.max(0, start - (previous?.throughDay ?? day)),
    sites, history: [...kept, currentRates] }
}

export const environmentRates = (state: EnvironmentState, day: number): Readonly<Record<number, number>> =>
  state.history.find(h => h.day === day)?.rates ?? {}

export const environmentSummary = (state: EnvironmentState) => ({
  throughDay: state.throughDay, skippedDays: state.skippedDays,
  mines: state.sites.length, stopped: state.sites.filter(s => s.stopped).length,
  sites: state.sites.map(s => ({ entity: s.entity, kind: s.kind, water: s.water / s.capacity,
    rate: s.rate, reason: s.reason, pumping: s.pumping, pumpLevel: s.pumpLevel,
    powered: s.powered, tools: s.tools, wet: s.wet, snow: s.snow }))
})
