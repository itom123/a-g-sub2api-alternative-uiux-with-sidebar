/**
 * The player's hand on the town (owner, 8 December 2026: "users should be allowed to change everything ...
 * surely we should allow autopiloting as the default, but users should be able to get involved much as
 * possible"). The official runs everything by default (自动); a player may take any domain into their own hands
 * (亲自): building (建设), production (生产: pauses and closures), trade (贸易: buying, selling, the reserve and
 * taxes), repairs (维修), the policy line (方针) and, with stage 5, events (事件). Whatever the switches, a player
 * may give the town an order, the same as the page's own map gestures make: build a kind on a cell, lay homes,
 * roads, paving or park, pull down, upgrade, pause or reopen, mend, trade, set the reserve or a tax.
 *
 * An order costs what the official's would (the town's coins and goods), keeps the town's 编制 and never goes
 * past the homes upkeep keeps: 工分 and money never buy growth. Each comes back applied, or refused with the
 * town's own reason (short of coins or a good, no room, locked, over its 编制, homes not earned). The official
 * never acts in a domain the player holds, never pulls down or reopens what the player built or paused, and
 * gets back the building and repair time it did not use while the player held those domains.
 */
import type { Edit } from "../inkline/src/game/edits.ts"
import type { Headless, Snapshot } from "../inkline/src/game/headless.ts"
import type { Notice } from "../inkline/src/game/said.ts"
import { CONDITION_MAX, goodIds, groundIds, kinds, propIds, type GoodId, type KindId } from "../inkline/src/game/content/index.ts"
import { GRID } from "../inkline/src/game/world/iso.ts"
import { policies, type PolicyId } from "./policy.ts"
import type { EventOrder, Response, Stance } from "./events.ts"

export const DOMAINS = ["build", "production", "trade", "repair", "policy", "events"] as const
export type Domain = (typeof DOMAINS)[number]
export type Mode = "auto" | "manual"

/** Planks a repair takes from the stores (the council's own measure). */
export const REPAIR_PLANKS = 2
/** Orders one engine call takes; the rest wait for the next. */
export const ORDERS_PER_CALL = 24
/** Cells one order may cover (a stroke of homes, roads, paving or park). */
const CELLS_PER_ORDER = 64
const MARKS_KEPT = 4096

export interface Mark { readonly x: number; readonly y: number; readonly what: "built" | "paused" }
export interface Control {
  readonly version: 1
  readonly switches: Readonly<Record<Domain, Mode>>
  /** What the player built or paused, which the official leaves standing as it is. */
  readonly marks: ReadonlyArray<Mark>
  /** The policy line the player chose (方针), in place of the founding official's. */
  readonly policy?: PolicyId
  /** The tier and term it was chosen in: a line is chosen once in each. */
  readonly policyAt?: { readonly tier: number; readonly term: number }
  /** Game minutes of the official's building and repairs held while the player keeps those domains. */
  readonly held: { readonly build: number; readonly repair: number }
}

export const AUTOPILOT: Control = {
  version: 1,
  switches: { build: "auto", production: "auto", trade: "auto", repair: "auto", policy: "auto", events: "auto" },
  marks: [],
  held: { build: 0, repair: 0 }
}

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v)
const minutes = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0)
const isPoint = (p: unknown): p is { x: number; y: number } => {
  const q = p as { x?: unknown; y?: unknown } | null
  return !!q && typeof q === "object" && whole(q.x) && whole(q.y) && q.x >= 0 && q.y >= 0 && q.x < GRID && q.y < GRID
}

/** A saved control, checked: anything malformed falls back to the official running the domain. */
export const controlOf = (raw: unknown): Control => {
  const r = (raw ?? {}) as Partial<Control>
  const switches = { ...AUTOPILOT.switches }
  for (const d of DOMAINS) if (r.switches?.[d] === "manual") switches[d] = "manual"
  const marks: Array<Mark> = []
  if (Array.isArray(r.marks)) for (const m of r.marks as ReadonlyArray<unknown>) {
    const what = (m as { what?: unknown } | null)?.what
    if (isPoint(m) && (what === "built" || what === "paused")) marks.push({ x: m.x, y: m.y, what })
  }
  const policy = typeof r.policy === "string" && Object.hasOwn(policies, r.policy) ? (r.policy as PolicyId) : undefined
  const policyAt = r.policyAt && whole(r.policyAt.tier) && whole(r.policyAt.term) ? { tier: r.policyAt.tier, term: r.policyAt.term } : undefined
  return { version: 1, switches, marks: marks.slice(-MARKS_KEPT), ...(policy ? { policy } : {}), ...(policyAt ? { policyAt } : {}), held: { build: minutes(r.held?.build), repair: minutes(r.held?.repair) } }
}

/** An order from the player: an edit as the page makes it, a switch, a policy line, a mend, or a building handed back. */
export interface Command {
  readonly id: string
  readonly edit?: Edit
  readonly switch?: { readonly domain: Domain; readonly mode: Mode }
  /** A policy line, or null to give the choice back to the official. */
  readonly policy?: PolicyId | null
  /** Give the official back what the player built or paused on this cell. */
  readonly handback?: { readonly x: number; readonly y: number }
  /** Mend the home or building on this cell with planks from the stores. */
  readonly repair?: { readonly x: number; readonly y: number }
  /** 事件 (`events.ts`): an answer to an event that waits, 平反 for the 牛棚, the player's stance (null: the official's). */
  readonly respond?: { readonly event: string; readonly choice: Response }
  readonly rehabilitate?: true
  readonly stance?: Stance | null
}

export type Reason =
  | "invalid" | "hungry" | "overQuota" | "notEarned" | "noRoom" | "locked" | "rankTooLow" | "hallStays" | "parkFirst"
  | "rockUnworked" | "notHeld" | "notDamaged" | "policyLocked" | "nothingThere" | "campaign" | "answered" | `short:${GoodId | "coins" | "fund"}`

export interface Receipt {
  readonly id: string
  readonly applied: boolean
  readonly reason?: Reason
  /** Applied in part: the homes the town could still keep, of a longer stroke. */
  readonly partial?: boolean
}

/** The domain each edit belongs to. */
const EDIT_DOMAIN: Readonly<Partial<Record<Edit["type"], Domain>>> = {
  building: "build", homes: "build", roads: "build", pave: "build", ground: "build", prop: "build", remove: "build", upgrade: "build",
  pause: "production", trade: "trade", reserve: "trade", tax: "trade"
}
export const domainOf = (e: Edit): Domain | null => EDIT_DOMAIN[e.type] ?? null

/**
 * Whether the official may push an edit: never in a domain the player holds, and never pulling down or
 * pausing (or reopening) what the player built or paused. It may still upgrade a building the player put up.
 */
export const officialMay = (control: Control, stopped: (x: number, y: number) => boolean = () => false) => {
  const marked = new Set(control.marks.map((m) => `${m.x},${m.y}`))
  return (e: Edit): boolean => {
    const d = domainOf(e)
    if (d && control.switches[d] === "manual") return false
    if ((e.type === "remove" || e.type === "pause") && marked.has(`${e.cell.x},${e.cell.y}`)) return false
    // Nor does it reopen (or pull down) what a campaign stopped (`events.ts`).
    if ((e.type === "remove" || e.type === "pause") && stopped(e.cell.x, e.cell.y)) return false
    return true
  }
}

/** A player's edit, checked field by field (a malformed one must never reach the simulation). */
export const editOf = (raw: unknown): Edit | null => {
  const e = raw as Record<string, unknown> | null
  if (!e || typeof e !== "object") return null
  const cells = (v: unknown) => (Array.isArray(v) && v.length > 0 && v.length <= CELLS_PER_ORDER && v.every(isPoint) ? v.map((p) => ({ x: p.x, y: p.y })) : null)
  switch (e.type) {
    case "building": {
      const kind = e.kind as KindId
      if (typeof kind !== "string" || !Object.hasOwn(kinds, kind) || kind === "townhall" || !kinds[kind].buildable || !isPoint(e.cell)) return null
      return { type: "building", kind, cell: { x: e.cell.x, y: e.cell.y }, open: false }
    }
    case "homes": case "roads": case "pave": {
      const c = cells(e.cells)
      return c ? { type: e.type, cells: c } : null
    }
    case "ground": {
      const c = cells(e.cells)
      return c && (groundIds as ReadonlyArray<unknown>).includes(e.ground) ? { type: "ground", ground: e.ground as (typeof groundIds)[number], cells: c } : null
    }
    case "prop":
      return isPoint(e.cell) && (propIds as ReadonlyArray<unknown>).includes(e.prop) ? { type: "prop", prop: e.prop as (typeof propIds)[number], cell: { x: e.cell.x, y: e.cell.y } } : null
    case "remove": case "upgrade":
      return isPoint(e.cell) ? { type: e.type, cell: { x: e.cell.x, y: e.cell.y } } : null
    case "pause":
      return isPoint(e.cell) && typeof e.on === "boolean" ? { type: "pause", cell: { x: e.cell.x, y: e.cell.y }, on: e.on } : null
    case "trade": {
      if (!(goodIds as ReadonlyArray<unknown>).includes(e.good) || (e.mode !== "sell" && e.mode !== "buy" && e.mode !== "none")) return null
      if (e.amount !== undefined && !(typeof e.amount === "number" && Number.isFinite(e.amount) && e.amount >= 0)) return null
      return { type: "trade", good: e.good as GoodId, mode: e.mode, ...(e.amount !== undefined ? { amount: e.amount as number } : {}) }
    }
    case "reserve":
      return typeof e.amount === "number" && Number.isFinite(e.amount) && e.amount >= 0 ? { type: "reserve", amount: e.amount } : null
    case "tax":
      return (e.tier === "settlers" || e.tier === "citizens") && typeof e.rate === "number" && Number.isFinite(e.rate) ? { type: "tax", tier: e.tier, rate: e.rate } : null
    default:
      return null
  }
}

/** Orders an empty granary refuses: the works stand still, so nothing is built, reopened or bought. */
const idleRefuses = (e: Edit) =>
  e.type === "building" || e.type === "homes" || e.type === "roads" || e.type === "pave" || e.type === "ground" || e.type === "prop" ||
  e.type === "upgrade" || (e.type === "pause" && !e.on) || (e.type === "trade" && e.mode === "buy")

interface Spot {
  readonly what: string
  readonly paused: boolean
  readonly works: boolean
  readonly level: number
  readonly paved: boolean
  readonly ground?: string
  readonly prop?: string
}
/** What stands on each cell, read from a snapshot. */
const spotsOf = (s: Snapshot) => {
  const cells = new Map<string, Spot>()
  for (const e of s.entities) {
    const c = e.components, t = c["Town/Tile"] as { x: number; y: number; size: number } | undefined
    if (!t) continue
    const what = c["Town/Building"] ? (c["Town/Building"] as { kind: string }).kind : c["Town/House"] ? "house" : c["Town/Road"] ? "road" : c["Town/Park"] ? "park" : c["Town/Ruin"] ? "ruin" : ""
    if (!what) continue
    const park = c["Town/Park"] as { ground: string; prop: string } | undefined
    const v: Spot = {
      what,
      paused: c["Town/Paused"] !== undefined,
      works: c["Town/Works"] !== undefined,
      level: (c["Town/Upgraded"] as { level: number } | undefined)?.level ?? 0,
      paved: c["Town/Paved"] !== undefined,
      ...(park ? { ground: park.ground, prop: park.prop } : {})
    }
    for (let dy = 0; dy < t.size; dy++) for (let dx = 0; dx < t.size; dx++) cells.set(`${t.x + dx},${t.y + dy}`, v)
  }
  return (x: number, y: number) => cells.get(`${x},${y}`) ?? null
}
type Spots = ReturnType<typeof spotsOf>

/** Whether an edit took: the world after it shows what it asked for. */
const took = (e: Edit, before: Spots, after: Spots): boolean => {
  switch (e.type) {
    case "building": return after(e.cell.x, e.cell.y)?.what === e.kind && before(e.cell.x, e.cell.y)?.what !== e.kind
    case "homes": return e.cells.some((c) => after(c.x, c.y)?.what === "house" && before(c.x, c.y)?.what !== "house")
    case "roads": return e.cells.some((c) => after(c.x, c.y)?.what === "road" && before(c.x, c.y)?.what !== "road")
    case "pave": return e.cells.some((c) => after(c.x, c.y)?.paved === true && before(c.x, c.y)?.paved !== true)
    case "ground": return e.cells.some((c) => after(c.x, c.y)?.ground === e.ground && before(c.x, c.y)?.ground !== e.ground)
    case "prop": return after(e.cell.x, e.cell.y)?.prop === e.prop && before(e.cell.x, e.cell.y)?.prop !== e.prop
    case "remove": {
      const b = before(e.cell.x, e.cell.y), a = after(e.cell.x, e.cell.y)
      return !!b && (!a || a.what !== b.what || a.prop !== b.prop)
    }
    case "upgrade": {
      const b = before(e.cell.x, e.cell.y), a = after(e.cell.x, e.cell.y)
      return !!a && !!b && (a.level > b.level || (a.works && !b.works))
    }
    case "pause": {
      const a = after(e.cell.x, e.cell.y)
      return !!a && a.what !== "road" && a.what !== "park" && a.what !== "ruin" && a.paused === e.on
    }
    // Policy edits always take (the simulation clamps them to its own steps).
    case "trade": case "reserve": case "tax": return true
    default: return false
  }
}

/** The town's own reason for an edit it did not take. */
const reasonOf = (e: Edit, notices: ReadonlyArray<Notice>, before: Spots): Reason => {
  for (const n of notices) {
    switch (n._tag) {
      case "short": return `short:${n.of}`
      case "salvageFee": return "short:coins"
      case "noRoom": return "noRoom"
      case "locked": case "pieceLocked": return "locked"
      case "upgradeBlocked": return "rankTooLow"
      case "hallStays": return "hallStays"
      case "parkFirst": return "parkFirst"
      case "rockUnworked": return "rockUnworked"
    }
  }
  if (e.type === "remove" || e.type === "upgrade" || e.type === "pause") return before(e.cell.x, e.cell.y) ? "invalid" : "nothingThere"
  return "noRoom"
}

export interface Limits {
  /** One more of a kind keeps the town within its 编制. */
  readonly allows: (kind: KindId) => boolean
  /** Homes the town may still add: upkeep keeps no more. */
  readonly homesRoom: () => number
  /** The granary is empty: the works stand still. */
  readonly hungry: boolean
  /** The tier and the official's term now (a policy line is chosen once in each). */
  readonly tier: number
  readonly term: number
  /** Works a campaign stopped (`events.ts`): they reopen with the campaign, a 工宣队 or 平反, not by an order. */
  readonly stopped?: (x: number, y: number) => boolean
}

/** Mends the home or building on a cell with planks from the stores, fullest store first. */
const mend = (town: Headless, at: { x: number; y: number }): Reason | null => {
  const s = town.snapshot()
  const e = s.entities.find((x) => {
    const t = x.components["Town/Tile"] as { x: number; y: number; size: number } | undefined
    return t && at.x >= t.x && at.x < t.x + t.size && at.y >= t.y && at.y < t.y + t.size && (x.components["Town/House"] !== undefined || x.components["Town/Building"] !== undefined)
  })
  if (!e) return "nothingThere"
  const c = e.components
  const standing = c["Town/Condition"] !== undefined && c["Town/Site"] === undefined && c["Town/Rising"] === undefined && c["Town/Burning"] === undefined
  if (!standing || (c["Town/Condition"] as { value: number }).value >= CONDITION_MAX) return "notDamaged"
  const stores = s.entities.filter((x) => x.components["Town/Storage"] !== undefined && x.components["Town/Inventory"] !== undefined)
  const planks = stores.reduce((n, x) => n + ((x.components["Town/Inventory"] as { stock: Record<string, number> }).stock.planks ?? 0), 0)
  if (planks < REPAIR_PLANKS) return "short:planks"
  town.change((sn) => {
    let owed = REPAIR_PLANKS
    const ids = new Set(stores.map((x) => x.id))
    const held = sn.entities.filter((x) => ids.has(x.id))
      .sort((a, b) => ((b.components["Town/Inventory"].stock.planks ?? 0) - (a.components["Town/Inventory"].stock.planks ?? 0)) || a.id - b.id)
    for (const x of held) {
      const inv = x.components["Town/Inventory"] as { stock: Record<string, number> }
      const n = Math.min(owed, inv.stock.planks ?? 0)
      inv.stock.planks = (inv.stock.planks ?? 0) - n
      owed -= n
      if (owed <= 0) break
    }
    const mine = sn.entities.find((x) => x.id === e.id)
    if (mine) mine.components["Town/Condition"] = { value: CONDITION_MAX }
  })
  return null
}

/**
 * Applies the player's orders to a town, in order, each in its own short step: returns a receipt for each
 * order it took up (at most `ORDERS_PER_CALL`; the rest wait) and the town's control after them.
 */
export const applyCommands = (town: Headless, commands: ReadonlyArray<Command>, control: Control, limits: Limits) => {
  const receipts: Array<Receipt> = []
  /** Orders for 事件, settled with the day's events (`events.ts`), which answer them. */
  const events: Array<EventOrder> = []
  let marks = [...control.marks]
  let switches = { ...control.switches }
  let policy: PolicyId | undefined = control.policy
  let policyAt = control.policyAt
  const seen = new Set<string>()
  const refuse = (id: string, reason: Reason) => receipts.push({ id, applied: false, reason })
  for (const c of commands) {
    if (receipts.length + events.length >= ORDERS_PER_CALL) break
    if (!c || typeof c.id !== "string" || !c.id || c.id.length > 80 || seen.has(c.id)) continue
    seen.add(c.id)
    if (c.respond !== undefined || c.rehabilitate !== undefined || c.stance !== undefined) {
      const respond = c.respond as { event?: unknown; choice?: unknown } | undefined
      if (c.respond !== undefined && !(respond && typeof respond.event === "string" && respond.event.length <= 80 && typeof respond.choice === "string")) { refuse(c.id, "invalid"); continue }
      if (c.rehabilitate !== undefined && c.rehabilitate !== true) { refuse(c.id, "invalid"); continue }
      if (c.stance !== undefined && c.stance !== null && typeof c.stance !== "string") { refuse(c.id, "invalid"); continue }
      events.push({ id: c.id, ...(c.respond !== undefined ? { respond: c.respond } : c.rehabilitate !== undefined ? { rehabilitate: true as const } : { stance: c.stance! }) })
      continue
    }
    if (c.switch !== undefined) {
      if (!c.switch || !DOMAINS.includes(c.switch.domain) || (c.switch.mode !== "auto" && c.switch.mode !== "manual")) { refuse(c.id, "invalid"); continue }
      const d = c.switch.domain
      switches = { ...switches, [d]: c.switch.mode }
      // Handing a domain back hands back what the player held in it.
      if (c.switch.mode === "auto" && d === "build") marks = marks.filter((m) => m.what !== "built")
      if (c.switch.mode === "auto" && d === "production") marks = marks.filter((m) => m.what !== "paused")
      if (c.switch.mode === "auto" && d === "policy") policy = undefined
      receipts.push({ id: c.id, applied: true })
      continue
    }
    if (c.policy !== undefined) {
      if (c.policy !== null && !(typeof c.policy === "string" && Object.hasOwn(policies, c.policy))) { refuse(c.id, "invalid"); continue }
      if (c.policy === null) {
        policy = undefined
        switches = { ...switches, policy: "auto" }
        receipts.push({ id: c.id, applied: true })
        continue
      }
      // A line is chosen once in each tier and term: a new official or a new level opens the choice again.
      if (policyAt && policyAt.tier === limits.tier && policyAt.term === limits.term && policy !== undefined && policy !== c.policy) { refuse(c.id, "policyLocked"); continue }
      policy = c.policy
      policyAt = { tier: limits.tier, term: limits.term }
      switches = { ...switches, policy: "manual" }
      receipts.push({ id: c.id, applied: true })
      continue
    }
    if (c.handback !== undefined) {
      if (!isPoint(c.handback)) { refuse(c.id, "invalid"); continue }
      const { x, y } = c.handback
      const before = marks.length
      marks = marks.filter((m) => !(m.x === x && m.y === y))
      if (marks.length < before) receipts.push({ id: c.id, applied: true })
      else refuse(c.id, "notHeld")
      continue
    }
    if (c.repair !== undefined) {
      if (!isPoint(c.repair)) { refuse(c.id, "invalid"); continue }
      const why = mend(town, c.repair)
      if (why) refuse(c.id, why)
      else receipts.push({ id: c.id, applied: true })
      continue
    }
    let e = editOf(c.edit)
    if (!e) { refuse(c.id, "invalid"); continue }
    if (limits.hungry && idleRefuses(e)) { refuse(c.id, "hungry"); continue }
    // A site a campaign stopped (its master held, its crew at a rally) reopens with the campaign, not by an order.
    if (e.type === "pause" && !e.on && limits.stopped?.(e.cell.x, e.cell.y)) { refuse(c.id, "campaign"); continue }
    // The town's 编制 and the homes upkeep keeps bind a player as they bind the official.
    if (e.type === "building" && !limits.allows(e.kind)) { refuse(c.id, "overQuota"); continue }
    let partial = false
    if (e.type === "homes") {
      const room = Math.max(0, Math.floor(limits.homesRoom()))
      if (room <= 0) { refuse(c.id, "notEarned"); continue }
      if (e.cells.length > room) { e = { type: "homes", cells: e.cells.slice(0, room) }; partial = true }
    }
    const before = spotsOf(town.snapshot())
    const notices: Array<Notice> = []
    const toast = town.toast
    town.toast = (n: Notice) => { notices.push(n) }
    try {
      town.edit(e)
      town.run(1)
    } finally {
      town.toast = toast
    }
    const after = spotsOf(town.snapshot())
    if (!took(e, before, after)) { refuse(c.id, reasonOf(e, notices, before)); continue }
    receipts.push({ id: c.id, applied: true, ...(partial ? { partial: true } : {}) })
    // What the player built or paused, the official leaves alone; what they pulled down or reopened is no longer held.
    if (e.type === "building") marks.push({ x: e.cell.x, y: e.cell.y, what: "built" })
    if (e.type === "pause") {
      const { x, y } = e.cell
      marks = marks.filter((m) => !(m.x === x && m.y === y && m.what === "paused"))
      if (e.on) marks.push({ x, y, what: "paused" })
    }
    if (e.type === "remove") {
      const { x, y } = e.cell
      marks = marks.filter((m) => !(m.x === x && m.y === y))
    }
  }
  const next: Control = { version: 1, switches, marks: marks.slice(-MARKS_KEPT), ...(policy ? { policy } : {}), ...(policyAt ? { policyAt } : {}), held: { ...control.held } }
  return { receipts, control: next, events }
}

/** Marks for what still stands as the player left it: a building at its cell, a pause still on. */
export const pruneMarks = (control: Control, s: Snapshot): Control => {
  const built = new Set<string>(), paused = new Set<string>()
  for (const e of s.entities) {
    const c = e.components, t = c["Town/Tile"] as { x: number; y: number } | undefined
    if (!t) continue
    if (c["Town/Building"] !== undefined) built.add(`${t.x},${t.y}`)
    if (c["Town/Paused"] !== undefined) paused.add(`${t.x},${t.y}`)
  }
  const marks = control.marks.filter((m) => (m.what === "built" ? built : paused).has(`${m.x},${m.y}`))
  return marks.length === control.marks.length ? control : { ...control, marks }
}

/** The control in brief, for the page: the switches, the line, what the player holds and the time the official is owed. */
export const controlSummary = (c: Control) => ({
  switches: c.switches,
  ...(c.policy ? { policy: c.policy } : {}),
  ...(c.policyAt ? { policyAt: c.policyAt } : {}),
  marks: c.marks,
  held: c.held
})
export type ControlSummary = ReturnType<typeof controlSummary>
