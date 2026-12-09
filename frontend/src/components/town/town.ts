/**
 * Usage Town helpers: the viewer loader, the words for journal and region lines, and the identity
 * rules (owner, 5 December: "users are visually identifiable to themselves but anonymous to each
 * other"). A town is known by its generated name and its seal (印), which say nothing about the
 * customer; only the customer's own town is marked, by the `mine` flag the server sets.
 */
import { ref } from 'vue'
import type { Region, RegionNews, RegionTown, Town, TownCondition, TownDayEvent, TownEvent, TownOrderEdit, TownRole, TownWeatherDay, TownWords } from '@/api/town'

/**
 * Whether the town is switched on, as the card or the page last read it (null until one has). The
 * sidebar shows 用量小镇 only when it is known to be on, so a server with the town off never offers it.
 */
export const townEnabled = ref<boolean | null>(null)

type Translate = (key: string, values?: Record<string, unknown>) => string

const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
/** A 0–1 share as a whole percentage. */
const share = (v: unknown): number => Math.round(Math.max(0, count(v)) * 100)
/** Points, the town's own unit (owner, 5 December: growth "more neutral and less money driven"), as whole numbers. */
export function pointsText(value: number, locale: 'zh' | 'en' = 'zh'): string {
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 0 }).format(Math.floor(Number.isFinite(value) ? Math.max(0, value) : 0))
}
/** Days of food: aid is a quarter of a day; the granary's aid total reads to a tenth. */
export function daysText(value: number, digits = 2): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(Number.isFinite(value) ? Math.max(0, value) : 0)
}

/** A name in the page's language, from the engine's two-language label. */
export function wordsIn(words: TownWords | undefined, locale: string): string {
  if (!words) return ''
  return locale.startsWith('zh') ? words.zh : words.en
}

/** The name's stem, the same for the town's whole life (青溪屯 → 青溪村: 青溪). */
export function stemOf(name: string): string {
  const chars = [...name]
  return chars.length > 2 ? chars.slice(0, -1).join('') : name
}

/** What the seal carries: the stem's characters, two at most, read top to bottom. */
export function sealChars(name: string): string[] {
  return [...stemOf(name)].slice(0, 2)
}

/** How big a town looks on the map, 1–3. The server sends `size`; older responses fall back to homes or tier. */
export function sizeOf(town: Pick<RegionTown, 'size' | 'homes' | 'tier'>): 1 | 2 | 3 {
  if (town.size === 1 || town.size === 2 || town.size === 3) return town.size
  if (typeof town.homes === 'number') return town.homes <= 15 ? 1 : town.homes <= 50 ? 2 : 3
  return town.tier <= 0 ? 1 : town.tier === 1 ? 2 : 3
}

export type TownTone = 'good' | 'warn' | 'crit' | 'neutral' | 'unknown'

/** A condition's signal: hungry is a warning, famine and ruin alerts, an abandoned town fades. */
export function conditionTone(condition: TownCondition | string | undefined): TownTone {
  switch (condition) {
    case 'hungry': return 'warn'
    case 'famine':
    case 'ruined': return 'crit'
    case 'abandoned': return 'unknown'
    default: return 'neutral'
  }
}

export function conditionIcon(condition: TownCondition | string | undefined): 'exclamationTriangle' | 'xCircle' | null {
  const tone = conditionTone(condition)
  return tone === 'warn' ? 'exclamationTriangle' : tone === 'crit' ? 'xCircle' : null
}

/** The granary's state: fed for more than a week, about to run out, or empty. */
export function provisionsTone(town: Pick<Town, 'provisions'>): TownTone {
  if (town.provisions.famineDays > 0) return 'crit'
  if (town.provisions.daysLeft <= 0) return 'unknown'
  return town.provisions.daysLeft <= 7 ? 'warn' : 'good'
}

/** The share of the earned town still kept up, as a reading: full and fed is good, rebuilding stays ink, and the
 * starving conditions take their signals (their chip says which). */
export function vitalityTone(town: Pick<Town, 'condition'>): TownTone {
  const tone = conditionTone(town.condition)
  if (tone !== 'neutral') return tone
  return town.condition === 'thriving' ? 'good' : 'neutral'
}

/** Whether the last 30 days' spending can keep the whole town: a warning when it cannot (the town will shrink to fit). */
export function sustainTone(share: number | undefined): TownTone | null {
  if (share === undefined || !Number.isFinite(share)) return null
  return share >= 1 ? 'neutral' : 'warn'
}

/** Points still to earn before the next tier (0 at the top). */
export function pointsToNext(points: number, nextFrom: number | undefined | null): number {
  if (nextFrom === undefined || nextFrom === null) return 0
  return Math.max(0, Math.ceil(nextFrom - points))
}

/**
 * One journal line (镇志) in the page's language. The engine and the region report events as data;
 * the page words them. Returns null for events the page does not show.
 */
export function journalLine(event: TownEvent, t: Translate): string | null {
  const d = event.data ?? {}
  const kind = (id: unknown) => t(`town.kinds.${text(id) || 'unknown'}`)
  const good = (id: unknown) => t(`town.goods.${text(id) || 'unknown'}`)
  switch (event.kind) {
    case 'founded': return t('town.journal.founded', { name: text(d.name) })
    case 'tierUp': return t('town.journal.tierUp', { name: text(d.name), tier: t(`town.tiers.${count(d.tier)}.settlement`), official: t(`town.tiers.${count(d.tier)}.official`) })
    case 'seatRaised': return t('town.journal.seatRaised', { seat: t(`town.seats.${count(d.level)}`) })
    case 'built': return t('town.journal.built', { building: kind(d.building), count: count(d.count) })
    case 'homes':
      return count(d.delta) > 0
        ? t('town.journal.homesUp', { delta: count(d.delta), total: count(d.total) })
        : t('town.journal.homesDown', { delta: -count(d.delta), total: count(d.total) })
    case 'residents':
      return count(d.delta) > 0
        ? t('town.journal.residentsUp', { delta: count(d.delta), total: count(d.total) })
        : t('town.journal.residentsDown', { delta: -count(d.delta), total: count(d.total) })
    case 'ruined': return t('town.journal.ruined', { count: count(d.count) })
    case 'cleared': return t('town.journal.cleared', { count: count(d.count) })
    case 'famineBegan': return t('town.journal.famineBegan')
    case 'recovered': return t('town.journal.recovered')
    case 'relief': return t('town.journal.relief')
    case 'abandoned': return t('town.journal.abandoned')
    case 'tended': return tendedLine(d, t)
    case 'overQuota': return overQuotaLine(d, t)
    case 'disaster': return disasterLine(d, t)
    case 'termBegan': return t('town.journal.termBegan', { official: t(`town.tiers.${Math.max(0, Math.min(11, count(d.tier)))}.official`), phrase: temperWords(d.temperament, t, text(d.zh)).phrase })
    case 'barter': {
      const gave = (d.gave ?? {}) as Record<string, unknown>, got = (d.got ?? {}) as Record<string, unknown>
      return t(d.pending === true ? 'town.journal.barterDispatched' : d.chosen === true ? 'town.journal.barterChosen' : 'town.journal.barter', { with: text(d.with), gave: good(gave.good), gaveAmount: count(gave.amount), got: good(got.good), gotAmount: count(got.amount) })
    }
    // A barter offered between neighbours' customers (see TownDealings): made, received, declined or withdrawn.
    case 'offerMade':
    case 'offerReceived': {
      const give = (d.give ?? {}) as Record<string, unknown>, want = (d.want ?? {}) as Record<string, unknown>
      return t(`town.journal.${event.kind}`, { with: text(d.with), give: good(give.good), giveAmount: count(give.amount), want: good(want.good), wantAmount: count(want.amount) })
    }
    case 'offerDeclined': return t('town.journal.offerDeclined', { with: text(d.with) })
    case 'offerWithdrawn': return t('town.journal.offerWithdrawn', { with: text(d.with) })
    case 'reliefSent': return t('town.journal.reliefSent', { to: text(d.to), good: good(d.good), amount: count(d.amount) })
    case 'reliefReceived': return t(d.pending === true ? 'town.journal.goodsDispatched' : 'town.journal.reliefReceived', { from: text(d.from), good: good(d.good), amount: count(d.amount) })
    case 'relationChanged': return t('town.journal.relationChanged', { with: text(d.with), level: t(`town.relation.levels.${text(d.level) || 'distant'}`), reason: t(`town.relation.reasons.${text(d.reason) || 'barter'}`) })
    case 'shrank':
      return count(d.buildings) > 0
        ? t('town.journal.shrankBuildings', { homes: count(d.homes), buildings: count(d.buildings), total: count(d.total), pct: share(d.vitality) })
        : t('town.journal.shrank', { homes: count(d.homes), total: count(d.total), pct: share(d.vitality) })
    case 'regrew': return t('town.journal.regrew', { homes: count(d.homes), total: count(d.total), pct: share(d.vitality) })
    case 'goods':
      return count(d.delta) > 0
        ? t('town.journal.goodsIn', { good: good(d.good), amount: count(d.delta) })
        : t('town.journal.goodsOut', { good: good(d.good), amount: -count(d.delta) })
    // Aid carries points (tiny) and days of the receiving town's food: the days are what reads.
    case 'aidSent': return t(d.chosen === true ? 'town.journal.aidSentChosen' : 'town.journal.aidSent', { to: text(d.to), days: daysText(count(d.days)) })
    case 'aidReceived': return t('town.journal.aidReceived', { from: text(d.from), days: daysText(count(d.days)) })
    case 'tradeSent': return t(d.chosen === true ? 'town.journal.tradeSentChosen' : 'town.journal.tradeSent', { to: text(d.to), good: good(d.good), amount: count(d.amount) })
    case 'tradeReceived': return t(d.pending === true ? 'town.journal.goodsDispatched' : 'town.journal.tradeReceived', { from: text(d.from), good: good(d.good), amount: count(d.amount) })
    // 运动 (stage 5): one of the campaign's events, in neutral words.
    case 'campaign': return d.event && typeof d.event === 'object' ? campaignLine(d.event as TownDayEvent, t) : null
    default: return null
  }
}

/** A calendar day (days since 1970-01-01, Asia/Shanghai) as a month and day: 「12月20日」, "20 Dec". */
export function dayText(day: number, t: Translate): string {
  const d = new Date(Math.trunc(count(day)) * 86_400_000)
  return t('town.campaign.date', { month: d.getUTCMonth() + 1, day: d.getUTCDate(), monthName: t(`town.campaign.months.${d.getUTCMonth()}`) })
}

/** The people a 批斗会 named, by role, counted: 「技术员 2、医生」, "2 technicians, a doctor". */
export function rolesText(roles: ReadonlyArray<TownRole>, t: Translate): string {
  const counts = new Map<TownRole, number>()
  for (const r of roles) counts.set(r, (counts.get(r) ?? 0) + 1)
  return [...counts].map(([r, n]) => (n === 1 ? t(`town.campaign.roles.${r}`) : t(`town.campaign.rolesMany.${r}`, { count: n }))).join(t('town.journal.listJoin'))
}

/**
 * One of the campaign's events in neutral words (town/src/events.ts): what happened, who answered and how, and what it
 * cost the town in people, works and buildings. Never a slogan; casualties are stated plainly.
 */
export function campaignLine(e: TownDayEvent, t: Translate): string {
  const n = (v: unknown) => Math.max(0, Math.round(count(v)))
  const answer = e.response ? t(e.by === 'player' ? 'town.campaign.lines.byPlayer' : 'town.campaign.lines.byOfficial', { response: t(`town.campaign.responses.${e.response}`) }) : ''
  const harm = () => {
    const parts: string[] = []
    if (n(e.deaths)) parts.push(t('town.campaign.lines.deaths', { count: n(e.deaths) }))
    if (n(e.detained)) parts.push(t('town.campaign.lines.detained', { count: n(e.detained) }))
    if (n(e.injured)) parts.push(t('town.campaign.lines.injured', { count: n(e.injured) }))
    if (n(e.damaged)) parts.push(t('town.campaign.lines.damaged', { count: n(e.damaged) }))
    if (n(e.stopped)) parts.push(t('town.campaign.lines.stopped', { count: n(e.stopped) }))
    return parts.length ? parts.join(t('town.journal.listJoin')) : t('town.campaign.lines.noHarm')
  }
  switch (e.kind) {
    case 'parade': return t('town.campaign.lines.parade', { count: n(e.stopped) })
    case 'rally': return t('town.campaign.lines.rally', { count: n(e.stopped) })
    case 'posters': return t('town.campaign.lines.posters')
    case 'fourOlds': return n(e.removed) ? t('town.campaign.lines.fourOlds', { count: n(e.removed) }) : t('town.campaign.lines.fourOldsNone')
    case 'exchange': return t('town.campaign.lines.exchange', { count: n(e.arrived) })
    case 'sentDown': return n(e.left) ? t('town.campaign.lines.sentDownLeft', { count: n(e.left) }) : t('town.campaign.lines.sentDownArrived', { count: n(e.arrived) })
    case 'team': return t('town.campaign.lines.team', { count: n(e.reopened) })
    case 'dazhai': return t('town.campaign.lines.dazhai')
    case 'released': return e.by === 'player' ? t('town.campaign.lines.rehabilitated', { count: n(e.arrived), points: n(e.cost) }) : t('town.campaign.lines.released', { count: n(e.arrived) })
    case 'custody': return t('town.campaign.lines.custody', { count: n(e.deaths) })
    case 'struggle':
      if (e.pending) return t('town.campaign.lines.struggleCalled', { roles: rolesText(e.roles ?? [], t) })
      return t('town.campaign.lines.struggle', { roles: rolesText(e.roles ?? [], t), answer, harm: harm() }) +
        (e.seizedBy ? t('town.campaign.lines.hallFell', { phrase: temperWords(e.seizedBy, t).phrase }) : '')
    case 'fighting':
      if (e.pending) return t(e.raid ? 'town.campaign.lines.raidCalled' : 'town.campaign.lines.fightingCalled')
      return t(e.raid ? 'town.campaign.lines.raid' : 'town.campaign.lines.fighting', { answer, harm: harm() })
    case 'seizure':
      if (e.pending) return t('town.campaign.lines.seizureCalled')
      return e.averted ? t('town.campaign.lines.seizureAverted', { answer }) : t('town.campaign.lines.seized', { answer, phrase: temperWords(e.seizedBy, t).phrase })
  }
  return ''
}

/** Facilities closed for standing over the town's 编制, by kind: 「裁撤超编设施 17 处：磨坊 4、面包房 5…」. */
function overQuotaLine(d: Record<string, unknown>, t: Translate): string {
  const closed = Object.entries((d.closed ?? {}) as Record<string, unknown>).filter(([, n]) => count(n) > 0)
  const list = closed.map(([kind, n]) => t('town.journal.overQuotaKind', { building: t(`town.kinds.${kind}`), count: count(n) })).join(t('town.journal.listJoin'))
  return t('town.journal.overQuota', { total: count(d.total), list })
}

/** A huddle item (碰头会), as the engine reports it: one per building it looked at. */
interface TendedItem { building?: unknown; problem?: unknown; action?: unknown; good?: unknown; fixed?: unknown; slip?: unknown }
const HUDDLE_ACTIONS = ['reopen', 'buy', 'sell', 'merge', 'close', 'upgrade', 'repair'] as const
/** How many actions a huddle line names before it says "and N more". */
const HUDDLE_SHOWN = 4

/** Points drawn or kept: hundredths for a hamlet, whole numbers for a town. */
export function pointsAmount(value: number): string {
  const v = Number.isFinite(value) ? Math.max(0, value) : 0
  const style = v < 1 ? { maximumSignificantDigits: 2 } : v < 10 ? { maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }
  return new Intl.NumberFormat('en-US', style).format(v)
}

/**
 * One line per huddle (碰头会): what the official did, grouped by action, building and good ("卖出 4 处农场的小麦"), the
 * points it drew, and how many places are left waiting (crops growing, a mine worked out). It never promises that every
 * marker is gone: some are natural waits.
 */
function tendedLine(d: Record<string, unknown>, t: Translate): string {
  const items = (Array.isArray(d.items) ? d.items : []) as TendedItem[]
  // English building and goods names are capitalised in their lists; mid-sentence they read lower case.
  const word = (value: string) => (/^[\x20-\x7e]+$/.test(value) ? value.toLowerCase() : value)
  const groups: Array<{ action: string; building: string; good: string; count: number }> = []
  let waiting = 0
  // A slip is a remedy that went wrong (forgot, bought the wrong thing, sold what another workshop needs, stopped the
  // wrong building); the line counts them.
  const slips = items.filter((item) => text(item.slip)).length
  for (const item of items) {
    // Only `wait` is waiting. An action the page has no words for yet (the engine may add one, e.g. moving a worked-out
    // pit) still counts as done, worded "处理…" / "handled …".
    const known = text(item.action)
    if (known === 'wait' || !known) {
      waiting += 1
      continue
    }
    const action = (HUDDLE_ACTIONS as readonly string[]).includes(known) ? known : 'other'
    const building = text(item.building) || 'unknown'
    const good = text(item.good)
    const same = groups.find((group) => group.action === action && group.building === building && group.good === good)
    if (same) same.count += 1
    else groups.push({ action, building, good, count: 1 })
  }
  const done = groups.slice(0, HUDDLE_SHOWN).map((group) => t(`town.tended.${group.action}`, {
    building: word(t(`town.kinds.${group.building}`)),
    good: word(t(`town.goods.${group.good || 'unknown'}`)),
    times: group.count > 1 ? t('town.tended.times', { count: group.count }) : '',
  }))
  if (groups.length > HUDDLE_SHOWN) done[done.length - 1] += t('town.tended.more', { count: groups.length, rest: groups.length - HUDDLE_SHOWN })
  if (count(d.parks) > 0) done.push(t('town.tended.parks', { count: count(d.parks) }))
  if (count(d.paving) > 0) done.push(t('town.tended.paving', { count: count(d.paving) }))
  if (count(d.risen) > 0) done.push(t('town.tended.risen', { count: count(d.risen) }))
  if (count(d.rebuilt) > 0) done.push(t('town.tended.rebuilt', { count: count(d.rebuilt) }))
  const unit = t('town.unit')
  const tail = (waiting > 0 ? t('town.tended.waiting', { waiting }) : '')
    + (count(d.missed) > 0 ? t('town.tended.missed', { missed: count(d.missed) }) : '')
    + (slips > 0 ? t('town.tended.slips', { count: slips }) : '')
  if (!done.length) return t('town.tended.onlyWaiting', { waiting }) + (count(d.missed) > 0 ? t('town.tended.missed', { missed: count(d.missed) }) : '') + t('town.tended.end')
  return t('town.tended.head', { actions: done.join(t('town.tended.joiner')), points: pointsAmount(count(d.points)), unit }) + tail + t('town.tended.end')
}

/** Weather and the official (phase 0 of the engine's town life). Words only; the engine decides what happens. */
const DISASTERS = ['fire', 'storm', 'flood', 'frost', 'pests'] as const
/** A disaster named plainly (火情, 台风, 风灾…), never as 自然灾害; it never touches food, and lost crops are replanted. */
function disasterLine(d: Record<string, unknown>, t: Translate): string {
  const kind = text(d.disaster)
  const event = kind === 'storm' && d.typhoon === true ? 'typhoon' : (DISASTERS as readonly string[]).includes(kind) ? kind : 'other'
  const losses = [
    count(d.lost) > 0 ? t('town.disaster.lost', { count: count(d.lost) }) : '',
    count(d.damaged) > 0 ? t('town.disaster.damaged', { count: count(d.damaged) }) : '',
    count(d.crops) > 0 ? t('town.disaster.crops', { count: count(d.crops) }) : '',
  ].filter(Boolean)
  return t('town.disaster.line', { event: t(`town.disaster.events.${event}`), losses: losses.length ? losses.join(t('town.disaster.joiner')) : t('town.disaster.none') })
    + (d.prepared === true ? t('town.disaster.prepared') : '') + t('town.disaster.end')
}

/** The temperament's words: a short label for "村书记（精明）", and a phrase for "是个精明人". */
export function temperWords(id: unknown, t: Translate, fallback?: string): { label: string; phrase: string } {
  const key = text(id)
  const label = t(`town.temper.${key}.label`)
  if (!key || label === `town.temper.${key}.label`) return { label: fallback || '', phrase: fallback || '' }
  return { label, phrase: t(`town.temper.${key}.phrase`) }
}

/** A part of a region line: a town (the customer's own is marked) or the words between. */
export interface NewsPart { text: string; town?: boolean; mine?: boolean }

/**
 * One line of region news, in parts so the customer's own town can be set apart ("你的白桥村").
 * Which side is theirs comes from the server's `fromMine`/`toMine` flags. Only a server too old to
 * send them falls back to the name of the customer's own town (names are unique in a region).
 */
export function newsParts(news: RegionNews, t: Translate, mineName?: string): NewsPart[] {
  const fromMine = news.fromMine ?? (mineName !== undefined && news.from === mineName)
  const toMine = news.toMine ?? (mineName !== undefined && news.to === mineName)
  const template = news.kind === 'tradeSent' || news.kind === 'reliefSent' || news.kind === 'barter' ? `town.region.${news.kind}` : 'town.region.aidSent'
  const from = fromMine ? t('town.region.yoursName', { name: news.from }) : news.from
  const to = toMine ? t('town.region.yoursName', { name: news.to }) : news.to
  const marker = '\u0000'
  // Trade, help and barter count goods; aid reads as days of the receiving town's food.
  const amount = news.kind === 'tradeSent' || news.kind === 'reliefSent' || news.kind === 'barter' ? count(news.amount) : daysText(count(news.days))
  const line = t(template, { from: `${marker}F${marker}`, to: `${marker}T${marker}`, good: t(`town.goods.${news.good || 'unknown'}`), amount, got: t(`town.goods.${news.got || 'unknown'}`), gotAmount: count(news.gotAmount) })
  return line.split(marker).filter((piece) => piece !== '').map((piece) => {
    if (piece === 'F') return { text: from, town: true, mine: fromMine }
    if (piece === 'T') return { text: to, town: true, mine: toMine }
    return { text: piece }
  })
}

/** The towns a town deals with: its links on the shared map. */
export function neighbourIds(region: Pick<Region, 'links'>, id: string | undefined): Set<string> {
  const ids = new Set<string>()
  if (!id) return ids
  for (const [a, b] of region.links) {
    if (a === id) ids.add(b)
    else if (b === id) ids.add(a)
  }
  return ids
}

/** The viewer's model tones, as numbers (0xrrggbb). */
export interface TownPalette {
  ink: number; plate: number; roof: number; left: number; right: number; glass: number
  land: number; landFrost: number; sea: number; seaFrost: number
}

const hex = (value: string, fallback: number): number => {
  const match = /^#?([0-9a-f]{6})$/i.exec(value.trim())
  return match ? Number.parseInt(match[1], 16) : fallback
}

/**
 * The town drawn in AG's colours on a light page (owner, 5 December: the town's look is redesigned with the design
 * session): paper for the land, ink for the line, the paper's greys for walls and plates, and the Showa accents'
 * tints for roofs, glass and water. Models are cached per page, so this is read once, at mount.
 */
export function townPalette(root: Element = document.documentElement): TownPalette {
  const css = getComputedStyle(root)
  const token = (name: string) => css.getPropertyValue(name)
  return {
    ink: hex(token('--ag-ink'), 0x000000),
    plate: hex(token('--ag-paper-2'), 0xf5f5f5),
    land: hex(token('--ag-paper'), 0xffffff),
    landFrost: hex(token('--ag-paper-2'), 0xf5f5f5),
    left: hex(token('--ag-paper'), 0xffffff),
    right: 0xebebeb,
    roof: 0xfef4e8,
    glass: 0xedeaf2,
    sea: 0xe5f3f2,
    seaFrost: 0xebebeb,
  }
}

/**
 * How the town is drawn on this page. Light: AG's paper and ink. Dark: the viewer's own dusk, with no palette of
 * ours. AG's black paper had made the walls the colour of the ground (owner, 5 December: dark mode was "too hard
 * to see with naked eye"); at dusk the island is a dark grey card on the black page, the walls and roofs step
 * lighter than the ground (2.2:1 to 4.7:1), and the windows are lit.
 */
export function townLook(root: Element = document.documentElement): { theme: 'light' | 'dark'; palette?: TownPalette } {
  return root.classList.contains('dark') ? { theme: 'dark' } : { theme: 'light', palette: townPalette(root) }
}

/* Names on the region map. Labels are caption text (12px; a CJK character a full em, Latin about 0.62 em) with
   4px of padding each side, on a 19px line, set 3px off their seal. */
export type LabelPlace = 'below' | 'above' | 'right' | 'left'
export interface LabelRequest { id: string; cx: number; cy: number; seal: number; mine: boolean; text: string }
export interface SealSpot { id: string; cx: number; cy: number; seal: number }
/** `left`/`top`: the anchor in percent of the board; `.ag-region-label[data-place]` hangs the name off it. */
export interface PlacedLabel { id: string; text: string; place: LabelPlace; left: number; top: number }

const LABEL_FONT = 12
const LABEL_LINE = 19
const LABEL_PAD = 4
const LABEL_GAP = 3
/** Before the board is measured (and in tests): a typical board width. */
const LABEL_BOARD = 480

export interface LabelMetrics { width: number; height: number }
export type MeasureLabel = (text: string) => LabelMetrics | null

export function labelWidth(text: string, measure?: MeasureLabel): number {
  const actual = measure?.(text)
  if (actual) return actual.width
  let width = 0
  for (const ch of text) width += /[⺀-鿿豈-﫿＀-￯]/.test(ch) ? LABEL_FONT : LABEL_FONT * 0.62
  return width + LABEL_PAD * 2
}

interface Box { x: number; y: number; w: number; h: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Moves seals apart until every pair stands `gap` cells clear, edge to edge, inside the field (owner, 6 December:
 * the county map "糊成一团" where towns sat a cell or two apart). The engine's positions are kept as the starting
 * layout, so the county keeps its shape; only crowded seals move, and each by the least it takes. Deterministic:
 * the same region always draws the same map.
 */
export function spreadTowns<T extends SealSpot>(seals: T[], size: number, gap: number, rounds = 160): T[] {
  const at = seals.map((seal) => ({ x: seal.cx, y: seal.cy }))
  const keepInside = (i: number) => {
    const half = seals[i].seal / 2 + 0.5
    at[i].x = Math.min(size - half, Math.max(half, at[i].x))
    at[i].y = Math.min(size - half, Math.max(half, at[i].y))
  }
  for (let round = 0; round < rounds; round++) {
    let moved = false
    for (let i = 0; i < seals.length; i++) {
      for (let j = i + 1; j < seals.length; j++) {
        const need = (seals[i].seal + seals[j].seal) / 2 + gap
        let dx = at[j].x - at[i].x
        let dy = at[j].y - at[i].y
        let distance = Math.hypot(dx, dy)
        if (distance >= need) continue
        if (distance < 1e-6) {
          // Two towns on one spot: part them along a direction fixed by their order, never at random.
          const angle = ((i * 7 + j * 13) % 360) * (Math.PI / 180)
          dx = Math.cos(angle)
          dy = Math.sin(angle)
          distance = 1
        }
        const push = (need - distance) / 2 / distance
        at[i].x -= dx * push
        at[i].y -= dy * push
        at[j].x += dx * push
        at[j].y += dy * push
        keepInside(i)
        keepInside(j)
        moved = true
      }
    }
    if (!moved) break
  }
  return seals.map((seal, i) => ({ ...seal, cx: at[i].x, cy: at[i].y }))
}

/** Places names on a square board `boardWidth` pixels wide showing `size` cells: the customer's own first, then
 * the others nearest to it. Each takes the first side (below, above, right, left) that stays on the board and
 * covers no other seal, mark or name; at the board's edge a name may slide along the edge to stay whole (above and
 * below sideways, right and left up or down). The customer's own name always shows: with no clear side, it takes the
 * side that covers least. Any other name with no room is left out. A seal spot whose id is `<town id>:<mark>` (a
 * town's signal) is avoided by every name, the town's own included. */
export function placeLabels(requests: LabelRequest[], seals: SealSpot[], size: number, boardWidth: number, measure?: MeasureLabel): PlacedLabel[] {
  const width = boardWidth > 0 ? boardWidth : LABEL_BOARD
  const cell = width / Math.max(1, size)
  const sealBoxes = seals.map((seal) => ({ id: seal.id, box: { x: (seal.cx - seal.seal / 2) * cell, y: (seal.cy - seal.seal / 2) * cell, w: seal.seal * cell, h: seal.seal * cell } }))
  const inside = (box: Box) => box.x >= 0 && box.y >= 0 && box.x + box.w <= width && box.y + box.h <= width
  const mine = requests.find((request) => request.mine)
  const away = (request: LabelRequest) => (mine ? Math.hypot(request.cx - mine.cx, request.cy - mine.cy) : 0)
  const order = [...requests].sort((a, b) => Number(b.mine) - Number(a.mine) || away(a) - away(b))
  const taken: Box[] = []
  const placed: PlacedLabel[] = []
  for (const label of order) {
    const w = labelWidth(label.text, measure)
    const h = measure?.(label.text)?.height ?? LABEL_LINE
    const x = label.cx * cell
    const y = label.cy * cell
    const half = (label.seal * cell) / 2
    const sides: LabelSpot[] = [
      { place: 'below', box: { x: x - w / 2, y: y + half + LABEL_GAP, w, h }, at: [x, y + half + LABEL_GAP] },
      { place: 'above', box: { x: x - w / 2, y: y - half - LABEL_GAP - h, w, h }, at: [x, y - half - LABEL_GAP] },
      { place: 'right', box: { x: x + half + LABEL_GAP, y: y - h / 2, w, h }, at: [x + half + LABEL_GAP, y] },
      { place: 'left', box: { x: x - half - LABEL_GAP - w, y: y - h / 2, w, h }, at: [x - half - LABEL_GAP, y] },
    ]
    const slid = sides.map((side) => slideInside(side, width)).filter((side, index) => side.box.x !== sides[index]!.box.x || side.box.y !== sides[index]!.box.y)
    const candidates = [...sides, ...slid]
    const others = sealBoxes.filter((seal) => seal.id !== label.id).map((seal) => seal.box)
    const clear = (box: Box) => !taken.some((other) => overlaps(box, other)) && !others.some((other) => overlaps(box, other))
    let side = candidates.find((candidate) => inside(candidate.box) && clear(candidate.box))
    if (!side && label.mine) {
      const covered = (box: Box) => [...taken, ...others].reduce((sum, other) => sum + overlapArea(box, other), 0)
      side = candidates.filter((candidate) => inside(candidate.box)).reduce<LabelSpot | undefined>((best, candidate) => (!best || covered(candidate.box) < covered(best.box) ? candidate : best), undefined)
      if (!side) {
        const bx = Math.min(Math.max(x - w / 2, 0), width - w)
        const by = Math.min(Math.max(y + half + LABEL_GAP, 0), width - h)
        side = { place: 'below', box: { x: bx, y: by, w, h }, at: [bx + w / 2, by] }
      }
    }
    if (!side) continue
    taken.push(side.box)
    placed.push({ id: label.id, text: label.text, place: side.place, left: (side.at[0] / width) * 100, top: (side.at[1] / width) * 100 })
  }
  return placed
}

interface LabelSpot { place: LabelPlace; box: Box; at: [number, number] }
const overlapArea = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
/** A name pushed back onto the board along the edge it crossed: still beside its mark, now whole. */
function slideInside(side: LabelSpot, width: number): LabelSpot {
  const { box } = side
  if (side.place === 'below' || side.place === 'above') {
    const x = Math.min(Math.max(box.x, 0), Math.max(0, width - box.w))
    return { ...side, box: { ...box, x }, at: [x + box.w / 2, side.at[1]] }
  }
  const y = Math.min(Math.max(box.y, 0), Math.max(0, width - box.h))
  return { ...side, box: { ...box, y }, at: [side.at[0], y + box.h / 2] }
}

/** Boxes a name or mark would take on the board, in board pixels, from its anchor and side (as `.ag-region-label`
 * hangs it), so marks placed later can keep clear of it. */
export function labelBox(label: Pick<PlacedLabel, 'text' | 'place' | 'left' | 'top'>, boardWidth: number, measure?: MeasureLabel): Box {
  const w = labelWidth(label.text, measure)
  const h = measure?.(label.text)?.height ?? LABEL_LINE
  const x = (label.left / 100) * boardWidth
  const y = (label.top / 100) * boardWidth
  if (label.place === 'below') return { x: x - w / 2, y, w, h }
  if (label.place === 'above') return { x: x - w / 2, y: y - h, w, h }
  if (label.place === 'right') return { x, y: y - h / 2, w, h }
  return { x: x - w, y: y - h / 2, w, h }
}
export { overlaps as boxesOverlap }
export type { Box as LabelBox }

/** The camera as the stage's controls show it. Zoom is a factor: 1 is the viewer's own scale. */
export interface TownCamera {
  zoom: number
  minZoom: number
  maxZoom: number
}

/** A tapped building, home, ruin or green as the viewer reads it (town/src/inspect.ts): plain numbers and ids; the page words them. */
export type TownSector = 1 | 2 | 3
export interface TownGoodCount { good: string; amount: number }
interface TownKeeping {
  condition: number; fire: number; health: number; order: number; burning: boolean
  /** Its corner cell (for orders), whether it is stopped, and what the player holds of it (engine ag-town-20 on). */
  cell?: { x: number; y: number }
  paused?: boolean
  held?: 'built' | 'paused'
}
export interface TownSiteRead { share: number; owed: TownGoodCount[]; rising: boolean }
export interface TownBuildingInspection extends TownKeeping {
  environment?: { day: number; water: number; rate: number; reason: 'clear' | 'waterlogged' | 'flooded' | 'recovering' | 'noPower' | 'noFuel' | 'noTools' | 'unconnected' | 'noDrainage'; pumpLevel: number; powered: boolean; fuel?: boolean; fuelUsed?: number; toolsUsed?: number; tools: boolean; pumping: boolean }
  type: 'building'
  id: number
  kind: string
  sector: TownSector
  level: number
  hall: boolean
  status: string
  /** It can be upgraded now (engine ag-town-20 on). */
  upgradable?: boolean
  /** Stopped by the campaign (engine ag-town-21 on): which event stopped it and the day it reopens. */
  campaign?: { why: string; until: number }
  staff: { needed: number; assigned: number } | null
  makes: { input: string | null; inputs: number; output: string; batch: number; seconds: number; progress: number; made: number } | null
  serves: string | null
  stock: TownGoodCount[]
  cap: number | null
  carriers: number
  site: TownSiteRead | null
}
export interface TownHomeInspection extends TownKeeping {
  type: 'home'
  id: number
  tier: 1 | 2 | 3
  residents: number
  crew: 'settlers' | 'citizens'
  needs: Array<{ need: string; met: boolean; left: number }>
  sick: boolean
  site: TownSiteRead | null
}
export type TownInspection =
  | TownBuildingInspection
  | TownHomeInspection
  | { type: 'ruin'; id: number; cause: string; cell?: { x: number; y: number } }
  | { type: 'park'; id: number; ground: string; prop: string; cell?: { x: number; y: number } }

/** 施工: a tool in hand for the map's gestures. */
export type TownTool =
  | { tool: 'place'; kind: string }
  | { tool: 'home' | 'road' | 'pave' | 'bulldoze' }
  | { tool: 'ground'; ground: 'lawn' | 'flowers' | 'path' | 'square' }
  | { tool: 'prop'; prop: 'lamp' | 'fountain' | 'statue' }
/** A kind the player may build: its size, cost and what unlocks it. */
export interface TownPaletteKind { kind: string; size: number; coins: number; materials: Record<string, number>; unlock: { residents: number; citizens: number }; locked: boolean }
/** The town's trade line: tax rates (per cent of the usual), the reserve it keeps, what it sells and buys. */
export interface TownTradeLine { settlers: number; citizens: number; reserve: number; sells: string[]; buys: string[] }

/** The whole town's figures as the viewer counts them (town/src/inspect.ts `ledger`). */
export interface TownLedger {
  homes: number
  people: { settlers: number; citizens: number; burghers: number; total: number }
  labour: { jobs: number; employed: number }
  needs: Array<{ need: string; met: number; of: number }>
  larder: { stored: number; eaten: number; rotted: number }
  stores: TownGoodCount[]
  spirit: number
  sectors: Record<TownSector, number>
  works: Record<string, number>
  sites: number
  sick: number
  burning: number
  fields: number
  parks: number
  ruins: number
}

/** The town's policy line (大方针) and the works it has planned on open land, as the viewer names them. */
export interface TownPolicyLine {
  id: string
  zh: string
  en: string
  works: Array<{ kind: string; zh: string; en: string; sector: TownSector }>
  /** The line's works still to come, each with the rating and level it waits for (ag-town-17 viewers on). */
  waiting?: Array<{ kind: string; zh: string; en: string; sector: TownSector; needs?: { slot: 'industry' | 'power' | 'waterworks' | 'farming' | 'services'; level: number } }>
}

/** The town's spirit (干劲, -100 to 100) in a word. */
export function spiritWord(spirit: number): 'high' | 'steady' | 'low' | 'slack' {
  if (spirit >= 50) return 'high'
  if (spirit >= 10) return 'steady'
  if (spirit >= -30) return 'low'
  return 'slack'
}

/** Why a dealing was refused, in the page's words; `when` formats the time it opens again. */
export function dealingWhy(error: unknown, t: Translate, when: (at: string) => string): string {
  const e = (error ?? {}) as { reason?: unknown; metadata?: Record<string, unknown> }
  const reason = typeof e.reason === 'string' ? e.reason : ''
  const known = ['notFounded', 'notNeighbour', 'notNeeded', 'noFund', 'full', 'waiting', 'noGoods', 'theyLack', 'badGood', 'badAmount', 'sameGood', 'noOffer', 'expired', 'settled', 'requestKey', 'requestMismatch', 'worldPreparing', 'routeClosed']
  if (reason === 'waiting' && typeof e.metadata?.next === 'string') return t('town.dealings.why.waitingUntil', { when: when(e.metadata.next) })
  return t(`town.dealings.why.${known.includes(reason) ? reason : 'unknown'}`)
}

/** What the viewer hands back (contract: docs/fork/USAGE-TOWN-API.md, the town engine's). */
export interface TownViewer {
  /** 施工: a tool in hand (null: back to looking); what the gestures make reaches `onEdit` as an order. */
  setTool?(tool: TownTool | null): void
  /** Orders sent and not yet answered, drawn as ghosts. */
  setPending?(orders: ReadonlyArray<TownOrderEdit>): void
  palette?(): ReadonlyArray<TownPaletteKind>
  trade?(): TownTradeLine | null
  setSave(save: string): void
  setSpeed(speed: number): void
  /** Frames the whole town in the stage. */
  overview(): void
  zoomIn(): void
  zoomOut(): void
  /** A quarter turn: 1 clockwise, -1 the other way. */
  turn(direction: 1 | -1): void
  camera(): TownCamera
  /** The day's weather on the stage (rain, snow, frost, haze); never in `picture()`. Null clears it. */
  setWeather?(day: TownWeatherDay | null): void
  /** `frame`: 'camera' (as the visitor sees it, the default) or 'overview' (the whole town, camera left as it was). */
  picture(width: number, height: number, type?: 'image/jpeg' | 'image/png', quality?: number, frame?: 'camera' | 'overview'): Promise<Blob>
  /** The whole town's figures now (viewers before the dealings release lack it). */
  ledger?(): TownLedger
  /** The policy line and its planned works. */
  policy?(): TownPolicyLine
  /** Picks a building or home by id, or lets go (null). */
  select?(id: number | null): void
  /** The town's shipments by water and air, played at their real times (viewers before the 水陆空 release lack it). */
  setJourneys?(journeys: ReadonlyArray<TownViewerJourney>): void
  /** Plays a shipment's departure or arrival from a few seconds from now; false when the town has no craft for it. */
  replayJourney?(id: string, part: 'departure' | 'arrival'): boolean
  destroy(): void
}

/** A shipment as the stage plays it: its way, out or in, its times (ms since the epoch) and the other town's bearing (radians on the grid). */
export interface TownViewerJourney {
  id: string
  mode: 'water' | 'air'
  out: boolean
  departsAt: number
  arrivesAt: number
  bearing: number
  /** The craft that makes it, the same at both towns: a sampan, barge, coaster or freighter; the biplane or the twin. */
  craft?: 'sampan' | 'barge' | 'coaster' | 'freighter' | 'biplane' | 'twin'
  /** When its way itself starts and ends (ms since the epoch): the craft casts off (or rolls) and berths (or lands) then. */
  movesAt?: number
  movedAt?: number
}

export interface TownViewerOptions {
  save: string
  locale?: 'zh' | 'en'
  speed?: number
  palette?: TownPalette
  onReady?: () => void
  onError?: (error: Error) => void
  /** 'dark' draws the town at dusk, the viewer's own contrast-checked dark look; `palette` then overrides single tones. */
  theme?: 'light' | 'dark'
  /** Today's weather drawn over the town (the real day's weather is the town's only climate). */
  weather?: TownWeatherDay | null
  /** Any zoom change, from the stage's controls or the visitor's gestures (at most once a frame). */
  onCamera?: (camera: TownCamera) => void
  /** A tap read a building or home (null: let go); read again every couple of seconds while the town runs. */
  onInspect?: (inspection: TownInspection | null) => void
  /** The town's shipments by water and air. */
  journeys?: ReadonlyArray<TownViewerJourney>
  /** 施工: what the visitor's gestures make with a tool in hand, as an order for the server (never applied on the stage). */
  onEdit?: (edit: TownOrderEdit) => void
}

interface ViewerModule {
  mountTown(mount: HTMLElement, options: TownViewerOptions): Promise<TownViewer>
}

let loading: Promise<ViewerModule> | null = null

/** The viewer is built by the town's own toolchain into `public/town-viewer/`, so AG's bundle never carries it.
 * Not `public/town/`: a folder there would be served instead of the app on a fresh load of the /town page. */
export function viewerUrl(): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.endsWith('/') ? base : `${base}/`}town-viewer/viewer.js`
}

/**
 * The camera's zoom as its bar shows it: one decimal from 0.1 up; below that, two significant figures, so a whole
 * city framed on a phone (about 0.02–0.03×) reads as itself and never as 0.0×.
 */
export function zoomFactorText(zoom: number): string {
  if (!Number.isFinite(zoom) || zoom <= 0) return '—'
  return zoom >= 0.1 ? zoom.toFixed(1) : zoom.toPrecision(2)
}

export function loadViewer(): Promise<ViewerModule> {
  loading ??= (import(/* @vite-ignore */ viewerUrl()) as Promise<ViewerModule>).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
