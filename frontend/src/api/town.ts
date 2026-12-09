/**
 * Usage Town (用量小镇): each customer's town, grown by the town engine from what they spend
 * (backend `internal/town`, contract in `docs/fork/USAGE-TOWN-API.md`). Everything here is the
 * signed-in customer's own; the region map names every other town by its generated name only.
 */
import { apiClient } from './client'

/** A label in both languages the site speaks, as the town engine names it. */
/**
 * The land a town stands on (engine ag-town-19 on): its kind, five yields around 1, how harsh it is (0 to 1),
 * what lies by it, whether it was drawn from the seed, and how the town lives on it.
 */
export interface TownLand {
  kind: 'riverPlain' | 'farmland' | 'plain' | 'hills' | 'mountain' | 'forest' | 'desert' | 'marsh' | 'coast'
  fertility: number
  water: number
  timber: number
  stone: number
  fish: number
  harshness: number
  river: boolean
  coast: boolean
  lake: boolean
  drawn: boolean
  livelihood?: { homes: number; fed: number; provided: number; sick: number }
  /** The land drawn into the town: what blocks building, its river and bridges, its quay and airfield (absent before the land plan). */
  plan?: TownLandPlan
}

/** The engine's land plan in brief (`town/src/landplan.ts`): cells of each kind, and the town's terminals for water and air. */
export interface TownLandPlan {
  kind: TownLand['kind']
  /** Share of the town's land nothing can be built on. */
  blocked: number
  cells?: Partial<Record<'land' | 'river' | 'bridge' | 'lake' | 'pool' | 'canal' | 'sea' | 'ridge' | 'dune' | 'reed' | 'beach' | 'airstrip' | 'terrace' | 'wood' | 'field', number>>
  river?: { width: number; navigable: boolean }
  coast: boolean
  bridges: number
  /** 渡口 a landing, 码头 a wharf, 港区 a port; its vessel's length in cells. */
  water?: { kind: 'jetty' | 'wharf' | 'port'; on: 'river' | 'sea'; berths: number; quay: number; outer: boolean; narrowest: number; vessel: number }
  air?: { kind: 'airstrip' | 'airfield'; length: number; outer: boolean }
  waterWhy?: 'noWater' | 'notNavigable' | 'noRoom'
  airWhy?: 'tier' | 'land' | 'room'
}

/** One of the town's shipments by water or air under way or due: the stage plays it, the page lists it. */
export interface TownJourney {
  id: string
  mode: 'barge' | 'ship' | 'air'
  out: boolean
  departsAt: string
  arrivesAt: string
  bearing: number
  /** What it carries, the craft (by water), a trip's load and the trips, the freight and what the sender paid of it. */
  cargo?: Array<{ good: string; amount: number }>
  vessel?: 'sampan' | 'barge' | 'coaster' | 'freighter' | 'biplane' | 'twin'
  load?: number
  trips?: number
  freight?: number
  paid?: number
  /** When its way itself starts (casting off, the roll) and ends (berthing, touchdown); the loading and unloading are either side. */
  movesAt?: string
  movedAt?: string
}

/**
 * Households kept, core (城区, the island) and districts (片区, the rings around it), from engine ag-town-18 on:
 * each district's kind, households, height and place in the rings.
 */
export interface TownMetro {
  version: number
  /** What stands: the core's homes as built and the districts as drawn. */
  households: number
  core: number
  districts: number
  list: Array<{ kind: string; households: number; storeys: number; ring: number; slot: number }>
  /** What the town is entitled to: the households its use keeps, and the core homes they earn. */
  kept?: number
  earnedCore?: number
}

/**
 * The town's 编制 (engine ag-town-17 on): used and cap for every facility kind, each sector (1 农林牧渔, 2 工矿制造,
 * 3 供销与公共服务, a shared cap counted once) and what each rating allows. The engine keeps every cap.
 */
export interface TownQuota {
  version: number
  kinds: Array<{ kind: string; sector: 1 | 2 | 3; used: number; cap: number }>
  sectors: Array<{ sector: 1 | 2 | 3; used: number; cap: number }>
  ratings: { industry: { level: number; heavy: number; heavyCap: number }; power: { level: number }; waterworks: { level: number; farms: number } }
}

export interface TownWords { zh: string; en: string }

export interface TownTier {
  index: number
  /** Lifetime spend in yuan at which the tier begins. */
  from: number
  settlement: TownWords
  official: TownWords
  seat: TownWords
  suffix: string
  hall: number
  rank: number
}

export interface TownEvent {
  at: string
  kind: string
  data: Record<string, unknown>
}

export interface TownSummary {
  homes: number
  residents: number
  settlers?: number
  citizens?: number
  burghers?: number
  buildings: number
  ruins: number
  hall?: number
  paused?: number
  kinds?: Record<string, number>
  /** Who runs what (engine ag-town-20 on): each domain's switch, the policy line chosen, what the player holds. */
  control?: TownControl
  /** The campaign over the town (engine ag-town-21 on, town/src/events.ts). */
  ideology?: TownIdeology
}

/** 运动 (stage 5): a wave's theme: 破四旧, 清理阶级队伍, 斗批改, 上山下乡, 农业学大寨, 抓革命促生产. */
export type TownTheme = 'fourOlds' | 'ranks' | 'struggle' | 'sentDown' | 'dazhai' | 'production'
export type TownEventKind = 'parade' | 'rally' | 'struggle' | 'posters' | 'fourOlds' | 'exchange' | 'seizure' | 'fighting' | 'sentDown' | 'team' | 'dazhai' | 'released' | 'custody'
/** 积极参加, 抓革命促生产, 保护技术骨干, 调停, 请求工宣队. */
export type TownResponse = 'join' | 'production' | 'protect' | 'mediate' | 'team'
/** The player's stance while they hold 事件: 积极, 稳妥, 保护. */
export type TownStance = 'zealous' | 'moderate' | 'protective'
/** The roles a 批斗会 names (never a name). */
export type TownRole = 'technician' | 'teacher' | 'doctor' | 'cadre' | 'household'
export type TownOutcome = 'released' | 'injured' | 'detained' | 'killed'
/** One of the campaign's events, as the journal and the town's scenes have it. */
export interface TownDayEvent {
  id: string
  kind: TownEventKind
  /** The day it was called (days since 1970-01-01, Asia/Shanghai). */
  day: number
  theme: TownTheme | null
  pending?: boolean
  response?: TownResponse
  by?: 'player' | 'official'
  roles?: TownRole[]
  outcomes?: Array<{ role: TownRole; outcome: TownOutcome }>
  deaths?: number
  injured?: number
  detained?: number
  damaged?: number
  stopped?: number
  reopened?: number
  removed?: number
  left?: number
  arrived?: number
  raid?: boolean
  averted?: boolean
  seizedBy?: string
  cost?: number
}
/** The campaign over a town: the wave today, its 热度 and 派性, the 牛棚, its losses, what waits for the player's answer. */
export interface TownIdeology {
  campaign: { theme: TownTheme | null; intensity: number }
  /** 0 → 100. */
  fervour: number
  /** −100 保守 … +100 造反. */
  alignment: number
  stance?: TownStance
  detained: number
  held: Array<{ role: TownRole; count: number; until: number }>
  losses: { deaths: number; detained: number; injured: number; left: number }
  seized?: { temperament: string; term: number }
  /** A 工宣队 stationed until this day. */
  team?: number
  improved: number
  stopped: number
  pending: Array<{ id: string; kind: TownEventKind; day: number; until: number; roles: TownRole[]; raid?: boolean }>
  today: TownDayEvent[]
}
/** A town's place in the campaign as the map shows it, in steps of five. */
export interface TownLeaning { fervour: number; alignment: number }

/**
 * The player's hand (owner, 8 December 2026: autopilot by default, the player may take over anything). Each domain is
 * run by the official (auto) or by the player (manual): 建设 building, 生产 production (pauses), 贸易 trade, 维修 repairs,
 * 方针 the policy line, 事件 events (with stage 5).
 */
export type TownDomain = 'build' | 'production' | 'trade' | 'repair' | 'policy' | 'events'
export type TownMode = 'auto' | 'manual'
export interface TownPoint { x: number; y: number }
export interface TownControl {
  switches: Record<TownDomain, TownMode>
  policy?: string
  policyAt?: { tier: number; term: number }
  /** What the player built or paused, which the official leaves as it is. */
  marks: Array<TownPoint & { what: 'built' | 'paused' }>
  /** Game minutes of the official's building and repairs kept for it while the player holds those domains. */
  held: { build: number; repair: number }
}
/** An order to the town, as the page's gestures and buttons make it (town/src/commands.ts). */
export type TownOrderEdit =
  | { type: 'building'; kind: string; cell: TownPoint; open?: boolean }
  | { type: 'homes' | 'roads' | 'pave'; cells: TownPoint[] }
  | { type: 'ground'; ground: string; cells: TownPoint[] }
  | { type: 'prop'; prop: string; cell: TownPoint }
  | { type: 'remove' | 'upgrade'; cell: TownPoint }
  | { type: 'pause'; cell: TownPoint; on: boolean }
  | { type: 'trade'; good: string; mode: 'sell' | 'buy' | 'none'; amount?: number }
  | { type: 'reserve'; amount: number }
  | { type: 'tax'; tier: 'settlers' | 'citizens'; rate: number }
export type TownOrder =
  | { edit: TownOrderEdit }
  | { switch: { domain: TownDomain; mode: TownMode } }
  | { policy: string | null }
  | { handback: TownPoint }
  | { repair: TownPoint }
  /** 事件 (stage 5): an answer to an event that waits, 平反 for the 牛棚, the player's stance (null: the official's). */
  | { respond: { event: string; choice: TownResponse } }
  | { rehabilitate: true }
  | { stance: TownStance | null }
/** Why the town refused an order: its own reasons (a good short is `short:<good>`; the public fund short, `short:fund`). */
export type TownOrderReason =
  | 'invalid' | 'hungry' | 'overQuota' | 'notEarned' | 'noRoom' | 'locked' | 'rankTooLow' | 'hallStays' | 'parkFirst'
  | 'rockUnworked' | 'notHeld' | 'notDamaged' | 'policyLocked' | 'nothingThere' | 'campaign' | 'answered' | `short:${string}`
export interface TownOrderView {
  id: string
  key: string
  kind: 'edit' | 'switch' | 'policy' | 'handback' | 'repair' | 'respond' | 'rehabilitate' | 'stance'
  command: TownOrder
  /** Queued until the town's next engine call; then applied, or refused with the town's reason. */
  state: 'queued' | 'applied' | 'refused'
  reason?: TownOrderReason
  partial?: boolean
  createdAt: string
  settledAt?: string
}

export type TownCondition = 'founding' | 'thriving' | 'recovering' | 'hungry' | 'famine' | 'ruined' | 'abandoned'

/** The granary under the upkeep law, in points (the town's own unit, earned by using AG): a town eats more the
 * bigger it is, and an unfed town shrinks to the size the customer's use can keep up. */
export interface TownProvisions {
  /** When the granary runs (or ran) empty; absent before the first day of use. */
  until?: string
  /** Days of upkeep at today's size left in the granary (0 when empty; briefly over 120 while a town rebuilds). */
  daysLeft: number
  /** Days since the granary ran empty (0 when fed). */
  famineDays: number
  /** Points of grain in store. */
  granary?: number
  /** The most it holds: 120 days of upkeep for the whole town the points have earned. */
  granaryCap?: number
  /** Points the town eats a day at today's size (hundredths for a hamlet). */
  upkeepPerDay?: number
  /** Points of grain neighbours have sent, all told. */
  aid?: number
  /** 公积金, the public fund, in points: what the granary cannot hold. The official spends it on fixes, upgrades, parks,
   * paving and aid; the granary stays food only. */
  treasury?: number
  /** Points spent from the fund over the last 30 days (building, huddles and aid). */
  spent30?: number
  /** Homes kept up ÷ homes the points have earned, 0–1 (1 before any use). */
  vitality?: number
  /** The share of the earned town the last 30 days' use keeps once settled (may pass 1; 0 before any use). */
  sustainableShare?: number
}

export interface TownProsperity {
  stage: 'starting' | 'growing' | 'established' | 'prosperous'
  contribution30: number; qualifyingWeeks: number; lifetimeWeeks: number; commitment: number; tenureDays: number
  workplaces: number | null; requiredContribution: number; requiredWeeks: number
  requiredWeekContribution: number; requiredTenure: number; requiredHomes: number; requiredResidents: number; requiredWorkplaces: number
  checks: Record<'volume' | 'continuity' | 'construction' | 'production' | 'infrastructure' | 'supply', boolean>
}
export interface Town {
  prosperity?: TownProsperity
  land?: TownLand
  /** Shipments by water and air under way or due (the 水陆空 release on). */
  journeys?: TownJourney[]
  /** The customer's recent orders to their town (stage 4). */
  commands?: TownOrderView[]
  growth?: { rule: string; builtHomes: number; earnedHomes: number; pendingHomes: number; waterworks: number; power: number; industry: number; protection: number; commitment?: number; upgradesPending?: boolean; quota?: TownQuota; earnedHouseholds?: number; metro?: TownMetro }
  enabled: boolean
  /** The town has been founded and has a save to show. */
  ready: boolean
  /** The engine still owes the town growth, famine or goods; the page polls until it catches up. */
  catchingUp: boolean
  id?: string
  name?: string
  tier?: TownTier
  next?: TownTier | null
  /** Progress through the tier, 0 → 1 (the top tier keeps counting). */
  progress: number
  /** Lifetime points: what grows the town. Never falls. */
  points: number
  /** Points earned today so far (the Asia/Shanghai day). */
  pointsToday: number
  condition?: TownCondition
  provisions: TownProvisions
  summary?: TownSummary
  version: number
  updatedAt?: string
  settledAt?: string
  picture: boolean
  journal: TownEvent[]
  /** Inkline Town's NOTICE, which every copy must carry. */
  credit: string
  /** The region's weather today and tomorrow (neighbours share it; East China's year). */
  weather?: { today: TownWeatherDay; tomorrow: TownWeatherDay }
  /** The official now in office: a temperament for the term (a new one each season and at each tier). */
  official?: { temperament: string; zh: string; en: string; term: number; since: string; until: string }
  /**
   * The customer's neighbours (up to 3), with how the two officials get on; from stage 5 their place in the campaign,
   * and whether the two have broken off (断交) or may clash (武斗).
   */
  neighbours?: Array<{ id: string; name: string; tier: number; condition: TownCondition; relation: TownRelation; leaning?: TownLeaning; severed?: boolean; hostile?: boolean }>
}

export type TownSky = 'clear' | 'cloudy' | 'rain' | 'downpour' | 'gale' | 'snow' | 'frost' | 'heat'
export interface TownWeatherDay { day: number; month: number; sky: TownSky | string; spell: 'drought' | 'flood' | null; typhoon: boolean }
export type TownRelationLevel = 'strained' | 'distant' | 'acquainted' | 'friendly' | 'twinned'
export interface TownRelation { score: number; level: TownRelationLevel | string }

export interface RegionTown {
  id: string
  name: string
  tier: number
  condition: TownCondition
  x: number
  y: number
  /** How big the town looks on the map, 1–3. Only the customer's own town carries `homes`. */
  size?: 1 | 2 | 3
  homes?: number
  mine: boolean
  /** Its place in the campaign (stage 5), in steps of five; today's events, gravest first (at most three). */
  leaning?: TownLeaning
  events?: string[]
}

export interface RegionNews {
  /** A day for news between other towns, a moment for news that involves the customer's own. */
  at: string
  kind: 'aidSent' | 'tradeSent' | string
  from: string
  to: string
  fromMine?: boolean
  toMine?: boolean
  good?: string
  /** Goods for trade; points of grain for aid (tiny: show `days`). */
  amount?: number
  /** Aid: days of the receiving town's food. */
  days?: number
  /** Barter: what came back. */
  got?: string
  gotAmount?: number
}

export interface Region {
  enabled: boolean
  size: number
  towns: RegionTown[]
  links: [string, string][]
  /** One per link, in the same order: how the two towns' officials get on. */
  relations?: Array<{ a: string; b: string; relation: TownRelation; severed?: boolean; hostile?: boolean }>
  news: RegionNews[]
}

/** The light check the sidebar makes on every page: one row read; it never makes a town or asks for a tick. */
export interface TownState {
  enabled: boolean
  /** Founded: a save exists. */
  ready: boolean
  /** Absent until founded. */
  name?: string
  tier: number
  /** `founding` until founded; absent while the feature is off. */
  condition?: TownCondition
}

export async function getTownState(): Promise<TownState> {
  const { data } = await apiClient.get<TownState>('/town/state')
  if (!data || typeof data.enabled !== 'boolean') throw new Error('Invalid town state response')
  return data
}

export async function getTown(): Promise<Town> {
  const { data } = await apiClient.get<Town>('/town')
  if (!data || typeof data.enabled !== 'boolean') throw new Error('Invalid town response')
  return {
    ...data,
    journal: Array.isArray(data.journal) ? data.journal : [],
    points: Number.isFinite(data.points) ? data.points : 0,
    pointsToday: Number.isFinite(data.pointsToday) ? data.pointsToday : 0,
    provisions: data.provisions ?? { daysLeft: 0, famineDays: 0 },
  }
}

/** The town's save file as JSON text (the server sends it gzipped; the browser unpacks it). */
export async function getTownSave(): Promise<string> {
  const { data } = await apiClient.get<string>('/town/save', { responseType: 'text', transformResponse: (raw) => raw })
  if (typeof data !== 'string' || !data.startsWith('{')) throw new Error('Invalid town save')
  return data
}

export async function getRegion(): Promise<Region> {
  const { data } = await apiClient.get<Region>('/town/region')
  if (!data || !Array.isArray(data.towns)) throw new Error('Invalid region response')
  return { ...data, links: Array.isArray(data.links) ? data.links : [], news: Array.isArray(data.news) ? data.news : [] }
}

/** Keeps a picture of the town for the dashboard card, private to its customer (JPEG, PNG or WebP, 512 KiB at most). */
export async function putTownPicture(picture: Blob): Promise<void> {
  await apiClient.put('/town/picture', picture, { headers: { 'Content-Type': picture.type || 'image/jpeg' } })
}

/** The kept picture of the town, or null before the town page has drawn one. */
export async function getTownPicture(): Promise<Blob | null> {
  try {
    const { data } = await apiClient.get<Blob>('/town/picture', { responseType: 'blob' })
    return data instanceof Blob && data.size > 0 ? data : null
  } catch {
    return null
  }
}

/** Neighbourly dealings (邻里互助): what a customer may do with the towns linked with theirs on the region map. In-game goods
 * and the public fund only (never points, balance or anything paid); neighbours are generated names and public ids only. */
export interface TownGoodAmount { good: string; amount: number }
/** Whether a dealing can be made now; if not, why (a refusal reason) and when it opens again. */
export interface TownDealingAction { can: boolean; why?: TownDealingReason; next?: string }
export type TownDealingReason =
  | 'notFounded' | 'notNeighbour' | 'notNeeded' | 'noFund' | 'full' | 'waiting' | 'noGoods' | 'theyLack'
  | 'badGood' | 'badAmount' | 'sameGood' | 'noOffer' | 'expired' | 'settled' | 'requestKey' | 'requestMismatch' | 'severed'
export interface TownDealingNeighbour {
  id: string
  name: string
  tier: number
  condition: TownCondition
  relation: TownRelation
  /** Stage 5: its place in the campaign; broken off (断交: no dealings) or hostile (they may clash). */
  leaning?: TownLeaning
  severed?: boolean
  hostile?: boolean
  /** Goods it is short of, and has plenty of: names only. */
  short: string[]
  spare: string[]
  /** Grain from the public fund: a quarter (points, days) or half (mostPoints, mostDays) a day of its upkeep. */
  aid: TownDealingAction & { points: number; days: number; mostPoints: number; mostDays: number }
  gift: TownDealingAction
  offer: TownDealingAction
}
/** An open barter: `give` is what the offering town sends, `want` what it asks; `incoming` when the reader's town was offered it. */
export interface TownOffer { id: string; incoming: boolean; with: string; withId: string; give: TownGoodAmount; want: TownGoodAmount; at: string; until: string }
export interface TownDealings {
  enabled: boolean
  ready: boolean
  /** 公积金 in points, and the goods the town can deal in (in store, less what is promised). */
  fund: number
  stock: Record<string, number>
  giftMost: number
  barterMost: number
  aidDays: [number, number]
  neighbours: TownDealingNeighbour[]
  offers: TownOffer[]
  inTransit?: Array<{ good: string; amount: number; state: 'arriving' | 'storage' | 'travelling'; arrivesAt?: string; mode?: 'cart' | 'barge' | 'ship' | 'air' }>
}

// Retain an intent's key after an uncertain network response. A retry then receives the durable
// result; a successful response or an explicit refusal ends that intent. Auth scopes keys server-side.
const pendingTownCommands = new Map<string, string>()
async function townCommand(path: string, body?: unknown): Promise<TownDealings> {
  const intent = JSON.stringify([path, body ?? null])
  const key = pendingTownCommands.get(intent) ?? crypto.randomUUID()
  pendingTownCommands.set(intent, key)
  try {
    const { data } = await apiClient.post<TownDealings>(path, body, { headers: { 'Idempotency-Key': key } })
    pendingTownCommands.delete(intent)
    return data
  } catch (error) {
    const failure = error as { status?: number; response?: { status?: number } }
    const status = failure?.status ?? failure?.response?.status
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) pendingTownCommands.delete(intent)
    throw error
  }
}

// An order keeps its key across an uncertain network failure, so a retry is the same order (the server queues a key once).
const pendingOrders = new Map<string, string>()
/** Sends an order to the customer's own town: queued, applied at the town's next engine call (POST /town/commands). */
export async function sendTownOrder(order: TownOrder): Promise<TownOrderView> {
  const intent = JSON.stringify(order)
  const key = pendingOrders.get(intent) ?? crypto.randomUUID()
  pendingOrders.set(intent, key)
  try {
    const { data } = await apiClient.post<TownOrderView>('/town/commands', { key, command: order })
    pendingOrders.delete(intent)
    return data
  } catch (error) {
    const failure = error as { status?: number; response?: { status?: number } }
    const status = failure?.status ?? failure?.response?.status
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) pendingOrders.delete(intent)
    throw error
  }
}
/** The customer's recent orders and what became of them, newest first. */
export async function getTownOrders(): Promise<TownOrderView[]> {
  const { data } = await apiClient.get<TownOrderView[]>('/town/commands')
  return data
}

export async function getDealings(): Promise<TownDealings> {
  const { data } = await apiClient.get<TownDealings>('/town/dealings')
  return data
}
export async function sendAid(to: string, days: number): Promise<TownDealings> {
  return townCommand('/town/dealings/aid', { to, days })
}
export async function sendGift(to: string, good: string, amount: number): Promise<TownDealings> {
  return townCommand('/town/dealings/gift', { to, good, amount })
}
export async function offerBarter(to: string, give: TownGoodAmount, want: TownGoodAmount): Promise<TownDealings> {
  return townCommand('/town/dealings/offers', { to, give, want })
}
export async function answerOffer(id: string, answer: 'accept' | 'decline' | 'withdraw'): Promise<TownDealings> {
  return townCommand(`/town/dealings/offers/${encodeURIComponent(id)}/${answer}`)
}

export interface AdminTownEntry {
  prosperity?: TownProsperity
  userId: number; email: string; name: string; tier: number; points: number; condition: TownCondition;
  ready: boolean; catchingUp: boolean; summary: TownSummary; updatedAt?: string;
}
export interface AdminTownPage { enabled: boolean; items: AdminTownEntry[]; total: number; page: number; pageSize: number }
export async function getAdminTowns(page = 1, search = '', signal?: AbortSignal): Promise<AdminTownPage> {
  const { data } = await apiClient.get<AdminTownPage>('/admin/town', { params: { page, search }, signal })
  return data
}
export async function getAdminTown(userId: number, signal?: AbortSignal): Promise<Town> {
  const { data } = await apiClient.get<Town>(`/admin/town/${userId}`, { signal })
  return data
}
export async function getAdminTownSave(userId: number, signal?: AbortSignal): Promise<string> {
  const { data } = await apiClient.get<string>(`/admin/town/${userId}/save`, { responseType: 'text', transformResponse: raw => raw, signal })
  if (typeof data !== 'string' || !data.startsWith('{')) throw new Error('Invalid town save')
  return data
}
