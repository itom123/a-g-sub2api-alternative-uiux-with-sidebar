/**
 * 运动与事件 (stage 5; owner, 8–9 December 2026): "事件 should now be included, it should directly reference from what
 * happened in the Cultural Revolution such as 游行 大批斗 集会 etc. so that events are depicted in the cities and it should
 * now have ideology influence, it should also have conflicts with other towns too ... 事件 will have real influence on
 * cities and users"; and on 批斗会: "it is supposed to be and should introduce casualty, loss of population and jail
 * system".
 *
 * The county lives through campaigns (运动) together: waves of a few weeks, seeded by the region so neighbouring towns
 * share them. Each town has its 热度 (fervour, 0–100) and 派性 (alignment, −100 保守 … +100 造反), moved by the wave, by
 * whoever answers for the town (its official's temperament, or the player's stance) and by the towns it is linked with.
 * Each day may bring events: 游行 parades, 集会 rallies, 批斗会 struggle sessions, 大字报 posters, 破四旧, 串联 visitors,
 * 夺权 a seizure of the hall, 武斗 fighting (also raids from a hostile town), 上山下乡, 工宣队 teams and 农业学大寨 land
 * work. They act on the world: works stop, approval falls, buildings are damaged, people are injured, detained in the
 * 牛棚 (they do not work and they eat the town's food) or killed. Harm is never a benefit: no event raises production;
 * 热度 is its only "gain", and it costs order, approval and labour. Nothing here touches 工分, the balance or the ledger.
 *
 * The heavy events (批斗会, 武斗, 夺权) ask for an answer: 积极参加, 抓革命促生产, 保护技术骨干, 调停 or 请求工宣队, each with
 * its stated cost. While the official runs events (自动) it answers by its temperament at once; while the player holds
 * them (亲自) the event waits for the player's answer until the end of the next day, then the official answers.
 * Detainees come out when their term is served, as a wave ebbs, or by 平反, which the player pays for from the public
 * fund (公积金).
 *
 * Everything is drawn from the seed, the region and the day, like the weather: the same town on the same day has the
 * same events. Words are neutral; the town shows crowds, banners and placards as shapes, never readable text.
 */
import type { Edit } from "../inkline/src/game/edits.ts"
import type { Headless, Snapshot } from "../inkline/src/game/headless.ts"
import { CONDITION_MAX, home, type GoodId, type KindId } from "../inkline/src/game/content/index.ts"
import { shippedRules, type RulePatch, type Rules } from "../inkline/src/game/rules/config.ts"
import { chance, PURPOSE } from "./chance.ts"
import { temperaments, type Temperament, type TemperamentId } from "./temperament.ts"

// ── The county's campaigns ─────────────────────────────────────────────────

export const THEMES = ["fourOlds", "ranks", "struggle", "sentDown", "dazhai", "production"] as const
/** A wave's theme: 破四旧, 清理阶级队伍, 斗批改, 上山下乡, 农业学大寨, 抓革命促生产 (a wave that calms things). */
export type Theme = (typeof THEMES)[number]
export interface Campaign {
  readonly theme: Theme | null
  /** How hard the wave runs today, 0 → 1 (a quiet spell is 0.05). */
  readonly intensity: number
  /** Which wave (its block), or −1 between waves. */
  readonly wave: number
}
/** Days in a block: each holds one wave, starting in its first 20 days and running 14–41 days. */
const BLOCK = 56
export const QUIET = 0.05

/**
 * The campaign over a region on a day. A 2 × 2 block of weather areas shares its waves, and each area meets them up to
 * four days apart, so a campaign sweeps across the county.
 */
export const campaignOn = (day: number, area: readonly [number, number]): Campaign => {
  const ax = Math.floor(area[0] / 2), ay = Math.floor(area[1] / 2)
  const d = Math.trunc(day) - Math.floor(chance(PURPOSE.wave, area[0], area[1], 1) * 5)
  const block = Math.floor(d / BLOCK)
  for (const b of [block, block - 1]) {
    const start = b * BLOCK + Math.floor(chance(PURPOSE.wave, ax, ay, b, 2) * 20)
    const length = 14 + Math.floor(chance(PURPOSE.wave, ax, ay, b, 3) * 28)
    if (d < start || d >= start + length) continue
    const peak = 0.35 + 0.65 * chance(PURPOSE.wave, ax, ay, b, 4)
    const x = (d - start + 0.5) / length
    return { theme: THEMES[Math.floor(chance(PURPOSE.wave, ax, ay, b, 5) * THEMES.length)]!, intensity: round(Math.max(QUIET, peak * Math.pow(Math.sin(Math.PI * x), 0.8))), wave: b }
  }
  return { theme: null, intensity: QUIET, wave: -1 }
}

// ── Who answers for the town ───────────────────────────────────────────────

export interface Leaning { readonly zeal: number; readonly protect: number }
/** An official's stance by temperament: how far it pushes a campaign (zeal) and how far it shields people (protect). */
const STANCE: Readonly<Record<TemperamentId, Leaning>> = {
  handsOn: { zeal: 0.3, protect: 0.5 }, steady: { zeal: 0.2, protect: 0.6 }, shrewd: { zeal: 0.5, protect: 0.3 },
  softHearted: { zeal: 0.15, protect: 0.9 }, hasty: { zeal: 0.85, protect: 0.15 }, showy: { zeal: 0.7, protect: 0.25 },
  careless: { zeal: 0.4, protect: 0.2 }, tightFisted: { zeal: 0.25, protect: 0.4 }
}
export const stanceOf = (t: Temperament): Leaning => STANCE[t.id] ?? { zeal: 0.3, protect: 0.5 }
/** The player's own stance while they hold 事件: 积极 (zealous), 稳妥 (moderate), 保护 (protective). */
export const STANCES = ["zealous", "moderate", "protective"] as const
export type Stance = (typeof STANCES)[number]
const PLAYER_STANCE: Readonly<Record<Stance, Leaning>> = { zealous: { zeal: 0.8, protect: 0.2 }, moderate: { zeal: 0.35, protect: 0.5 }, protective: { zeal: 0.15, protect: 0.85 } }

export const EVENT_KINDS = ["parade", "rally", "struggle", "posters", "fourOlds", "exchange", "seizure", "fighting", "sentDown", "team", "dazhai", "released", "custody"] as const
/** What happens (the last two are the 牛棚's own: people let out, people who died in it). */
export type EventKind = (typeof EVENT_KINDS)[number]
/** Events that wait for an answer. */
export const HEAVY: ReadonlySet<EventKind> = new Set<EventKind>(["struggle", "fighting", "seizure"])
export const RESPONSES = ["join", "production", "protect", "mediate", "team"] as const
/** 积极参加, 抓革命促生产, 保护技术骨干, 调停, 请求工宣队. */
export type Response = (typeof RESPONSES)[number]
/** Points from the public fund an answer costs: a mediation, a team sent for. */
export const RESPONSE_COST: Readonly<Record<Response, number>> = { join: 0, production: 0, protect: 0, mediate: 15, team: 30 }
/** Points from the public fund to clear one detainee (平反). */
export const REHABILITATE_COST = 12
/** Days a 工宣队 stays. */
const TEAM_DAYS = 10

/** The roles a 批斗会 names (never a name): a technician, a teacher, a doctor, a former cadre, a "black category" household. */
export const ROLES = ["technician", "teacher", "doctor", "cadre", "household"] as const
export type Role = (typeof ROLES)[number]
/** Where each role works: the site that loses its master. */
const ROLE_SITES: Readonly<Record<Role, ReadonlyArray<KindId>>> = {
  technician: ["smithy", "carpenter", "sawmill", "mill", "bakery", "weaver", "mine", "quarry"],
  teacher: ["chapel", "market"],
  doctor: ["hospital", "healer"],
  cadre: [],
  household: []
}
/** The skilled roles 保护技术骨干 shields. */
const SKILLED: ReadonlySet<Role> = new Set<Role>(["technician", "teacher", "doctor"])
export type Outcome = "released" | "injured" | "detained" | "killed"

/** What an official answers, by its temperament; a cost it cannot pay falls back to 抓革命促生产. */
export const officialAnswer = (t: Temperament, kind: EventKind, fervour: number): Response => {
  switch (t.id) {
    case "hasty": case "showy": case "careless": return "join"
    case "shrewd": return fervour > 50 ? "join" : "production"
    case "softHearted": return kind === "struggle" ? "protect" : "mediate"
    case "steady": return fervour > 60 ? "team" : kind === "struggle" ? "production" : "mediate"
    case "handsOn": return kind === "struggle" ? "production" : "mediate"
    case "tightFisted": return "production"
  }
  return "production"
}

// ── The town's state ────────────────────────────────────────────────────────

export interface Detained { readonly role: Role; readonly count: number; readonly from: number; readonly until: number }
export interface Stopped { readonly x: number; readonly y: number; readonly until: number; readonly why: EventKind }
export interface Pending {
  readonly id: string
  readonly kind: EventKind
  readonly day: number
  /** For a 批斗会, the roles named. */
  readonly roles: ReadonlyArray<Role>
  /** For a raid from a hostile town, how hard it comes (0 → 1). */
  readonly severity?: number
}
/** One event, for the journal and for the viewer to draw. */
export interface DayEvent {
  readonly id: string
  readonly kind: EventKind
  /** The day it was called. */
  readonly day: number
  readonly theme: Theme | null
  /** Waiting for the player's answer (until the end of `day` + 1). */
  readonly pending?: boolean
  readonly response?: Response
  readonly by?: "player" | "official"
  /** For a 批斗会: who was named (by role), and what became of each. */
  readonly roles?: ReadonlyArray<Role>
  readonly outcomes?: ReadonlyArray<{ readonly role: Role; readonly outcome: Outcome }>
  readonly deaths?: number
  readonly injured?: number
  readonly detained?: number
  readonly damaged?: number
  /** Works stopped by it, or reopened (a team). */
  readonly stopped?: number
  readonly reopened?: number
  /** Park statues and fountains taken down. */
  readonly removed?: number
  /** People who left the town (上山下乡 from a city) or came to it (to a village, as visitors, or out of the 牛棚). */
  readonly left?: number
  readonly arrived?: number
  /** A raid from a hostile town. */
  readonly raid?: boolean
  /** A 夺权 the answer averted, or the official put in by it (or by a cadre struggled against). */
  readonly averted?: boolean
  readonly seizedBy?: TemperamentId
  /** Points of the public fund the answer took. */
  readonly cost?: number
  /** Where it is drawn: the cell near which the crowd gathers (the hall, a site). */
  readonly at?: { readonly x: number; readonly y: number }
}

export interface Ideology {
  readonly version: 1
  /** The last day settled. */
  readonly day: number
  readonly fervour: number
  readonly alignment: number
  /** The player's stance, used while they hold 事件. */
  readonly stance?: Stance
  readonly detained: ReadonlyArray<Detained>
  readonly stopped: ReadonlyArray<Stopped>
  readonly pending: ReadonlyArray<Pending>
  readonly seized?: { readonly temperament: TemperamentId; readonly term: number }
  /** A 工宣队 stationed until this day. */
  readonly team?: number
  /** 农业学大寨 steps of land improvement (each a little more yield), at most five. */
  readonly improved: number
  readonly losses: { readonly deaths: number; readonly detained: number; readonly injured: number; readonly left: number }
  /** Today's events (the viewer draws them). */
  readonly today: ReadonlyArray<DayEvent>
  /**
   * AG: the raids the town has been handed (the region's ids, which carry the raid's day), each with the day it came,
   * kept that day and the next (`RAIDS_KEPT` at most): a raid sent again, the same day or after midnight, is taken
   * once. The summary lists them (`raided`), and AG sends a town back to the engine only for a raid not listed
   * (town/ideology.go).
   */
  readonly raided?: ReadonlyArray<{ readonly id: string; readonly day: number }>
}

export const FRESH: Omit<Ideology, "day"> = { version: 1, fervour: 10, alignment: 0, detained: [], stopped: [], pending: [], improved: 0, losses: { deaths: 0, detained: 0, injured: 0, left: 0 }, today: [] }

const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback)
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v)
const count = (v: unknown) => (whole(v) && v > 0 ? v : 0)
/** AG: a raid's id as the save keeps it (1 to 80 characters); a raid with any other is never taken in. */
const raidNamed = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 80
/**
 * AG: the most raids a save keeps noted. Far more than two days can bring: a town clashes at most once a day with
 * each town it is linked to, its own three nearest and those it is nearest to, so a few dozen at the very most. A
 * raid let go while AG could still hand it would be taken again.
 */
const RAIDS_KEPT = 256
/**
 * AG: raids noted as handed to the town on a day, whether or not they did anything (taken in, of no force, or on a
 * day the town is quiet): kept that day and the next.
 */
export const noteRaids = (s: Ideology, day: number, ids: ReadonlyArray<unknown>): Ideology => {
  const fresh = [...new Set(ids.filter(raidNamed))]
  if (!fresh.length) return s
  const kept = (s.raided ?? []).filter((x) => x.day >= day - 1 && !fresh.includes(x.id))
  return { ...s, raided: [...kept, ...fresh.map((id) => ({ id, day }))].slice(-RAIDS_KEPT) }
}
/** A saved state, checked: anything malformed is dropped (a broken state starts quiet). */
export const ideologyOf = (raw: unknown): Ideology | null => {
  const r = raw as Partial<Ideology> | null
  if (!r || typeof r !== "object" || r.version !== 1 || !whole(r.day)) return null
  const roles = new Set<string>(ROLES), kinds = new Set<string>(EVENT_KINDS)
  return {
    version: 1,
    day: r.day,
    fervour: num(r.fervour, 0, 100, 10),
    alignment: num(r.alignment, -100, 100, 0),
    ...(typeof r.stance === "string" && (STANCES as ReadonlyArray<string>).includes(r.stance) ? { stance: r.stance } : {}),
    detained: (Array.isArray(r.detained) ? r.detained : []).filter((d) => d && roles.has(d.role) && count(d.count) > 0 && whole(d.from) && whole(d.until)).slice(0, 64),
    stopped: (Array.isArray(r.stopped) ? r.stopped : []).filter((s) => s && whole(s.x) && whole(s.y) && whole(s.until) && kinds.has(s.why)).slice(0, 256),
    pending: (Array.isArray(r.pending) ? r.pending : [])
      .filter((p) => p && typeof p.id === "string" && p.id.length <= 80 && HEAVY.has(p.kind) && whole(p.day) && Array.isArray(p.roles) && p.roles.every((x: string) => roles.has(x)))
      .map((p) => ({ id: p.id, kind: p.kind, day: p.day, roles: p.roles.slice(0, 3), ...(typeof p.severity === "number" ? { severity: num(p.severity, 0, 1, 0.5) } : {}) }))
      .slice(0, 8),
    ...(r.seized && temperaments.some((t) => t.id === r.seized!.temperament) && whole(r.seized.term) ? { seized: { temperament: r.seized.temperament, term: r.seized.term } } : {}),
    ...(whole(r.team) ? { team: r.team } : {}),
    improved: Math.min(5, count(r.improved)),
    losses: { deaths: count(r.losses?.deaths), detained: count(r.losses?.detained), injured: count(r.losses?.injured), left: count(r.losses?.left) },
    today: Array.isArray(r.today) ? r.today.filter((e) => e && typeof e === "object" && typeof e.id === "string" && kinds.has(e.kind) && whole(e.day)).slice(-8) : [],
    ...(Array.isArray(r.raided)
      ? { raided: r.raided.filter((x) => x && typeof x === "object" && raidNamed(x.id) && whole(x.day)).map((x) => ({ id: x.id, day: x.day })).slice(-RAIDS_KEPT) }
      : {})
  }
}

/**
 * What the town's ideology does to its rules (on the land's own patches, `geography.ts`): a tense town is less content
 * (its base mood falls a point for every ten of 热度, and with people held in the 牛棚) and less orderly (its disorder
 * meters rise with 热度); land improved by 农业学大寨 ripens a little sooner. The engine and the viewer run the same.
 */
export const withIdeology = (land: ReadonlyArray<RulePatch>, s: Ideology | null, rules: Rules = shippedRules): Array<RulePatch> => {
  if (!s) return [...land]
  const unrest = 1 + s.fervour / 100
  const tilled = 1 + 0.03 * s.improved
  const out = land.map((p) =>
    p.path.startsWith("risk.order.") ? { path: p.path, value: round(p.value * unrest) }
      : p.path === "grown.field" && tilled > 1 ? { path: p.path, value: Math.max(1, Math.round(p.value / tilled)) } : p)
  const held = s.detained.reduce((n, x) => n + x.count, 0)
  const base = Math.max(0, rules.mood.base - Math.min(10, Math.round(s.fervour / 10)) - Math.min(4, held))
  if (base !== rules.mood.base) out.push({ path: "mood.base", value: base })
  return out
}

// ── Acting on the world ─────────────────────────────────────────────────────

type Entity = Snapshot["entities"][number]
type Cell = { readonly x: number; readonly y: number }
const tileOf = (e: Entity) => e.components["Town/Tile"] as { x: number; y: number; size: number }
const standing = (e: Entity) => e.components["Town/Site"] === undefined && e.components["Town/Rising"] === undefined && e.components["Town/Tile"] !== undefined
const isHome = (e: Entity) => e.components["Town/House"] !== undefined && standing(e)
const isWork = (e: Entity) => e.components["Town/Building"] !== undefined && e.components["Town/TownHall"] === undefined && standing(e)
const kindOf = (e: Entity) => (e.components["Town/Building"] as { kind: KindId } | undefined)?.kind
const residentsOf = (e: Entity) => (e.components["Town/House"] as { residents: number }).residents
const roomOf = (e: Entity) => home.tiers[(e.components["Town/House"] as { tier: 1 | 2 | 3 }).tier]?.residents ?? 4
const distance = (e: Entity, at: Cell | null) => (at ? Math.hypot(tileOf(e).x - at.x, tileOf(e).y - at.y) : 0)
const nearest = (list: ReadonlyArray<Entity>, at: Cell | null) => [...list].sort((a, b) => distance(a, at) - distance(b, at) || a.id - b.id)
/** The town's food, in the order the 牛棚 and visitors eat it. */
const FOOD: ReadonlyArray<GoodId> = ["fish", "smoked", "bread", "flour", "wheat"]

/** One day's changes to the world, gathered and written into it together. */
class Acts {
  readonly pauses: Array<Edit> = []
  private readonly drawn = new Map<number, number>()
  private readonly lost: Array<number> = []
  private readonly sick = new Set<number>()
  private readonly damage = new Map<number, number>()
  private readonly arrivals = new Map<number, number>()
  private props = 0
  private mood = 0
  private food = 0
  private short = 0
  private readonly snap: Snapshot
  /** Steps a hurt household stays down (as a sickness does, three times over). */
  private readonly injury: number
  constructor(snap: Snapshot, injury: number) {
    this.snap = snap
    this.injury = injury
  }

  /** People out of homes near a place (each counted off a home's residents): killed, sent away or taken to the 牛棚. */
  take(n: number, at: Cell | null) {
    let left = n
    for (const h of nearest(this.snap.entities.filter(isHome), at)) {
      while (left > 0 && residentsOf(h) - (this.drawn.get(h.id) ?? 0) > 0) {
        this.drawn.set(h.id, (this.drawn.get(h.id) ?? 0) + 1)
        this.lost.push(h.id)
        left--
      }
      if (left <= 0) break
    }
    return n - left
  }
  /** Households near a place with someone hurt (off work, the home holds fewer until a doctor comes or it heals). */
  injure(n: number, at: Cell | null) {
    let done = 0
    for (const h of nearest(this.snap.entities.filter(isHome), at)) {
      if (done >= n) break
      if (!this.sick.has(h.id) && residentsOf(h) > 0) { this.sick.add(h.id); done++ }
    }
    return done
  }
  /** People who come to live in the town, into homes with room. */
  arrive(n: number) {
    let left = n
    for (const h of nearest(this.snap.entities.filter(isHome), null)) {
      while (left > 0 && residentsOf(h) - (this.drawn.get(h.id) ?? 0) + (this.arrivals.get(h.id) ?? 0) < roomOf(h)) {
        this.arrivals.set(h.id, (this.arrivals.get(h.id) ?? 0) + 1)
        left--
      }
      if (left <= 0) break
    }
    return n - left
  }
  /** Damage to the homes and buildings nearest a place (condition points off, never below one). */
  wreck(n: number, at: Cell | null, amount: number) {
    let done = 0
    for (const e of nearest(this.snap.entities.filter((x) => (isWork(x) || isHome(x)) && x.components["Town/Condition"] !== undefined), at)) {
      if (done >= n) break
      if (this.damage.has(e.id)) continue
      this.damage.set(e.id, amount)
      done++
    }
    return done
  }
  /** 破四旧: the parks' statues and fountains taken down. */
  strip(n: number) {
    const old = this.snap.entities.filter((e) => { const p = e.components["Town/Park"] as { prop: string } | undefined; return p && (p.prop === "statue" || p.prop === "fountain") }).length
    const took = Math.max(0, Math.min(n, old - this.props))
    this.props += took
    return took
  }
  /** Approval points now (fear lowers it, relief raises it); it then drifts back to where the town's mood is heading. */
  shake(points: number) { this.mood += points }
  eat(amount: number) { this.food += amount }

  /** Pauses first (they take a step to apply), then the people, the damage and the stores, so these stand as written. */
  apply(town: Headless) {
    if (this.pauses.length) {
      town.edit(...this.pauses)
      town.run(1)
    }
    if (this.lost.length || this.sick.size || this.damage.size || this.arrivals.size || this.props || this.mood || this.food) {
      town.change((s) => {
        const byId = new Map(s.entities.map((e) => [e.id, e]))
        for (const id of this.lost) {
          const h = byId.get(id)?.components["Town/House"] as { residents: number } | undefined
          if (h && h.residents > 0) h.residents -= 1
        }
        for (const [id, n] of this.arrivals) {
          const e = byId.get(id), h = e?.components["Town/House"] as { residents: number } | undefined
          if (e && h) h.residents = Math.min(roomOf(e), h.residents + n)
        }
        for (const id of this.sick) { const e = byId.get(id); if (e && e.components["Town/Sick"] === undefined) e.components["Town/Sick"] = { left: this.injury } }
        for (const [id, amount] of this.damage) {
          const c = byId.get(id)?.components["Town/Condition"] as { value: number } | undefined
          if (c) c.value = Math.max(1, Math.round(c.value - amount))
        }
        let props = this.props
        for (const e of s.entities) {
          if (props <= 0) break
          const park = e.components["Town/Park"] as { prop: string } | undefined
          if (park && (park.prop === "statue" || park.prop === "fountain")) { park.prop = "none"; props-- }
        }
        const mood = s.resources["Town/Mood"] as { approval: number } | undefined
        if (mood && this.mood) mood.approval = Math.max(-100, Math.min(100, Math.round(mood.approval + this.mood)))
        // Food from the stores, fullest first.
        let food = Math.round(this.food)
        for (const good of FOOD) {
          for (const e of s.entities) {
            if (food <= 0) break
            const inv = e.components["Town/Inventory"] as { stock: Record<string, number> } | undefined
            if (!inv || e.components["Town/Storage"] === undefined) continue
            const n = Math.min(food, inv.stock[good] ?? 0)
            if (n > 0) { inv.stock[good] = (inv.stock[good] ?? 0) - n; food -= n }
          }
        }
        this.short = food
      })
    }
  }
  /** Food the stores could not give. */
  get unfed() { return this.short }
}

// ── Settling the days ───────────────────────────────────────────────────────

export interface EventOrder {
  readonly id: string
  readonly respond?: { readonly event: string; readonly choice: Response }
  readonly rehabilitate?: true
  /** The player's stance while they hold 事件, or null to leave it to the official. */
  readonly stance?: Stance | null
}

export interface EventsInput {
  readonly seed: number
  /** Today, and the region's weather area. */
  readonly day: number
  readonly area: readonly [number, number]
  readonly tier: number
  /** The official in office on a day (before any 夺权). */
  readonly officialOn: (day: number) => { readonly temperament: Temperament; readonly term: number }
  /** The player holds 事件: heavy events wait for their answer, and the player's stance leads. */
  readonly manual: boolean
  /** The pull of the towns linked with this one (AG's region): their mean alignment and fervour, and how many. */
  readonly influence?: { readonly alignment: number; readonly fervour: number; readonly links: number } | null
  /** 武斗 reaching this town from hostile towns today, each with its severity (0 → 1). */
  readonly raids?: ReadonlyArray<{ readonly id: string; readonly severity: number }>
  /** The player's answers, 平反 and stance orders. */
  readonly orders?: ReadonlyArray<EventOrder>
  /** The public fund the answers draw on (points), shared with the rest of the call. */
  readonly purse: { left: number; spent: number }
  /** Cells the player paused (events never reopen them). */
  readonly playerPaused: (x: number, y: number) => boolean
}

export interface EventReceipt { readonly id: string; readonly applied: boolean; readonly reason?: "invalid" | "nothingThere" | "answered" | "short:fund" }
export interface EventsOutput {
  readonly ideology: Ideology
  /** Events settled in this call, oldest first. */
  readonly events: ReadonlyArray<DayEvent>
  /** Answers to the player's orders. */
  readonly receipts: ReadonlyArray<EventReceipt>
  /** The official in office now: a seizure's, while its term lasts. */
  readonly official: Temperament
}

/** At most this many days are settled in one call (a town away longer picks up from a week ago). */
const CATCH_UP = 7
/** Each kind's chance on a day, from the heat (f, 0 → 1), the wave and the town's links. */
const PROBABILITY: Readonly<Record<EventKind, (f: number, c: Campaign, links: number) => number>> = {
  parade: (f, c) => (c.theme === "production" ? 0.04 : 0.25) * f,
  rally: (f, c) => (c.theme === "production" ? 0.03 : 0.18) * f,
  struggle: (f, c) => 0.12 * Math.pow(f, 1.5) * (c.theme === "ranks" || c.theme === "struggle" ? 1.8 : c.theme === "production" ? 0.3 : 1),
  posters: (f) => 0.2 * f,
  fourOlds: (f, c) => (c.theme === "fourOlds" ? 0.5 : 0.05) * f,
  exchange: (f, _c, links) => (links > 0 ? 0.15 * f : 0),
  seizure: (f) => (f > 0.75 ? (f - 0.75) * 0.2 : 0),
  fighting: (f) => (f > 0.65 ? (f - 0.65) * 0.2 : 0),
  sentDown: (_f, c) => (c.theme === "sentDown" ? 0.3 * c.intensity : 0),
  team: (f, c) => (c.theme === "production" ? 0.25 * c.intensity : f > 0.8 ? 0.05 : 0),
  dazhai: (_f, c) => (c.theme === "dazhai" ? 0.3 * c.intensity : 0),
  released: () => 0,
  custody: () => 0
}
/** The order the day's events are drawn in, the heaviest first; at most two a day (raids come on top). */
const DRAW_ORDER: ReadonlyArray<EventKind> = ["fighting", "seizure", "struggle", "team", "rally", "parade", "fourOlds", "posters", "exchange", "sentDown", "dazhai"]
/** How an answer bears on a 批斗会's outcomes, and on fighting's harm. */
const MODIFIERS: Readonly<Record<Response, { readonly released: number; readonly injured: number; readonly detained: number; readonly killed: number; readonly harm: number }>> = {
  join: { released: 0.7, injured: 1.1, detained: 1.4, killed: 1.5, harm: 1.5 },
  production: { released: 1.1, injured: 1, detained: 0.8, killed: 0.6, harm: 0.75 },
  protect: { released: 1.2, injured: 1, detained: 0.9, killed: 0.8, harm: 1 },
  mediate: { released: 1.3, injured: 0.7, detained: 0.6, killed: 0.3, harm: 0.5 },
  team: { released: 1.4, injured: 0.7, detained: 0.5, killed: 0.3, harm: 0.3 }
}

const round = (v: number) => Math.round(v * 1000) / 1000
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** A stream of chances for one event (its day and id), the same however the day's calls fall. */
const drawsFor = (seed: number, day: number, id: string) => {
  let salt = 0
  for (let i = 0; i < id.length; i++) salt = (Math.imul(salt, 31) + id.charCodeAt(i)) | 0
  let n = 0
  return () => chance(PURPOSE.event, seed, day, salt, n++)
}
/** Later events replace earlier ones of the same id (a 批斗会 answered replaces it waiting); eight at most. */
const merged = (old: ReadonlyArray<DayEvent>, add: ReadonlyArray<DayEvent>) => {
  const ids = new Set(add.map((e) => e.id))
  return [...old.filter((e) => !ids.has(e.id)), ...add].slice(-8)
}

/**
 * Settles the days since the town's last call: the wave's pull on its 热度 and 派性, the day's events and their effects,
 * the answers (the player's, or the official's), detainees fed and let out, stopped works reopened; and the player's
 * orders (answers to what waits, 平反, a stance).
 */
export const settleEvents = (town: Headless, previous: Ideology | null, input: EventsInput, rules: Rules): EventsOutput => {
  const receipts: Array<EventReceipt> = []
  const settled: Array<DayEvent> = []
  /** Settled in this call outside the days (answers, 平反): today's, whichever day they were called. */
  const now: Array<DayEvent> = []
  let s: Ideology = previous ?? { ...FRESH, day: input.day - 1 }
  const before = s.day === input.day ? s.today : []
  const injury = Math.max(1, Math.round(rules.risk.health.lasts * 3))
  const officialOn = (d: number) => {
    const o = input.officialOn(d)
    return s.seized && s.seized.term === o.term ? (temperaments.find((t) => t.id === s.seized!.temperament) ?? o.temperament) : o.temperament
  }
  const leaningOn = (d: number) => (input.manual && s.stance ? PLAYER_STANCE[s.stance] : stanceOf(officialOn(d)))
  const pay = (points: number) => {
    if (points <= 0) return true
    if (input.purse.left + 1e-9 < points) return false
    input.purse.left -= points
    input.purse.spent += points
    return true
  }
  const playerPaused = (c: Cell) => input.playerPaused(c.x, c.y)
  /**
   * AG: the raids handed by a day (`Ideology.raided`, by the region's ids): each raid once, however many calls bring
   * it, that day or the next.
   */
  const raidedBy = (d: number) => new Set<string>((s.raided ?? []).filter((x) => x.day >= d - 1).map((x) => x.id))
  const noteRaid = (d: number, id: string) => { s = noteRaids(s, d, [id]) }
  const raidId = (d: number, r: { readonly id: string }) => `${d}:raid:${r.id}`.slice(0, 80)
  const raidOk = (r: { readonly id: unknown; readonly severity: unknown }): r is { readonly id: string; readonly severity: number } =>
    raidNamed(r.id) && typeof r.severity === "number" && r.severity > 0

  /** One piece of work on the world, written into it at its end. */
  const withActs = <T>(work: (acts: Acts, snap: Snapshot) => T): T => {
    const snap = town.snapshot()
    const acts = new Acts(snap, injury)
    const out = work(acts, snap)
    acts.apply(town)
    return out
  }
  const hallOf = (snap: Snapshot): Cell | null => {
    const hall = snap.entities.find((e) => e.components["Town/TownHall"] !== undefined && e.components["Town/Tile"] !== undefined)
    return hall ? { x: tileOf(hall).x, y: tileOf(hall).y } : null
  }
  /** Works stopped for some days (not what the player paused; a longer stop keeps its end and cause). */
  const stop = (acts: Acts, list: ReadonlyArray<Entity>, d: number, days: number, why: EventKind) => {
    let n = 0
    for (const w of list) {
      const t = tileOf(w)
      if (playerPaused(t)) continue
      const was = s.stopped.find((q) => q.x === t.x && q.y === t.y)
      const longer = was && was.until > d + days
      s = { ...s, stopped: [...s.stopped.filter((q) => q !== was), { x: t.x, y: t.y, until: longer ? was.until : d + days, why: longer ? was.why : why }] }
      if (w.components["Town/Paused"] === undefined) acts.pauses.push({ type: "pause", cell: { x: t.x, y: t.y }, on: true })
      n++
    }
    return n
  }
  const reopenStopped = (acts: Acts, which: (q: Stopped) => boolean) => {
    const going = s.stopped.filter(which)
    s = { ...s, stopped: s.stopped.filter((q) => !going.includes(q)) }
    for (const q of going) if (!playerPaused(q)) acts.pauses.push({ type: "pause", cell: { x: q.x, y: q.y }, on: false })
    return going.length
  }
  const lose = (k: keyof Ideology["losses"], n: number) => { if (n > 0) s = { ...s, losses: { ...s.losses, [k]: s.losses[k] + n } } }

  /** A heavy event answered (by the player or the official) on day d: its effects. */
  const resolve = (p: Pending, d: number, response: Response, by: "player" | "official"): DayEvent => withActs((acts, snap) => {
    const next = drawsFor(input.seed, p.day, p.id)
    const c = campaignOn(d, input.area)
    const f = s.fervour / 100
    const leaning = leaningOn(d)
    const m = MODIFIERS[response]
    const hall = hallOf(snap)
    const works = snap.entities.filter(isWork)
    let fervour = s.fervour, alignment = s.alignment
    const cost = RESPONSE_COST[response]
    const base = { id: p.id, kind: p.kind, day: p.day, theme: c.theme, response, by, ...(cost > 0 ? { cost } : {}) }
    if (response === "team") { s = { ...s, team: d + TEAM_DAYS }; fervour -= 10 }
    if (response === "join") fervour += 8
    let out: DayEvent
    switch (p.kind) {
      case "struggle": {
        fervour += 15 + 10 * next()
        const outcomes: Array<{ role: Role; outcome: Outcome }> = []
        let deaths = 0, detained = 0, injured = 0
        let seizedBy: TemperamentId | undefined
        for (const role of p.roles.length ? p.roles : namesOf(next, works)) {
          const shielded = response === "protect" && SKILLED.has(role)
          const outcome: Outcome = shielded ? "released" : drawOutcome(next(), f, m)
          outcomes.push({ role, outcome })
          const site = works.find((w) => ROLE_SITES[role].includes(kindOf(w)!) && !s.stopped.some((q) => q.x === tileOf(w).x && q.y === tileOf(w).y))
          const at = site ? { x: tileOf(site).x, y: tileOf(site).y } : hall
          if (outcome === "killed") {
            deaths += acts.take(1, at)
            if (site) stop(acts, [site], d, 14, "struggle")
          } else if (outcome === "detained") {
            const n = acts.take(1, at)
            const term = 10 + Math.round(30 * f * (0.5 + leaning.zeal))
            if (n) { detained += n; s = { ...s, detained: [...s.detained, { role, count: n, from: d, until: d + term }] } }
            if (site) stop(acts, [site], d, term, "struggle")
          } else if (outcome === "injured") {
            injured += acts.injure(1, at)
            if (site) stop(acts, [site], d, 3, "struggle")
          }
          // A former cadre taken away in a hot campaign: the hall falls to the radicals.
          if (role === "cadre" && (outcome === "killed" || outcome === "detained") && f > 0.7 && !s.seized && !seizedBy && next() < 0.5) {
            seizedBy = (["hasty", "showy"] as const)[Math.floor(next() * 2)]!
            s = { ...s, seized: { temperament: seizedBy, term: input.officialOn(d).term } }
          }
        }
        if (response === "protect") { fervour += 5; alignment -= 8 }
        acts.shake(-(12 + 18 * f))
        lose("deaths", deaths); lose("detained", detained); lose("injured", injured)
        out = { ...base, roles: outcomes.map((o) => o.role), outcomes, deaths, detained, injured, ...(seizedBy ? { seizedBy } : {}), ...(hall ? { at: hall } : {}) }
        break
      }
      case "fighting": {
        const sev = clamp((p.severity ?? 0.4 + 0.6 * f) * m.harm, 0, 1.5)
        fervour += 10
        const target = works.length ? tileOf(works[Math.floor(next() * works.length)]!) : null
        const at = target ? { x: target.x, y: target.y } : hall
        const damaged = acts.wreck(1 + Math.floor(sev * 4), at, CONDITION_MAX * (0.25 + 0.35 * Math.min(1, sev)))
        const stopped = stop(acts, works.filter((w) => at && distance(w, at) < 6), d, 2, "fighting")
        const deaths = next() < 0.3 * sev ? acts.take(1 + Math.floor(next() * 1.5 * sev), at) : 0
        const injured = acts.injure(1 + Math.floor(next() * 3 * sev), at)
        acts.shake(-(15 + 15 * Math.min(1, sev)))
        lose("deaths", deaths); lose("injured", injured)
        out = { ...base, damaged, stopped, deaths, injured, ...(p.severity !== undefined ? { raid: true } : {}), ...(at ? { at } : {}) }
        break
      }
      default: {
        // 夺权: the radicals take the hall, unless a team holds it or (by luck) protecting or mediating does.
        const averted = response === "team" || ((response === "protect" || response === "mediate") && next() < 0.5)
        const radical = (["hasty", "showy"] as const)[Math.floor(next() * 2)]!
        if (!averted) { s = { ...s, seized: { temperament: radical, term: input.officialOn(d).term } }; fervour += 10; acts.shake(-10) }
        out = { ...base, averted, ...(averted ? {} : { seizedBy: radical }), ...(hall ? { at: hall } : {}) }
      }
    }
    s = { ...s, fervour: round(clamp(fervour, 0, 100)), alignment: round(clamp(alignment, -100, 100)) }
    return out
  })
  /** The official answers what waits (a cost it cannot pay becomes 抓革命促生产). */
  const officialSettles = (p: Pending, d: number) => {
    s = { ...s, pending: s.pending.filter((q) => q.id !== p.id) }
    let response = officialAnswer(officialOn(d), p.kind, s.fervour)
    if (!pay(RESPONSE_COST[response])) response = "production"
    return resolve(p, d, response, "official")
  }

  // The player's answers to what waits: settled now.
  const answered = new Set<string>()
  for (const o of input.orders ?? []) {
    if (o.respond === undefined) continue
    const p = s.pending.find((q) => q.id === o.respond?.event)
    if (!p) { receipts.push({ id: o.id, applied: false, reason: "nothingThere" }); continue }
    if (!o.respond || !(RESPONSES as ReadonlyArray<string>).includes(o.respond.choice)) { receipts.push({ id: o.id, applied: false, reason: "invalid" }); continue }
    if (answered.has(p.id)) { receipts.push({ id: o.id, applied: false, reason: "answered" }); continue }
    if (!pay(RESPONSE_COST[o.respond.choice])) { receipts.push({ id: o.id, applied: false, reason: "short:fund" }); continue }
    answered.add(p.id)
    s = { ...s, pending: s.pending.filter((q) => q !== p) }
    const event = resolve(p, Math.max(p.day, Math.min(s.day, input.day)), o.respond.choice, "player")
    settled.push(event)
    now.push(event)
    receipts.push({ id: o.id, applied: true })
  }
  // Handed back to the official: what waits is answered at once.
  if (!input.manual) for (const p of [...s.pending]) { const event = officialSettles(p, input.day); settled.push(event); now.push(event) }

  let todays: ReadonlyArray<DayEvent> | null = null
  for (let d = Math.max(s.day + 1, input.day - CATCH_UP + 1); d <= input.day; d++) {
    const day: Array<DayEvent> = []
    // What waited a full day unanswered: the official answers.
    for (const p of s.pending.filter((q) => q.day + 1 < d)) day.push(officialSettles(p, d))
    const c = campaignOn(d, input.area)
    const leaning = leaningOn(d)
    const next = drawsFor(input.seed, d, "day")
    const teamOn = s.team !== undefined && s.team >= d
    // 热度: toward the wave's pull (harder in a city, under a zealous leader; damped while a team is stationed);
    // 派性: toward the leader's leaning; both toward the linked towns'.
    const pull = 100 * c.intensity * (0.5 + leaning.zeal) * (0.6 + 0.05 * input.tier) * (teamOn ? 0.3 : 1)
    let fervour = s.fervour + (Math.min(100, pull) - s.fervour) * 0.15 - (teamOn ? 3 : 0)
    let alignment = s.alignment + (60 * (leaning.zeal - 0.4) - s.alignment) * 0.05
    const inf = input.influence
    if (inf && inf.links > 0) {
      const w = Math.min(0.15, 0.03 * inf.links)
      fervour += (clamp(inf.fervour, 0, 100) - fervour) * w
      alignment += (clamp(inf.alignment, -100, 100) - alignment) * w
    }
    s = { ...s, fervour: round(clamp(fervour, 0, 100)), alignment: round(clamp(alignment, -100, 100)) }
    const f = s.fervour / 100

    // The day's events: two at most, drawn heaviest first; then any raid from a hostile town.
    const kinds: Array<EventKind> = []
    for (const k of DRAW_ORDER) if (kinds.length < 2 && next() < PROBABILITY[k](f, c, inf?.links ?? 0)) kinds.push(k)
    const heavy: Array<Pending> = kinds.filter((k) => HEAVY.has(k)).map((k) => ({ id: `${d}:${k}`, kind: k, day: d, roles: [] }))
    for (const r of d === input.day ? input.raids ?? [] : []) {
      if (!raidOk(r) || raidedBy(d).has(r.id)) continue
      noteRaid(d, r.id)
      heavy.push({ id: raidId(d, r), kind: "fighting", day: d, roles: [], severity: clamp(r.severity, 0, 1) })
    }

    day.push(...withActs((acts, snap) => {
      const out: Array<DayEvent> = []
      const hall = hallOf(snap)
      const works = snap.entities.filter(isWork)
      const at = hall ? { at: hall } : {}
      /** A share of the works, the same for the same day. */
      const share = (part: number) => works.filter((w) => chance(PURPOSE.event, input.seed, d, w.id, 77) < part)
      let fervour = s.fervour, alignment = s.alignment
      for (const k of kinds.filter((x) => !HEAVY.has(x))) {
        const id = `${d}:${k}`
        switch (k) {
          case "parade": {
            fervour += 6 + 4 * next()
            out.push({ id, kind: k, day: d, theme: c.theme, stopped: stop(acts, share(0.2), d, 1, k), ...at })
            acts.shake(-3)
            break
          }
          case "rally": {
            fervour += 12 + 6 * next()
            out.push({ id, kind: k, day: d, theme: c.theme, stopped: stop(acts, share(0.3), d, 1, k), ...at })
            // A rally the town's leaning welcomes lifts its mood a little; one it does not, frightens it.
            acts.shake(leaning.zeal >= 0.5 ? 2 : -6)
            break
          }
          case "posters": {
            fervour += 4
            alignment += alignment >= 0 ? 4 : -4
            acts.shake(-2)
            out.push({ id, kind: k, day: d, theme: c.theme, ...at })
            break
          }
          case "fourOlds": {
            fervour += 5
            acts.shake(-5)
            out.push({ id, kind: k, day: d, theme: c.theme, removed: acts.strip(1 + Math.floor(next() * 3)), ...at })
            break
          }
          case "exchange": {
            fervour += 4
            if (inf) alignment += (clamp(inf.alignment, -100, 100) - alignment) * 0.2
            const visitors = 4 + Math.round(4 * next())
            acts.eat(visitors)
            out.push({ id, kind: k, day: d, theme: c.theme, arrived: visitors, ...at })
            break
          }
          case "sentDown": {
            if (input.tier >= 3) {
              const left = acts.take(2 + Math.floor(next() * 5), null)
              lose("left", left)
              out.push({ id, kind: k, day: d, theme: c.theme, left })
            } else {
              out.push({ id, kind: k, day: d, theme: c.theme, arrived: acts.arrive(1 + Math.floor(next() * 3)) })
            }
            break
          }
          case "team": {
            s = { ...s, team: d + TEAM_DAYS }
            fervour -= 15
            acts.shake(8)
            // Works the campaign stopped reopen: not what the player paused, nor a site whose master is held.
            out.push({ id, kind: k, day: d, theme: c.theme, reopened: reopenStopped(acts, (q) => q.why !== "struggle"), ...at })
            break
          }
          case "dazhai": {
            fervour += 3
            s = { ...s, improved: Math.min(5, s.improved + 1) }
            // A day of the fields' people at the terraces and canals: the farms stand for it.
            out.push({ id, kind: k, day: d, theme: c.theme, stopped: stop(acts, works.filter((w) => kindOf(w) === "farm"), d, 1, k) })
            break
          }
        }
      }
      s = { ...s, fervour: round(clamp(fervour, 0, 100)), alignment: round(clamp(alignment, -100, 100)) }
      return out
    }))

    // The heavy events: settled at once by the official, or (today, while the player holds 事件) waiting.
    for (const h of heavy) {
      if (input.manual && d === input.day) {
        const named = h.kind === "struggle" ? { ...h, roles: namesOf(next, town.snapshot().entities.filter(isWork)) } : h
        s = { ...s, pending: [...s.pending, named].slice(-8) }
        day.push({ id: named.id, kind: named.kind, day: d, theme: c.theme, pending: true, ...(named.roles.length ? { roles: named.roles } : {}), ...(named.severity !== undefined ? { raid: true } : {}) })
        continue
      }
      day.push(officialSettles(h, d))
    }

    // The 牛棚: detainees eat the town's food; short of it, or crowded, some die; a served term, an ebbing wave or a
    // team lets them out, back into homes with room (or away, when there is none).
    const held = s.detained.reduce((n, x) => n + x.count, 0)
    if (held > 0) {
      const acts = new Acts(town.snapshot(), injury)
      acts.eat(held)
      const go = drawsFor(input.seed, d, "held")
      let released = 0, died = 0
      const keep: Array<Detained> = []
      for (const x of s.detained) {
        let n = x.count
        if (held > 6 && go() < 0.015 * n) { n -= 1; died += 1 }
        if (n > 0 && (x.until <= d || (c.intensity <= QUIET && go() < 0.2) || (s.team !== undefined && s.team >= d && go() < 0.15))) { released += n; n = 0 }
        if (n > 0) keep.push({ ...x, count: n })
      }
      s = { ...s, detained: keep }
      if (released) {
        acts.arrive(released)
        // Their sites reopen once nobody of theirs is held.
        if (keep.length === 0) reopenStopped(acts, (q) => q.why === "struggle")
        day.push({ id: `${d}:released`, kind: "released", day: d, theme: c.theme, arrived: released })
      }
      acts.apply(town)
      // Unfed, the 牛棚 goes hungrier still.
      if (acts.unfed > 0 && s.detained.length && go() < 0.2) {
        const [first, ...rest] = s.detained
        s = { ...s, detained: first!.count > 1 ? [{ ...first!, count: first!.count - 1 }, ...rest] : rest }
        died += 1
      }
      lose("deaths", died)
      if (died) day.push({ id: `${d}:custody`, kind: "custody", day: d, theme: c.theme, deaths: died })
    }

    // Stopped works whose time is up reopen (but not what the player paused); a team gone home.
    withActs((acts) => reopenStopped(acts, (q) => q.until <= d))
    if (s.team !== undefined && s.team < d) { const { team: _team, ...rest } = s; s = rest }
    s = { ...s, day: d }
    settled.push(...day)
    if (d === input.day) todays = day
  }

  // AG: a raid that reaches the town after it settled today (a region's raids can come in later the same day; the
  // release review found them lost) is taken in now, each once (`raided`; what waits or was settled today counts as
  // taken): it waits for the player's answer, or the official answers it and pays for that once. The day's own draw,
  // the 牛棚, its food and deaths are not settled again. A raid of the day before that reached AG too late for that
  // day is taken in today, once (AG hands it on the next day, town/ideology.go).
  if (todays === null && s.day === input.day) {
    const taken = raidedBy(input.day)
    const already = new Set<string>([...before.map((e) => e.id), ...s.pending.map((p) => p.id)])
    const theme = campaignOn(input.day, input.area).theme
    for (const r of input.raids ?? []) {
      if (!raidOk(r) || taken.has(r.id) || already.has(raidId(input.day, r))) continue
      const h: Pending = { id: raidId(input.day, r), kind: "fighting", day: input.day, roles: [], severity: clamp(r.severity, 0, 1) }
      taken.add(r.id)
      noteRaid(input.day, r.id)
      let event: DayEvent
      if (input.manual) {
        s = { ...s, pending: [...s.pending, h].slice(-8) }
        event = { id: h.id, kind: "fighting", day: input.day, theme, pending: true, raid: true }
      } else event = officialSettles(h, input.day)
      settled.push(event)
      now.push(event)
    }
  }
  // AG: every raid handed is noted, taken in or not (one of no force, or on a day the town has already passed), so AG
  // does not send the town back to the engine for it.
  const handedOn = Math.max(s.day, input.day), handed = raidedBy(handedOn)
  s = noteRaids(s, handedOn, (input.raids ?? []).map((r) => r.id).filter((id) => !handed.has(id)))

  // 平反: the player clears the 牛棚 from the public fund; the campaign's heat falls.
  for (const o of input.orders ?? []) {
    if (o.rehabilitate === undefined) continue
    const held = s.detained.reduce((n, x) => n + x.count, 0)
    if (!held) { receipts.push({ id: o.id, applied: false, reason: "nothingThere" }); continue }
    if (!pay(REHABILITATE_COST * held)) { receipts.push({ id: o.id, applied: false, reason: "short:fund" }); continue }
    const event = withActs((acts) => {
      acts.arrive(held)
      acts.shake(6)
      s = { ...s, detained: [], fervour: round(clamp(s.fervour - 10, 0, 100)), alignment: round(clamp(s.alignment - 5, -100, 100)) }
      reopenStopped(acts, (q) => q.why === "struggle")
      const e: DayEvent = { id: `${input.day}:rehabilitated:${o.id}`.slice(0, 80), kind: "released", day: input.day, theme: campaignOn(input.day, input.area).theme, arrived: held, by: "player", cost: REHABILITATE_COST * held }
      return e
    })
    settled.push(event)
    now.push(event)
    receipts.push({ id: o.id, applied: true })
  }
  // A stance for the player's own hand on 事件 (kept while they hold it).
  for (const o of input.orders ?? []) {
    if (o.stance === undefined) continue
    if (o.stance !== null && !(STANCES as ReadonlyArray<string>).includes(o.stance)) { receipts.push({ id: o.id, applied: false, reason: "invalid" }); continue }
    if (o.stance === null) { const { stance: _stance, ...rest } = s; s = rest }
    else s = { ...s, stance: o.stance }
    receipts.push({ id: o.id, applied: true })
  }

  return { ideology: { ...s, today: merged(todays ?? before, now) }, events: settled, receipts, official: officialOn(input.day) }
}

/** What becomes of one person named, from the heat (f, 0 → 1) and the answer. */
const drawOutcome = (r: number, f: number, m: (typeof MODIFIERS)[Response]): Outcome => {
  const w: Record<Outcome, number> = {
    released: Math.max(0.05, (0.55 - 0.3 * f) * m.released),
    injured: 0.25 * m.injured,
    detained: (0.15 + 0.25 * f) * m.detained,
    killed: (0.015 + 0.035 * f) * m.killed
  }
  const total = w.released + w.injured + w.detained + w.killed
  let x = r * total
  for (const o of ["killed", "detained", "injured", "released"] as const) { if (x < w[o]) return o; x -= w[o] }
  return "released"
}

/** The people a 批斗会 names, one to three, by role: skilled sites' masters where the town has them. */
const namesOf = (next: () => number, works: ReadonlyArray<Entity>): Array<Role> => {
  const n = 1 + Math.floor(next() * 3)
  const has = (r: Role) => r === "household" || r === "cadre" || works.some((w) => ROLE_SITES[r].includes(kindOf(w)!))
  const weights: ReadonlyArray<readonly [Role, number]> = [["technician", 0.35], ["doctor", 0.15], ["teacher", 0.15], ["cadre", 0.15], ["household", 0.2]]
  const options = weights.filter(([r]) => has(r))
  const total = options.reduce((a, [, w]) => a + w, 0)
  const out: Array<Role> = []
  for (let i = 0; i < n; i++) {
    let x = next() * total
    for (const [r, w] of options) { if (x < w) { out.push(r); break } x -= w }
  }
  return out.length ? out : ["household"]
}

/** The state in brief, for the page: the wave today, 热度 and 派性, the 牛棚, losses, what waits for an answer. */
export const ideologySummary = (s: Ideology, c: Campaign) => ({
  campaign: { theme: c.theme, intensity: c.intensity },
  fervour: Math.round(s.fervour),
  alignment: Math.round(s.alignment),
  ...(s.stance ? { stance: s.stance } : {}),
  detained: s.detained.reduce((n, x) => n + x.count, 0),
  held: s.detained.map((x) => ({ role: x.role, count: x.count, until: x.until })),
  losses: s.losses,
  ...(s.seized ? { seized: s.seized } : {}),
  ...(s.team !== undefined ? { team: s.team } : {}),
  improved: s.improved,
  stopped: s.stopped.length,
  pending: s.pending.map((p) => ({ id: p.id, kind: p.kind, day: p.day, until: p.day + 1, roles: p.roles, ...(p.severity !== undefined ? { raid: true } : {}) })),
  today: s.today,
  /** AG: the raids handed to the town, that day or the next (their region ids): AG's dispatch reads them. */
  raided: (s.raided ?? []).map((x) => x.id)
})
export type IdeologySummary = ReturnType<typeof ideologySummary>
