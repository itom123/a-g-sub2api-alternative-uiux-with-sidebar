/**
 * The official who runs a customer's town (组长, 村书记, 镇长, 市长): Inkline Town's "sensible" bot
 * (upstream `scripts/balance.ts` at e2b02f4, Apache-2.0, Copyright 2026 Sandro Maglione), turned
 * into a module. AG changes, all marked `AG:`: one official per town (its memory of roads and
 * waits is its own), no command line, no other kinds of mayor, a cap on homes per tier, so a town
 * grows finer rather than wider until the customer's use raises its tier, a council mode in which
 * the official tends and improves the town but builds nothing new, and the town's 编制 (`quota.ts`):
 * no kind past its cap.
 *
 * The official only does what a player could: it reads the world, then pushes the same edits the
 * page does.
 */
import { goodIds, home, kinds, ROAD_COST, type Amounts, type CharterValue, type GoodId, type GroundId, type Kind, type KindId, type PropId } from "../inkline/src/game/content/index.ts"
import * as content from "../inkline/src/game/content/index.ts"
import { around, canPlace, DIRS, entrances, GridBuilder, isRoad, key, doors, nearest, reach, roadPrint, useAt, type Use } from "../inkline/src/game/world/grid.ts"
import { parksOf, ringOf, effectAt } from "../inkline/src/game/world/appeal.ts"
import { GRID, inside, type Point } from "../inkline/src/game/world/iso.ts"
import type { GridValue } from "../inkline/src/game/schema.ts"
import type { Snapshot } from "../inkline/src/game/headless.ts"
import { goalsOf, seasonAt } from "../inkline/src/game/schedule.ts"
import type { Edit } from "../inkline/src/game/edits.ts"
import type { Rules } from "../inkline/src/game/rules/config.ts"
import { capacity, mealsOf, moreAdmin, taxOf } from "../inkline/src/game/rules/households.ts"
import { infillPlots, infillRoad } from "./infill.ts"
import { LEGACY_MAX_HOMES } from "./tiers.ts"
import { allows, capsFor, type Ratings } from "./quota.ts"

// ── Reading the world ─────────────────────────────────────────────────────

export interface Tile {
  readonly x: number
  readonly y: number
  readonly size: number
}

export interface World {
  readonly grid: GridValue
  /** Desirability by cell (see `appeal.ts`), paved road cells, and ruins. */
  readonly appeal: ReadonlyArray<number>
  readonly paved: ReadonlySet<number>
  /** Cells of park, by `key`: their ground and furnishing. */
  readonly parks: ReadonlyMap<number, { readonly x: number; readonly y: number; readonly ground: GroundId; readonly prop: PropId | "none" }>
  readonly ruins: ReadonlyArray<{ readonly id: number; readonly tile: Tile }>
  /** Cells of ore rocks (other rocks are stone). */
  readonly ore: ReadonlySet<number>
  readonly buildings: ReadonlyArray<{ readonly kind: KindId; readonly tile: Tile; readonly status: string; readonly site: boolean; readonly nearby: number; readonly level: number; readonly works: boolean }>
  /** The town hall's upgrades: 1 a guildhall, 2 a city hall. */
  readonly hall: number
  readonly homes: ReadonlyArray<{
    readonly tile: Tile
    readonly tier: number
    readonly residents: number
    readonly site: boolean
    readonly risk: { readonly fire: number; readonly health: number; readonly order: number }
    readonly condition: number
    /** Bread, cloth, and faith all met: only its street keeps it from being a citizens' home. */
    readonly provided: boolean
  }>
  readonly stock: Amounts
  /** Each good's price with traders, in percent of the usual. */
  readonly prices: Amounts
  readonly coins: number
  readonly census: Record<string, number>
  readonly ledger: { readonly taxes: number; readonly trade: number; readonly upkeep: number; readonly admin: number }
  readonly policy: { readonly settlers: number; readonly citizens: number; readonly sells: ReadonlyArray<GoodId>; readonly buys: ReadonlyArray<GoodId>; readonly reserve: number }
  readonly mood: { readonly approval: number; readonly target: number }
  readonly crown: { readonly open: boolean; readonly good: GoodId; readonly amount: number; readonly met: number; readonly missed: number }
  readonly fate: { readonly state: string; readonly reason: string; readonly at: number; readonly score: number; readonly goalSince: number; readonly rank: number }
  readonly charter: { readonly size: CharterValue["size"]; readonly term: number; readonly founded: number }
  readonly tick: number
}

export const read = (snapshot: Snapshot): World => {
  const r = snapshot.resources
  const builder = new GridBuilder(r["Town/Land"].mask)
  const buildings: Array<World["buildings"][number]> = []
  const homes: Array<World["homes"][number]> = []
  const stock: Record<string, number> = Object.fromEntries(goodIds.map((g) => [g, 0]))
  const ore = new Set<number>()
  const paved = new Set<number>()
  const parks = new Map<number, { x: number; y: number; ground: GroundId; prop: PropId | "none" }>()
  const ruins: Array<World["ruins"][number]> = []
  for (const e of snapshot.entities) {
    const c = e.components
    const tile = c["Town/Tile"] as Tile | undefined
    if (!tile) continue
    const use: Use = c["Town/Road"] ? "road" : c["Town/Park"] ? "park" : c["Town/House"] ? "house" : c["Town/Tree"] ? "tree" : c["Town/Rock"] ? "rock" : c["Town/Water"] ? "water" : c["Town/Field"] ? "field" : c["Town/Ruin"] ? "ruin" : "building"
    builder.claim(tile, e.id, use)
    if (c["Town/Rock"]?.ore) ore.add(key(tile.x, tile.y))
    if (c["Town/Paved"]) paved.add(key(tile.x, tile.y))
    if (c["Town/Park"]) parks.set(key(tile.x, tile.y), { x: tile.x, y: tile.y, ...c["Town/Park"] })
    if (c["Town/Ruin"]) ruins.push({ id: e.id, tile })
    if (c["Town/Building"]) buildings.push({ kind: c["Town/Building"].kind, tile, status: c["Town/Status"], site: !!c["Town/Site"], nearby: c["Town/Staff"]?.nearby ?? 0, level: c["Town/Upgraded"]?.level ?? 0, works: !!c["Town/Works"] })
    if (c["Town/House"])
      homes.push({
        tile,
        tier: c["Town/House"].tier,
        residents: c["Town/House"].residents,
        site: !!c["Town/Site"] || !!c["Town/Rising"],
        risk: c["Town/Risk"] ?? { fire: 0, health: 0, order: 0 },
        condition: c["Town/Condition"]?.value ?? 1000,
        provided: c["Town/House"].bread > 0 && c["Town/House"].cloth > 0 && c["Town/House"].faith > 0
      })
    if (c["Town/Storage"] && c["Town/Inventory"]) for (const g of goodIds) stock[g] = (stock[g] ?? 0) + c["Town/Inventory"].stock[g]
  }
  return {
    grid: { ...builder.value(), roads: roadPrint(builder.value()) },
    appeal: r["Town/Appeal"].cells,
    paved,
    parks,
    ruins,
    ore,
    buildings,
    hall: buildings.find((b) => b.kind === "townhall")?.level ?? 0,
    homes,
    stock: stock as Amounts,
    prices: r["Town/Market"].prices,
    coins: r["Town/Treasury"].coins,
    census: r["Town/Census"],
    ledger: r["Town/Ledger"],
    policy: r["Town/Policy"],
    mood: r["Town/Mood"],
    crown: r["Town/Crown"],
    fate: r["Town/Fate"],
    charter: r["Town/Charter"],
    tick: r["Town/Time"].step
  }
}

type Bot = "sensible" | "greedy" | "idle" | "crowded" | "uncovered" | "sprawl"

export interface MayorOptions {
  /** The rules the town runs under (households and taxes are read from them). */
  readonly rules: Rules
  /** AG: the most homes the official may build. */
  readonly homesCap: number
  /**
   * AG: false in a council session (例会): the official keeps its policy (taxes, trade, pauses),
   * clears ruins, makes the upgrades it wishes for and lays parks and paving, but adds no building,
   * home or road. Default true.
   */
  readonly build?: boolean
  /**
   * AG: false for an official whose temperament neglects them (see `temperament.ts`): no fire
   * watches, healers or watch houses are added. Default true.
   */
  readonly watches?: boolean
  /**
   * AG: the ratings the town has built (`development.ts`). Its 编制 (`quota.ts`) caps every kind the
   * official may add: none past its cap, and no mine or smithy at 工业 0 级. Zero ratings when absent.
   */
  readonly ratings?: Ratings
}

/** AG: one official for one town: `decide` reads the world and answers with the edits to make. */
export const createMayor = ({ rules, homesCap, build = true, watches = true, ratings = { waterworks: 0, power: 0, industry: 0 } }: MayorOptions) => {
  // AG: always the sensible mayor; the other kinds stay in the code as upstream wrote it.
  const bot = "sensible" as Bot
  /** Mayors who look after the neighbourhood: parks, paving, homes away from industry. */
  const zoned = () => bot !== "crowded" && bot !== "idle" && bot !== "sprawl"
  /** Mayors who keep fire watches, healers, and watch houses. */
  const covered = () => watches && bot !== "uncovered" && bot !== "idle"
  /** Mayors who run the town as the sensible one does (taxes, trade, the crown). */
  const sensible = () => bot === "sensible" || bot === "crowded" || bot === "uncovered"
  // ── The bot ───────────────────────────────────────────────────────────────

  /** Can pay for it and keep a little in hand (more while the town is losing coins). */
  const affordable = (w: World, cost: Kind["cost"]) =>
    w.coins >= cost.coins + (net(w) < 0 ? 400 : Math.max(150, w.ledger.upkeep + w.ledger.admin)) && Object.entries(cost.materials).every(([g, n]) => w.stock[g as keyof Amounts] >= (n ?? 0))
  const net = (w: World) => w.ledger.taxes + w.ledger.trade - w.ledger.upkeep - w.ledger.admin
  const residents = (w: World) => w.census.settlers! + w.census.citizens!
  const unlocked = (w: World, kind: Kind) => residents(w) >= kind.unlock.residents && w.census.citizens! >= kind.unlock.citizens
  const count = (w: World, kind: KindId) => w.buildings.filter((b) => b.kind === kind).length
  /** AG: one more of a kind keeps the town within its 编制 (sites count: the official will finish them). */
  const within = (w: World, kind: KindId) => {
    const counts: Partial<Record<KindId, number>> = {}
    for (const b of w.buildings) counts[b.kind] = (counts[b.kind] ?? 0) + 1
    const caps = capsFor({ homes: w.homes.length, buildings: w.buildings.filter((b) => b.kind !== "townhall").length, ratings, counts })
    return allows(caps, counts, kind)
  }
  /**
   * AG: at its cap, a gatherer that has worked out everything in reach (a quarry or a mine with no rock
   * left, a woodcutter with no trees and no forester replanting) is closed so one can go up where the
   * land still has some. Fish and replanted woods come back by themselves, so those wait.
   */
  const workedOut = (w: World, kind: KindId) => {
    if (kind !== "quarry" && kind !== "mine" && kind !== "lumberjack") return null
    return w.buildings.find((b) => b.kind === kind && !b.site && b.status === "starved" && score(w, kinds[kind], b.tile) === 0 &&
      (kind !== "lumberjack" || !w.buildings.some((f) => f.kind === "forester" && !f.site && Math.abs(f.tile.x - b.tile.x) <= 5 && Math.abs(f.tile.y - b.tile.y) <= 5))) ?? null
  }
  const citizenHomeTarget = (w: World) => Math.ceil(Math.max(content.sizes[w.charter.size].goal.residents, residents(w)) * content.fate.citizens / content.home.tiers[2].residents * 4 / 3)
  const sites = (w: World) => w.buildings.filter((b) => b.site).length + w.homes.length - w.homes.filter((h) => h.residents > 0 || h.tier > 1).length

  const sourceUse: Record<string, Use> = { tree: "tree", stone: "rock", ore: "rock", water: "water", field: "empty" }
  const middle = GRID / 2

  /** How good a spot is for a kind: how much of what it works lies within reach (or 1 for anything else). */
  const score = (w: World, kind: Kind, tile: Tile): number => {
    const g = kind.gathers ?? (kind.plants ? { source: "field", radius: kind.plants.radius } : null)
    if (!g) return 1
    const want = sourceUse[g.source]!
    // Fish come back to a cell only so fast (see `RESTOCK_TICKS`): water another fishery already works hardly counts.
    const fished = (c: Point) => g.source === "water" && w.buildings.some((b) => b.kind === "fishery" && ringOf(b.tile, c.x, c.y) <= g.radius)
    return around(tile, g.radius).filter((c) => useAt(w.grid, c.x, c.y) === want && (want !== "rock" || w.ore.has(key(c.x, c.y)) === (g.source === "ore")) && !fished(c)).length
  }

  /** Where to put a kind: road at a door, room for it, and (for gatherers) the most to work, nearest the middle as a tiebreak. */
  const spotFor = (w: World, kind: Kind): Point | null => {
    const workersRoads = w.homes.map(home => ({ home, roads: reach(w.grid, doors(w.grid, home.tile)) }))
    let best: { cell: Point; value: number } | null = null
    const needs = kind.gathers ? (kind.gathers.source === "tree" ? 8 : kind.gathers.source === "water" ? 4 : kind.gathers.source === "field" ? 0 : 2) : 0
    for (let y = 0; y + kind.size <= GRID; y++) {
      for (let x = 0; x + kind.size <= GRID; x++) {
        const tile = { x, y, size: kind.size }
        // Gatherers go where the land is, plan or no plan.
        if (!canPlace(w.grid, tile) || (!kind.gathers && offPlan(tile))) continue
        if (!entrances(tile).some((c) => isRoad(w.grid, c.x, c.y))) continue
        const s = score(w, kind, tile)
        if (s < needs) continue
        // A forester belongs beside a lumberjack, replanting what it fells.
        if (kind.id === "forester" && !w.buildings.some((b) => b.kind === "lumberjack" && Math.abs(b.tile.x - x) <= 5 && Math.abs(b.tile.y - y) <= 5)) continue
        // A zoning mayor keeps dirty workshops a couple of cells clear of homes; services go among the homes.
        const dirty = zoned() && kind.appeal && kind.appeal.value < 0
          ? w.homes.reduce((n, h) => n + effectAt(kind.appeal!, ringOf(tile, h.tile.x, h.tile.y)) * (h.tier >= 2 ? 6 : 2), 0)
          : 0
        // A fire watch, healer, or watch house goes among the homes whose signs are up; a builder among run-down ones.
        const risky = kind.service?.service === "fire" || kind.service?.service === "health" || kind.service?.service === "order" ? kind.service.service : null
        const amid = risky !== null
          ? w.homes.filter((h) => h.risk[risky] >= content.risk.warn * 0.6 && ringOf(tile, h.tile.x, h.tile.y) <= 6).length * 3
          : kind.service?.service === "repair"
            ? w.homes.filter((h) => h.condition < 700 && ringOf(tile, h.tile.x, h.tile.y) <= 6).length * 3
            : kind.service && kind.id !== "market" ? homesAround(w, tile, 4) : 0
        // Workers walk at most `COMMUTE` road cells: a workplace well away from every home stands empty.
        if (w.homes.length > 0 && kind.workers > 0) {
          const entrances = doors(w.grid, tile)
          const workers = workersRoads.reduce((n, h) => {
            const found = nearest(h.roads, entrances)
            return n + (found && found.distance <= content.COMMUTE ? h.home.residents : 0)
          }, 0)
          if (workers < kind.workers) continue
        }
        // Services go where they are needed, wherever that is; everything else as near the middle as it can.
        const value = (kind.gathers || kind.plants ? s * 10 : 0) + dirty + amid * 2 - Math.hypot(x - middle, y - middle) / (risky !== null ? 4 : 1)
        if (!best || value > best.value) best = { cell: { x, y }, value }
      }
    }
    return best?.cell ?? null
  }

  /** Rings from a tile to the nearest home (or 99 when there are none). */
  const nearestHome = (w: World, tile: Tile) => {
    let best = 99
    for (const h of w.homes) best = Math.min(best, ringOf(tile, h.tile.x, h.tile.y))
    return best
  }
  const homesAround = (w: World, tile: Tile, r: number) => w.homes.filter((h) => ringOf(tile, h.tile.x, h.tile.y) <= r).length

  /**
   * The bot keeps a street plan: every fourth row and column (in line with the
   * ring road around the town hall) is for roads, and everything else stands
   * in the blocks between them, three cells across.
   */
  const lane = (x: number, y: number) => x % 4 === 1 || y % 4 === 1
  const offPlan = (tile: Tile) => {
    for (let dy = 0; dy < tile.size; dy++) for (let dx = 0; dx < tile.size; dx++) if (lane(tile.x + dx, tile.y + dy)) return true
    return false
  }

  /**
   * Free cells beside a road and off the lanes, nearest the middle first: a
   * zoning mayor passes over squalid ones and leans towards nicer ones (or,
   * for workers' cottages, takes those nearest the workplace); a crowding one
   * packs homes in beside the industry.
   */
  const homeSpots = (w: World, n: number, near?: Tile): Array<Point> => {
    // An established city may use short service lanes and its remaining small plots. The
    // founding plan is unchanged; no existing road, home, farm, park, rock or water is removed.
    const infill = homesCap > LEGACY_MAX_HOMES && w.homes.length >= LEGACY_MAX_HOMES
    const spots: Array<Point> = infill ? infillPlots(w) : []
    for (let y = 0; !infill && y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (useAt(w.grid, x, y) !== "empty" || lane(x, y)) continue
        if (DIRS.some((d) => isRoad(w.grid, x + d.x, y + d.y))) spots.push({ x, y })
      }
    }
    const industry = bot === "crowded" ? w.buildings.filter((b) => (kinds[b.kind].appeal?.value ?? 0) <= -2) : []
    const score = (c: Point) => {
      const distance = Math.hypot(c.x - middle, c.y - middle) + (useAt(w.grid, c.x, c.y) === "tree" ? 8 : 0)
      if (near) return ringOf(near, c.x, c.y)
      if (bot === "crowded") return industry.length > 0 ? Math.min(...industry.map((b) => ringOf(b.tile, c.x, c.y))) + distance / 20 : distance
      if (!zoned()) return distance
      const v = w.appeal[key(c.x, c.y)] ?? 0
      return distance - v / 2 + (v <= content.home.squalid ? 30 : 0)
    }
    return spots.sort((a, b) => score(a) - score(b)).slice(0, n)
  }

  /**
   * Where a new park helps most: the free square of `size` cells off the
   * lanes with the most homes within its reach that fall just short of the
   * next tier's desirability (a furnished park of `size` gives about `value`).
   */
  const parkFor = (w: World, size: number, value: number): Point | null => {
    const short = w.homes.filter((h) => {
      if (h.site || h.tier === 3) return false
      const v = w.appeal[key(h.tile.x, h.tile.y)] ?? 0
      const goal = content.home.tiers[h.tier === 1 ? 2 : 3].appeal
      return v < goal && v >= goal - value
    })
    const minimum = size === 1 ? 1 : 3
    if (short.length < minimum) return null
    const reach = content.park.reach[0] + Math.floor((size * size) / content.park.reach[1])
    let best: { cell: Point; value: number } | null = null
    for (let y = 0; y + size <= GRID; y++) {
      for (let x = 0; x + size <= GRID; x++) {
        const tile = { x, y, size }
        if (!canPlace(w.grid, tile) || offPlan(tile)) continue
        const value = short.filter((h) => ringOf(tile, h.tile.x, h.tile.y) <= Math.max(1, reach - 1)).length
        if (value >= minimum && (!best || value > best.value)) best = { cell: { x, y }, value }
      }
    }
    return best?.cell ?? null
  }

  /**
   * The next furnishing for the town's parks: on a bare cell of a park with
   * room for more, the finest the town can afford that the park lacks
   * (a statue, a fountain, a lamp).
   */
  const furnishing = (w: World): Edit | null => {
    const parks = parksOf([...w.parks.values()])
    for (const p of parks) {
      const placed = p.cells.filter((c) => c.prop !== "none")
      if (placed.length >= Math.ceil(p.cells.length / content.park.cellsPerProp)) continue
      const bare = p.cells.find((c) => c.prop === "none")
      if (!bare) continue
      const has = new Set(placed.map((c) => c.prop))
      const wanted: ReadonlyArray<PropId> = w.coins > 1500 ? ["statue", "fountain", "lamp"] : w.coins > 300 ? ["fountain", "lamp"] : ["lamp"]
      for (const id of wanted) {
        const piece = content.props[id]
        if (has.has(id) && id !== "lamp") continue
        if (residents(w) < piece.unlock.residents || w.census.citizens! < piece.unlock.citizens || !affordable(w, piece.cost)) continue
        return { type: "prop", prop: id, cell: { x: bare.x, y: bare.y } }
      }
    }
    return null
  }

  /** Homes whose sign for a risk is up, or nearly. */
  const atRisk = (w: World, r: "fire" | "health" | "order") => w.homes.filter((h) => !h.site && h.risk[r] >= content.risk.warn * 0.8).length

  /**
   * A road towards what a kind needs (or, for anything else, into open land):
   * the shortest run of free cells from the road network to a cell near the
   * source, at most `limit` long.
   */
  const roadToward = (w: World, kind: Kind | null, limit = 16): Array<Point> => {
    const free = (x: number, y: number) => inside(x, y) && (useAt(w.grid, x, y) === "empty" || useAt(w.grid, x, y) === "tree") && (lane(x, y) || !!kind?.gathers)
    const want = kind?.gathers ? sourceUse[kind.gathers.source] : null
    const goal = (x: number, y: number) =>
      want
        ? DIRS.some((d) => useAt(w.grid, x + 2 * d.x, y + 2 * d.y) === want || useAt(w.grid, x + 3 * d.x, y + 3 * d.y) === want)
        : kind === null
        ? around({ x, y, size: 1 }, 1).filter((c) => !lane(c.x, c.y) && useAt(w.grid, c.x, c.y) === "empty").length >= 3
        : fitsBeside(x, y, kind.size)
    // Room for a building `size` cells a side with a door on (x, y), keeping off the road being laid.
    const fitsBeside = (x: number, y: number, size: number) => {
      for (let ty = y - size; ty <= y + 1; ty++) {
        for (let tx = x - size; tx <= x + 1; tx++) {
          const tile = { x: tx, y: ty, size }
          if (entrances(tile).some((c) => c.x === x && c.y === y) && canPlace(w.grid, tile) && !offPlan(tile)) return true
        }
      }
      return false
    }
    const previous = new Map<number, number>()
    const queue: Array<Point> = []
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (isRoad(w.grid, x, y)) queue.push({ x, y })
    const seen = new Set(queue.map((c) => key(c.x, c.y)))
    const depth = new Map(queue.map((c) => [key(c.x, c.y), 0]))
    for (let head = 0; head < queue.length; head++) {
      const c = queue[head]!
      const d = depth.get(key(c.x, c.y))!
      if (d > 0 && goal(c.x, c.y)) {
        const path: Array<Point> = []
        for (let k: number | undefined = key(c.x, c.y); k !== undefined && !isRoad(w.grid, k % GRID, Math.floor(k / GRID)); k = previous.get(k)) path.push({ x: k % GRID, y: Math.floor(k / GRID) })
        return path.reverse()
      }
      if (d >= limit) continue
      for (const dir of DIRS) {
        const n = { x: c.x + dir.x, y: c.y + dir.y }
        const k = key(n.x, n.y)
        if (seen.has(k) || !free(n.x, n.y)) continue
        seen.add(k)
        previous.set(k, key(c.x, c.y))
        depth.set(k, d + 1)
        queue.push(n)
      }
    }
    return []
  }

  /**
   * What another cottage would bring in after what it adds to administration (the build tooltip's sum), if it
   * were fed as often as the town's homes are now (`fed`, the share of them fed).
   */
  const cottageWorth = (w: World, fed: number) => {
    const cottage = { tier: 1 as const, food: 1, bread: 0, cloth: 0, faith: 0, furniture: 0, residents: home.tiers[1].residents }
    const residents = capacity(cottage, w.mood.approval, 0, rules, w.policy.settlers)
    return fed * taxOf({ ...cottage, residents }, w.policy, rules) - moreAdmin(w.homes.reduce((n, h) => n + h.residents, 0), residents, rules)
  }

  /** What the bot wants next, in order: the first it can do, it does. */
  const plan = (w: World): ReadonlyArray<{ readonly kind: KindId; readonly when: boolean }> => {
    const homes = w.homes.length
    // Food goes by the mouth: a fish or a loaf a visit for every four residents (see `mealsOf`).
    const meals = w.homes.reduce((n, h) => n + mealsOf(h, rules), 0)
    const basics: ReadonlyArray<{ readonly kind: KindId; readonly when: boolean }> = [
      { kind: "fishery", when: count(w, "fishery") < 1 },
      // Services once their warning signs go up over a few homes; a builder once homes start to run down.
      { kind: "firewatch", when: covered() && atRisk(w, "fire") >= 3 && count(w, "firewatch") < 1 + Math.floor(homes / 30) },
      { kind: "healer", when: covered() && atRisk(w, "health") >= 3 && count(w, "healer") + count(w, "hospital") < 1 + Math.floor(homes / 40) },
      { kind: "watchhouse", when: covered() && atRisk(w, "order") >= 3 && count(w, "watchhouse") < 1 + Math.floor(homes / 40) },
      { kind: "builder", when: w.homes.filter((h) => h.condition < 650).length >= 3 && count(w, "builder") < 1 + Math.floor((homes + w.buildings.length) / 80) },
      { kind: "lumberjack", when: count(w, "lumberjack") < 1 },
      { kind: "sawmill", when: count(w, "sawmill") < 1 },
      { kind: "forester", when: count(w, "forester") < count(w, "lumberjack") },
      { kind: "market", when: count(w, "market") < 1 && homes >= 6 },
      { kind: "quarry", when: count(w, "quarry") < 1 },
      // A lumberjack that has felled everything in reach is replaced by one in a forest.
      { kind: "lumberjack", when: w.stock.planks < 20 && w.buildings.filter((b) => b.kind === "lumberjack" && b.status !== "starved").length < 1 + Math.floor(homes / 40) && count(w, "lumberjack") < 2 + Math.floor(homes / 30) },
      // Food: a fishery more while homes go hungry (fish rots, so the larder alone is no guide), and a
      // market for every eighteen meals or so, or what is caught is never handed out.
      // Each bakery feeds the mouths two fisheries would.
      { kind: "fishery", when: w.census.food! < w.homes.length * 0.75 && count(w, "fishery") < Math.max(2, 1 + Math.floor(meals / 7) - 2 * count(w, "bakery")) },
      { kind: "market", when: count(w, "market") < 1 + Math.floor(meals / 20) && w.census.food! < w.homes.length * 0.7 }
    ]
    if (bot === "idle" || bot === "sprawl") return basics
    // The citizens' chains, in proportion to the homes: a bakery bakes for about
    // 16 homes and needs a mill, and a mill most of a farm; a weaver weaves for
    // about 14 homes from one sheep farm's wool. Upstream first, so what a
    // workshop needs is coming before it stands.
    const plannedHomes = citizenHomeTarget(w)
    const citizenHomes = Math.max(plannedHomes, w.homes.filter(h => !h.site && (h.tier >= 2 || (w.appeal[key(h.tile.x, h.tile.y)] ?? 0) >= home.tiers[2].appeal)).length)
    // Citizens eat two loaves a visit, burghers three.
    const bakeries = Math.max(1, Math.ceil(citizenHomes / 4))
    const weavers = Math.max(1, Math.ceil(citizenHomes / 12))
    return [
      ...basics,
      // One of each first, saved up for (see `saving`): tools are scarce until there are citizens to run a smithy.
      { kind: "chapel", when: count(w, "chapel") < 1 },
      { kind: "farm", when: count(w, "farm") < 1 },
      { kind: "mill", when: count(w, "mill") < 1 },
      { kind: "bakery", when: count(w, "bakery") < 1 },
      { kind: "sheep", when: count(w, "sheep") < 1 },
      { kind: "weaver", when: count(w, "weaver") < 1 },
      { kind: "market", when: count(w, "market") < 1 + Math.floor(meals / 18) },
      { kind: "smithy", when: count(w, "smithy") < 1 },
      { kind: "mine", when: count(w, "mine") < 1 },
      { kind: "chapel", when: count(w, "chapel") < 1 + Math.floor(homes / 35) },
      { kind: "farm", when: count(w, "farm") < Math.ceil(bakeries * 0.8) },
      { kind: "mill", when: count(w, "mill") < Math.min(bakeries, count(w, "farm") + 1) },
      { kind: "bakery", when: count(w, "bakery") < Math.min(bakeries, count(w, "mill")) },
      { kind: "sheep", when: count(w, "sheep") < weavers },
      { kind: "weaver", when: count(w, "weaver") < Math.min(weavers, count(w, "sheep")) },
      // Townhouses want furniture: a carpenter once homes are fit to rise to them, not before.
      { kind: "carpenter", when: (readyFor(w, 3) >= 2 || w.census.burghers! > 0) && count(w, "carpenter") < 1 + Math.floor(w.census.burghers! / 120) },
      { kind: "warehouse", when: count(w, "warehouse") < Math.floor(homes / 25) },
      // Fish and bread rot: a granary keeps them, and smoked fish keeps.
      { kind: "granary", when: homes >= 40 && count(w, "granary") < 1 + Math.floor(homes / 70) },
      { kind: "smokehouse", when: homes >= 30 && count(w, "smokehouse") < Math.floor(count(w, "fishery") / 3) },
      { kind: "sawmill", when: w.stock.planks < 15 && w.stock.wood > 10 && count(w, "sawmill") < 3 },
      { kind: "quarry", when: w.stock.stone < 8 && count(w, "quarry") < 3 }
    ]
  }

  /** One decision: build what is wanted first, or homes when workers run short, or road towards what is needed. */
  const decide = (w: World): ReadonlyArray<Edit> => {
    const edits: Array<Edit> = []
    // Policy, now and then.
    if (bot === "greedy") {
      if (w.policy.settlers !== 200) edits.push({ type: "tax", tier: "settlers", rate: 200 }, { type: "tax", tier: "citizens", rate: 200 }, { type: "reserve", amount: 10 })
      for (const g of goodIds) if (!w.policy.sells.includes(g)) edits.push({ type: "trade", good: g, mode: "sell" })
    }
    const fed = w.homes.length > 0 ? w.census.food! / w.homes.length : 1
    if (bot === "sprawl") {
      const rate = w.mood.approval > 25 ? 200 : w.mood.approval > 10 ? 175 : w.mood.approval > 0 ? 150 : w.mood.approval > -20 ? 125 : 100
      if (w.policy.settlers !== rate) edits.push({ type: "tax", tier: "settlers", rate }, { type: "tax", tier: "citizens", rate })
      if (w.policy.reserve !== 30) edits.push({ type: "reserve", amount: 30 })
      // Fish bought whenever the homes go short, planks when building runs short; the crown answered when it can be.
      for (const [g, low, enough] of [["fish", fed < 0.8 ? 30 : -1, 30], ["planks", 8, 20]] as const) {
        const buying = w.policy.buys.includes(g)
        if (!buying && w.stock[g] < low && w.coins > 60) edits.push({ type: "trade", good: g, mode: "buy" })
        if (buying && (w.stock[g] >= enough || w.coins < 30)) edits.push({ type: "trade", good: g, mode: "none" })
      }
      if (w.crown.open && w.stock[w.crown.good] >= w.crown.amount) edits.push({ type: "deliver" })
    }
    if (sensible()) {
      // Taxes follow the town's mood; once every other goal is met, they come down to win it over.
      const goals = goalsOf(w.charter, {
        settlers: w.census.settlers!, citizens: w.census.citizens!, coins: w.coins, net: net(w), approval: w.mood.approval, hall: w.hall
      }, rules)
      // Closing in on a complete town: everything but approval and the larder met. Cut taxes, buy food.
      // Not by cutting into the income the goals want too: only approval short, and to three-quarters, not half.
      const closing = goals.every((g) => g.met || g.id === "approval") && !goals.find((g) => g.id === "approval")!.met && w.coins > 1000
      const rate = w.mood.approval < 0 ? 50 : closing || w.mood.approval < 15 ? 75 : w.mood.approval > 45 ? 125 : 100
      if (w.policy.settlers !== rate) edits.push({ type: "tax", tier: "settlers", rate }, { type: "tax", tier: "citizens", rate })
      // Keep enough to answer the crown, buying what is short of its request.
      const asked = w.crown.open ? w.crown.amount : 0
      const reserve = asked > 50 ? 100 : 50
      if (w.policy.reserve !== reserve) edits.push({ type: "reserve", amount: reserve })
      const cost = w.crown.amount * content.goods[w.crown.good].price * 2
      const crownBuy = w.crown.open && w.stock[w.crown.good] < w.crown.amount && w.coins > cost + 200 ? w.crown.good : null
      if (crownBuy && !w.policy.buys.includes(crownBuy)) edits.push({ type: "trade", good: crownBuy, mode: "buy" })
      // Buy what runs short, while the treasury can bear it; stop once there is enough.
      // Never at any price: buying drives it up, so stop at half again the usual.
      const civicShort = w.coins > 600 && count(w, "mill") > 0 && count(w, "weaver") > 0 && count(w, "chapel") > 0 && w.census.citizens! < Math.max(content.sizes[w.charter.size].goal.residents, residents(w)) * content.fate.citizens
      // Winter: the fields lie fallow, so flour (which keeps) is laid in for the bakeries before it, and fish bought while it lasts.
      const season = seasonAt(w.tick - w.charter.founded, w.charter, rules)
      const bracing = w.coins > 800 && count(w, "bakery") > 0 && (season.winter || (season.coming !== null && season.left < content.stepsOf(180)))
      const wintry = season.winter && w.coins > 800 && fed < 0.8 && w.stock.fish < 20
      const shortages: ReadonlyArray<readonly [GoodId, number, number]> = [["flour", bracing ? 15 : -1, 40], ["bread", civicShort ? 8 : -1, 20], ["cloth", civicShort ? 4 : -1, 12], ["planks", Math.max(6, wanted(w, "planks")), Math.max(14, wanted(w, "planks") + 8)], ["stone", Math.max(4, wanted(w, "stone")), Math.max(12, wanted(w, "stone") + 6)], ["tools", 3, 6], ["fish", (fed < 0.5 && w.stock.fish < 10) || (closing && fed < 0.7 && w.stock.fish < 20) || wintry ? 1000 : -1, 24]]
      for (const [g, low, enough] of shortages) {
        if (g === crownBuy) continue
        const buying = w.policy.buys.includes(g)
        // A rich town pays what it must for what its homes and chains wait on.
        const dear = w.prices[g] > (w.coins > 2000 ? content.market.ceiling : 150)
        if (!buying && w.stock[g] < low && w.coins > 150 && !dear) edits.push({ type: "trade", good: g, mode: "buy" })
        if (buying && (w.stock[g] >= enough || w.coins < 50 || dear)) edits.push({ type: "trade", good: g, mode: "none" })
      }
      if (w.crown.open && w.stock[w.crown.good] >= w.crown.amount) edits.push({ type: "deliver" })
      // Stop buying what was only bought for the crown.
      for (const g of w.policy.buys) if (g !== crownBuy && !shortages.some(([s]) => s === g)) edits.push({ type: "trade", good: g, mode: content.trade.sells.includes(g) ? "sell" : "none" })
      // In debt: stop what is idle anyway; back to work once there is money again. While the crown waits
      // for something the town's own workshops use up (wood, wool, ore), those workshops wait instead; the
      // bread chain is too precious to stop, so wheat and flour are bought instead.
      const hoarding = w.crown.open && w.stock[w.crown.good] < w.crown.amount && !["wheat", "flour"].includes(w.crown.good) ? w.crown.good : null
      for (const b of w.buildings) {
        if (b.site || b.kind === "townhall") continue
        const consumer = hoarding !== null && kinds[b.kind].recipe?.input === hoarding
        if (consumer && b.status !== "paused") edits.push({ type: "pause", cell: b.tile, on: true })
        else if (w.coins < 0 && net(w) < 0 && ["blocked", "starved"].includes(b.status)) edits.push({ type: "pause", cell: b.tile, on: true })
        else if (b.status === "paused" && !consumer && w.coins > 300) edits.push({ type: "pause", cell: b.tile, on: false })
      }
    }
    // Ruins are cleared.
    if (bot !== "idle") for (const r of w.ruins) edits.push({ type: "remove", cell: { x: r.tile.x, y: r.tile.y } })
    if (bot === "idle" && residents(w) > 30) return edits

    // A workshop more where what it works piles up in storage (flour with no baker to bake it), before anything else.
    // AG: not in a council session.
    if (sensible() && build) {
      const backlog = (["bakery", "weaver", "mill"] as const).find((k) => w.stock[kinds[k].recipe!.input!] > 40 && unlocked(w, kinds[k]) && affordable(w, kinds[k].cost)
        && !w.buildings.some((b) => b.kind === k && (b.site || b.status === "unstaffed"))
        // Not past what feeds it: a mill for every farm and one more, a bakery for every mill and one more, a weaver for every sheep farm and one more.
        && (k !== "mill" || count(w, "mill") <= count(w, "farm")) && (k !== "bakery" || count(w, "bakery") <= count(w, "mill"))
        && (k !== "weaver" || count(w, "weaver") <= count(w, "sheep"))
        // AG: never past the town's 编制.
        && within(w, k))
      const spot = backlog ? spotFor(w, kinds[backlog]) : null
      if (backlog && spot) return [...edits, { type: "building", kind: backlog, cell: spot, open: false }]
    }
    // Establish enough desirable homes before adding more cottages or repeating industrial chains.
    const citizenHomes = citizenHomeTarget(w)
    const eligible = w.homes.filter(h => !h.site && (w.appeal[key(h.tile.x, h.tile.y)] ?? 0) >= content.home.tiers[2].appeal).length
    if (zoned() && w.homes.length >= homesCap && residents(w) >= 30 && count(w, "chapel") > 0 && eligible < citizenHomes && spare(w) > 250) {
      const furnishingEdit = furnishing(w)
      if (furnishingEdit) return [...edits, furnishingEdit]
      const large = parkFor(w, 2, 9)
      const size = large ? 2 : 1
      const spot = large ?? parkFor(w, 1, w.census.citizens! >= 20 ? 6 : 5)
      if (spot && affordable(w, { coins: size * size * content.grounds.flowers.cost.coins, materials: {} })) {
        const cells = Array.from({ length: size * size }, (_, i) => ({ x: spot.x + i % size, y: spot.y + Math.floor(i / size) }))
        return [...edits, { type: "ground", ground: "flowers", cells }]
      }
    }
    // Workers' cottages beside a workplace no settler can walk to.
    const lonely = w.buildings.find((b) => !b.site && b.status === "unstaffed" && kinds[b.kind].workers > 0)
    // AG: within the tier's cap of homes, and not in a council session.
    if (build && lonely && w.homes.length + 3 <= homesCap && affordable(w, { coins: home.cost.coins * 3, materials: { planks: 3 } })) {
      const spots = homeSpots(w, 3, lonely.tile).filter((c) => ringOf(lonely.tile, c.x, c.y) <= 6)
      if (spots.length > 0) return [...edits, { type: "homes", cells: spots }]
    }
    if (sites(w) > 3) return edits
    // Homes when workers run short, or (they are the town's income) when food reaches most of them and
    // there are coins to spare; not far past the goal, where upgrading homes pays better than more of them.
    const goal = content.sizes[w.charter.size].goal.residents
    /** The first want of the plan the town can act on (a building, or a road toward one), or nothing. */
    const fromPlan = (): Array<Edit> | null => {
      for (const want of build ? plan(w) : []) {
        if (!want.when) continue
        const kind = kinds[want.kind]
        if (!unlocked(w, kind)) continue
        // AG: never past the town's 编制; a worked-out gatherer at its cap makes way for one on fresh land.
        if (!within(w, want.kind)) {
          const spent = workedOut(w, want.kind)
          if (spent) return [...edits, { type: "remove", cell: { x: spent.tile.x, y: spent.tile.y } }]
          continue
        }
        // The first of each of the citizens' chain is saved up for, rather than spending on what comes after it.
        if (!affordable(w, kind.cost)) {
          if (saving.includes(want.kind) && count(w, want.kind) < 1) return null
          continue
        }
        // Another of a kind will not help while one stands without workers.
        if (want.kind !== "fishery" && w.buildings.some((b) => b.kind === want.kind && !b.site && b.status === "unstaffed")) continue
        // AG: no second of a kind the town has no workers for (the homes cap keeps the workers what they
        // are; a workplace nobody can staff only stands there with a "!" over it). The first of each still goes up.
        if (kind.workers > 0 && count(w, want.kind) > 0 && w.census.jobs! + kind.workers > residents(w)) continue
        if ((resting.get(want.kind) ?? 0) > w.tick) continue
        const spot = spotFor(w, kind)
        if (spot) {
          roading.delete(want.kind)
          return [...edits, { type: "building", kind: want.kind, cell: spot, open: false }]
        }
        // Lay a road towards what it needs, a few times; if there is still no room, leave it for a few minutes.
        const road = roadToward(w, kind)
        if (road.length > 0 && w.coins > road.length * ROAD_COST + kind.cost.coins && (roading.get(want.kind) ?? 0) < 4) {
          roading.set(want.kind, (roading.get(want.kind) ?? 0) + 1)
          return [...edits, { type: "roads", cells: road }]
        }
        roading.delete(want.kind)
        resting.set(want.kind, w.tick + 5 * 3600)
      }
      return null
    }
    const sprawling = bot === "sprawl" && fed >= 0.5 && w.stock.planks >= 4
    // Not while the homes there are go hungry: a hungry home holds half its people, and more cottages only spread the food thinner.
    const short = (build && w.homes.length < homesCap) || sprawling || (w.census.jobs! + 6 > residents(w) && fed >= 0.6) || (fed >= 0.8 && w.stock.planks >= 8 && spare(w) > 300 && residents(w) < goal * 1.1 && w.homes.length < Math.ceil(goal / home.tiers[1].residents) && cottageWorth(w, fed) > 2)
    // AG: within the tier's cap of homes, and not in a council session.
    const batch = Math.min(4, Math.max(0, homesCap - w.homes.length))
    if (build && short && batch > 0 && affordable(w, { coins: home.cost.coins * batch, materials: { planks: batch } })) {
      // AG: homes take every decision while there are spots for them, and on harsh land spots keep opening where
      // homes burned or fell (a dry desert burns, everything wears), so a town whose workplaces burned, fell or
      // closed never put them back. While it has fewer than one building (standing or going up) for every ten
      // homes, the plan goes first; an ordinary town, three or four homes to a building, is untouched.
      if (w.homes.length >= 12 && w.buildings.filter((b) => b.kind !== "townhall").length * 10 < w.homes.length) {
        const first = fromPlan()
        if (first) return first
      }
      const spots = homeSpots(w, batch)
      if (spots.length > 0) return [...edits, { type: "homes", cells: spots }]
      const road = homesCap > LEGACY_MAX_HOMES && w.homes.length >= LEGACY_MAX_HOMES ? infillRoad(w) : roadToward(w, null)
      if (road.length > 0 && w.coins > road.length * ROAD_COST + 60) return [...edits, { type: "roads", cells: road }]
    }
    // An upgrade where it pays, once the coins and the store can bear it (the store is stocked for it meanwhile, see `wanted`).
    const wish = upgradeWish(w)
    if (wish && spare(w) >= wish.up.cost.coins + 300 && (Object.entries(wish.up.cost.materials) as Array<[GoodId, number]>).every(([g, n]) => w.stock[g] >= n))
      return [...edits, { type: "upgrade", cell: { x: wish.tile.x, y: wish.tile.y } }]
    // AG: nothing new in a council session.
    const planned = fromPlan()
    if (planned) return planned
    // Parks, then (with stone to spare) paving, where homes fall a little short of the next tier: furnish
    // the parks there are first, then lay a small lawn (a bigger one once the treasury is comfortable).
    if (zoned() && spare(w) > 150) {
      const furnish = furnishing(w)
      if (furnish) return [...edits, furnish]
      const size = w.coins > 1500 ? 3 : 2
      const spot = parkFor(w, size, size === 3 ? 12 : 6)
      if (spot && affordable(w, { coins: size * size * content.grounds.lawn.cost.coins, materials: {} })) {
        const cells: Array<Point> = []
        for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) cells.push({ x: spot.x + dx, y: spot.y + dy })
        return [...edits, { type: "ground", ground: "lawn", cells }]
      }
      if (w.stock.stone >= 15 && spare(w) > 400) {
        const cells: Array<Point> = []
        for (const h of w.homes) {
          if (h.tier === 3 || h.site) continue
          const v = w.appeal[key(h.tile.x, h.tile.y)] ?? 0
          if (v !== content.home.tiers[h.tier === 1 ? 2 : 3].appeal - 1) continue
          for (const d of DIRS) {
            const c = { x: h.tile.x + d.x, y: h.tile.y + d.y }
            if (isRoad(w.grid, c.x, c.y) && !w.paved.has(key(c.x, c.y)) && !cells.some((p) => p.x === c.x && p.y === c.y)) cells.push(c)
          }
        }
        if (cells.length > 0) return [...edits, { type: "pave", cells: cells.slice(0, 4) }]
      }
    }
    return edits
  }
  /** What a mayor saves up for (the first of each), rather than spend on anything later in the plan. */
  const saving: ReadonlyArray<KindId> = ["chapel", "farm", "mill", "bakery", "sheep", "weaver"]
  /** The first of the citizens' chain the town has opened but not built: what the coins are set aside for. */
  const savingFor = (w: World): Kind | null => {
    if (bot === "idle" || bot === "sprawl") return null
    const id = saving.find((k) => unlocked(w, kinds[k]) && count(w, k) < 1)
    return id ? kinds[id] : null
  }
  /** Coins not set aside for it: what more homes, parks, and paving may be paid from. */
  const spare = (w: World) => w.coins - (savingFor(w)?.cost.coins ?? 0)
  /** Homes ready to rise a tier but for its rebuilding (their needs met, their street fine enough). */
  const readyToRise = (w: World) => w.homes.filter((h) => !h.site && h.provided && h.tier < 3 && (w.appeal[key(h.tile.x, h.tile.y)] ?? 0) >= home.tiers[(h.tier + 1) as 2 | 3].appeal).length
  /** AG: standing homes still short of bread, cloth or culture. */
  const unprovided = (w: World) => w.homes.filter((h) => !h.site && h.residents > 0 && !h.provided).length
  /** Homes ready to rise to a tier. */
  const readyFor = (w: World, tier: 2 | 3) => w.homes.filter((h) => !h.site && h.provided && h.tier === tier - 1 && (w.appeal[key(h.tile.x, h.tile.y)] ?? 0) >= home.tiers[tier].appeal).length
  /** Of a good, what the building saved for, the upgrade wished for, and a few homes' rebuilding need from the store. */
  const wanted = (w: World, g: GoodId) => {
    const wish = upgradeWish(w)
    return (savingFor(w)?.cost.materials[g] ?? 0)
      + (wish && w.coins >= wish.up.cost.coins + 300 ? wish.up.cost.materials[g] ?? 0 : 0)
      + Math.min(3, readyFor(w, 2)) * (home.tiers[2].rise.materials[g] ?? 0)
      + Math.min(3, readyFor(w, 3)) * (home.tiers[3].rise.materials[g] ?? 0)
  }
  /**
   * The upgrade the mayor means to make next: a guildhall once a village
   * (administration a tenth cheaper, more shelves and carriers); then, once a
   * town, an ovenworks where bread runs short, an estate where the bakeries
   * wait on wheat, and a masonry where the quarry has worked its rocks down.
   * One at a time.
   */
  const upgradeWish = (w: World): { readonly tile: Tile; readonly up: content.Upgrade } | null => {
    if (!sensible() || w.buildings.some((b) => b.works)) return null
    const finer = w.homes.filter((h) => h.tier >= 2).length
    const wishes: ReadonlyArray<readonly [KindId, (b: World["buildings"][number]) => boolean]> = [
      ["townhall", () => residents(w) >= 120],
      ["bakery", (b) => b.status === "working" && w.census.bread! < finer * 0.9],
      ["farm", (b) => b.status === "working" && w.stock.wheat + w.stock.flour < 10 && w.census.bread! < finer * 0.9],
      ["quarry", (b) => b.status !== "working" && w.stock.stone < 20],
      // AG: at its 编制 cap, a market or a hall of culture serves faster and farther instead of one more
      // going up, while homes still go without their bread, cloth or culture.
      ["market", (b) => b.status === "working" && !within(w, "market") && unprovided(w) >= 3],
      ["chapel", (b) => b.status === "working" && !within(w, "chapel") && unprovided(w) >= 3]
    ]
    for (const [kind, ok] of wishes)
      for (const b of w.buildings) {
        if (b.kind !== kind || b.site || b.works) continue
        const up = content.nextUpgrade(kinds[kind], b.level)
        if (up && up.rank <= w.fate.rank && ok(b)) return { tile: b.tile, up }
      }
    return null
  }
  /** Roads laid towards each kind since one was last built, and until when a kind with no room is left alone. */
  const roading = new Map<KindId, number>()
  const resting = new Map<KindId, number>()
  // AG: the upgrade wish too, for the council's report of what the town still wants.
  return { decide, upgradeWish }
}
