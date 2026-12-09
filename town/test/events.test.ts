import assert from "node:assert/strict"
import { test } from "node:test"
import { advance, open, type AdvanceOutput } from "../src/engine.ts"
import { campaignOn, FRESH, ideologyOf, ideologySummary, QUIET, REHABILITATE_COST, RESPONSE_COST, settleEvents, THEMES, withIdeology, type EventsInput, type Ideology } from "../src/events.ts"
import { fedRules } from "../src/rules.ts"
import { temperaments, type TemperamentId } from "../src/temperament.ts"
import { shippedRules } from "../inkline/src/game/rules/config.ts"

type Entity = { id: number; components: Record<string, any> }
type World = { entities: Array<Entity>; resources: Record<string, any> }
const SEED = 11, POINTS = 2000, DAY = 20_430
const AREA: readonly [number, number] = [3, 5]
const worldOf = (save: string) => (JSON.parse(save) as { world: World }).world
let founded: AdvanceOutput | null = null
/** One town founded for every test, on a day (so it has weather, an official and a quiet ideology). */
const found = () => (founded ??= advance({ seed: SEED, save: null, points: POINTS, growthMinutes: 0, budgetMinutes: 20, savedAt: 0, day: DAY, area: AREA }))
const residents = (w: World) => w.entities.reduce((n, e) => n + (e.components["Town/House"]?.residents ?? 0), 0)
const stock = (w: World) => w.entities.reduce((n, e) => n + (e.components["Town/Storage"] !== undefined && e.components["Town/Inventory"] ? Object.values(e.components["Town/Inventory"].stock as Record<string, number>).reduce((a, b) => a + b, 0) : 0), 0)
const temperament = (id: TemperamentId) => temperaments.find((t) => t.id === id)!
/** The inputs settleEvents takes, for a town at a day, under an official of a temperament. */
const inputs = (day: number, who: TemperamentId, extra: Partial<EventsInput> = {}): EventsInput => ({
  seed: SEED, day, area: AREA, tier: 2, officialOn: () => ({ temperament: temperament(who), term: 7 }), manual: false,
  purse: { left: 100, spent: 0 }, playerPaused: () => false, ...extra
})
const state = (extra: Partial<Ideology> = {}): Ideology => ({ ...FRESH, day: DAY, ...extra })

test("the county's campaigns: waves of a few weeks, shared by neighbouring areas a few days apart", () => {
  assert.deepEqual(campaignOn(DAY, AREA), campaignOn(DAY, AREA), "the same day has the same campaign")
  const year = Array.from({ length: 365 }, (_, i) => campaignOn(DAY + i, AREA))
  const waving = year.filter((c) => c.theme !== null)
  assert.ok(waving.length > 365 * 0.2 && waving.length < 365 * 0.8, `a share of the year in a wave (${waving.length} days)`)
  assert.ok(year.every((c) => c.intensity >= QUIET && c.intensity <= 1))
  assert.ok(year.some((c) => c.theme === null), "quiet spells between waves")
  assert.ok(new Set(waving.map((c) => c.theme)).size >= 3, "several themes in a year")
  assert.ok(waving.every((c) => (THEMES as ReadonlyArray<string>).includes(c.theme!)))
  // Areas of one 2 × 2 block meet each wave within four days of each other, with the same theme.
  const firstDay = (area: readonly [number, number], wave: number) => {
    for (let d = DAY - 120; d < DAY + 400; d++) if (campaignOn(d, area).wave === wave) return d
    return null
  }
  const wave = waving[0]!.wave
  const starts = ([[2, 4], [3, 4], [2, 5], [3, 5]] as const).map((a) => ({ day: firstDay(a, wave), theme: campaignOn(firstDay(a, wave)!, a).theme }))
  assert.ok(starts.every((s) => s.day !== null))
  assert.ok(Math.max(...starts.map((s) => s.day!)) - Math.min(...starts.map((s) => s.day!)) <= 4, "a campaign sweeps across the block")
  assert.equal(new Set(starts.map((s) => s.theme)).size, 1)
})

test("a 批斗会 answered by a zealous official: people injured, held or killed, losses kept, the town afraid", () => {
  const base = found()
  const town = open(base.save, fedRules())
  // The town's own households move a resident now and then: held still, only the event's own changes show.
  town.run = () => {}
  const before = town.snapshot() as unknown as World
  const approval = before.resources["Town/Mood"].approval as number
  const previous = state({ fervour: 90, pending: [{ id: "s1", kind: "struggle", day: DAY, roles: ["technician", "doctor", "household"] }] })
  // Handed to the official (自动), what waited is answered at once.
  const out = settleEvents(town, previous, inputs(DAY, "hasty"), fedRules())
  const event = out.events.find((e) => e.id === "s1")!
  assert.equal(event.kind, "struggle")
  assert.equal(event.by, "official")
  assert.equal(event.response, "join", "a hasty official joins in")
  assert.equal(event.outcomes?.length, 3)
  const after = town.snapshot() as unknown as World
  const gone = (event.deaths ?? 0) + (event.detained ?? 0)
  assert.equal(residents(after), residents(before) - gone, "the dead and the detained are out of their homes")
  assert.equal(out.ideology.detained.reduce((n, x) => n + x.count, 0), event.detained ?? 0, "the detained are in the 牛棚")
  assert.equal(out.ideology.losses.deaths, event.deaths ?? 0)
  assert.ok(out.ideology.fervour > 90, "热度 rises")
  assert.ok((after.resources["Town/Mood"].approval as number) < approval, "fear lowers approval")
  assert.deepEqual(out.ideology.pending, [])
  // Deterministic: the same town and state give the same outcome.
  const again = settleEvents(open(base.save, fedRules()), previous, inputs(DAY, "hasty"), fedRules())
  assert.deepEqual(again.events, out.events)
})

test("protecting the skilled shields the technician and the doctor, at a cost in 热度 and 派性", () => {
  const base = found()
  const previous = state({ fervour: 90, alignment: 0, pending: [{ id: "s2", kind: "struggle", day: DAY, roles: ["technician", "doctor", "teacher"] }] })
  const out = settleEvents(open(base.save, fedRules()), previous, inputs(DAY, "softHearted"), fedRules())
  const event = out.events.find((e) => e.id === "s2")!
  assert.equal(event.response, "protect")
  assert.ok(event.outcomes!.every((o) => o.outcome === "released"), "every skilled one is shielded")
  assert.ok(out.ideology.alignment < 0, "seen as 保守")
})

test("held by the player: a raid waits for an answer, the player's answer costs the fund, the official answers a day late", () => {
  const base = found()
  const previous = state({ day: DAY - 1, fervour: 40 })
  const raid = { id: "town-b", severity: 0.8 }
  // Today's raid waits: the player holds 事件.
  const first = settleEvents(open(base.save, fedRules()), previous, inputs(DAY, "steady", { manual: true, raids: [raid] }), fedRules())
  const waiting = first.ideology.pending.find((p) => p.kind === "fighting")!
  assert.ok(waiting, "the raid waits")
  assert.equal(waiting.severity, 0.8)
  assert.ok(first.ideology.today.some((e) => e.id === waiting.id && e.pending && e.raid))
  // The player sends 调停: it costs 15 points and lowers the harm.
  const purse = { left: 100, spent: 0 }
  const town = open(base.save, fedRules())
  const answered = settleEvents(town, first.ideology, inputs(DAY, "steady", { manual: true, purse, orders: [{ id: "o1", respond: { event: waiting.id, choice: "mediate" } }] }), fedRules())
  assert.deepEqual(answered.receipts, [{ id: "o1", applied: true }])
  assert.equal(purse.spent, RESPONSE_COST.mediate)
  const settledRaid = answered.events.find((e) => e.id === waiting.id)!
  assert.equal(settledRaid.by, "player")
  assert.equal(settledRaid.response, "mediate")
  assert.equal(settledRaid.raid, true)
  assert.ok(answered.ideology.today.some((e) => e.id === waiting.id && !e.pending), "today's line now shows it settled")
  assert.deepEqual(answered.ideology.pending, [])
  // An answer to what no longer waits, and an answer the fund cannot pay.
  const late = settleEvents(open(base.save, fedRules()), answered.ideology, inputs(DAY, "steady", { manual: true, orders: [{ id: "o2", respond: { event: waiting.id, choice: "join" } }] }), fedRules())
  assert.deepEqual(late.receipts, [{ id: "o2", applied: false, reason: "nothingThere" }])
  const poor = settleEvents(open(base.save, fedRules()), first.ideology, inputs(DAY, "steady", { manual: true, purse: { left: 10, spent: 0 }, orders: [{ id: "o3", respond: { event: waiting.id, choice: "team" } }] }), fedRules())
  assert.deepEqual(poor.receipts, [{ id: "o3", applied: false, reason: "short:fund" }])
  // Unanswered, it waits through the next day; the day after, the official answers.
  const nextDay = settleEvents(open(base.save, fedRules()), first.ideology, inputs(DAY + 1, "steady", { manual: true }), fedRules())
  assert.ok(nextDay.ideology.pending.some((p) => p.id === waiting.id), "still waiting the next day")
  const dayAfter = settleEvents(open(base.save, fedRules()), nextDay.ideology, inputs(DAY + 2, "steady", { manual: true }), fedRules())
  const byOfficial = dayAfter.events.find((e) => e.id === waiting.id)!
  assert.equal(byOfficial.by, "official")
  assert.ok(!dayAfter.ideology.pending.some((p) => p.id === waiting.id))
})

test("a raid that reaches the town after it settled today is taken in once, its day not settled again", () => {
  // The release review: a region's raids can come in after a town's first call of the day, and were lost.
  const base = found()
  // The region's ids: the day of the clash and the town it came from.
  const raid = { id: `${DAY}:town-b`, severity: 0.8 }, id = `${DAY}:raid:${DAY}:town-b`
  const day = settleEvents(open(base.save, fedRules()), state({ day: DAY - 1, fervour: 40 }), inputs(DAY, "steady", { manual: true }), fedRules())
  assert.equal(day.ideology.day, DAY)
  // Held by the player: it waits for an answer; nothing else of the day happens again.
  const late = settleEvents(open(base.save, fedRules()), day.ideology, inputs(DAY, "steady", { manual: true, raids: [raid] }), fedRules())
  assert.deepEqual(late.events.map((e) => e.id), [id])
  assert.equal(late.ideology.pending.filter((p) => p.id === id).length, 1)
  assert.equal(late.ideology.pending.find((p) => p.id === id)!.severity, 0.8)
  assert.ok(late.ideology.today.some((e) => e.id === id && e.pending && e.raid), "today's line shows it waiting")
  assert.equal(late.ideology.fervour, day.ideology.fervour, "the day's pull is not drawn again")
  // Sent again the same day: taken once.
  const other = { id: `${DAY}:town-c`, severity: 0.4 }
  const again = settleEvents(open(base.save, fedRules()), late.ideology, inputs(DAY, "steady", { manual: true, raids: [raid, other] }), fedRules())
  assert.deepEqual(again.events.map((e) => e.id), [`${DAY}:raid:${DAY}:town-c`], "only the new one")
  assert.equal(again.ideology.pending.filter((p) => p.id === id).length, 1)
  // Answered and gone, it is not taken again either.
  const answered = settleEvents(open(base.save, fedRules()), late.ideology, inputs(DAY, "steady", { manual: true, raids: [raid], orders: [{ id: "o1", respond: { event: id, choice: "mediate" } }] }), fedRules())
  assert.equal(answered.events.filter((e) => e.id === id).length, 1)
  assert.ok(!answered.ideology.pending.some((p) => p.id === id))
  const after = settleEvents(open(base.save, fedRules()), answered.ideology, inputs(DAY, "steady", { manual: true, raids: [raid] }), fedRules())
  assert.deepEqual(after.events, [])
  // The official's hand: answered at once, paid for once.
  const purse = { left: 100, spent: 0 }
  const auto = settleEvents(open(base.save, fedRules()), day.ideology, inputs(DAY, "steady", { raids: [raid], purse }), fedRules())
  const byOfficial = auto.events.filter((e) => e.id === id)
  assert.equal(byOfficial.length, 1)
  assert.equal(byOfficial[0]!.by, "official")
  assert.equal(purse.spent, RESPONSE_COST[byOfficial[0]!.response!])
  const repeatPurse = { left: 100, spent: 0 }
  const repeat = settleEvents(open(base.save, fedRules()), auto.ideology, inputs(DAY, "steady", { raids: [raid], purse: repeatPurse }), fedRules())
  assert.deepEqual(repeat.events, [])
  assert.equal(repeatPurse.spent, 0, "not paid for twice")
  // The next day the same town's raid is a new one (its id carries its day); the day's raid sent again after midnight
  // is not taken again.
  const tomorrow = { id: `${DAY + 1}:town-b`, severity: 0.8 }
  const next = settleEvents(open(base.save, fedRules()), late.ideology, inputs(DAY + 1, "steady", { manual: true, raids: [raid, tomorrow] }), fedRules())
  assert.ok(next.ideology.pending.some((p) => p.id === `${DAY + 1}:raid:${DAY + 1}:town-b`))
  assert.ok(!next.events.some((e) => e.id === `${DAY + 1}:raid:${DAY}:town-b`), "not taken again after midnight")
  assert.equal(next.ideology.pending.filter((p) => p.id === id).length, 1, "it still waits, once")
  // The raids handed are kept with the save, each with its day, and the summary lists them for AG's dispatch.
  assert.deepEqual(ideologyOf(JSON.parse(JSON.stringify(again.ideology)))!.raided, [{ id: raid.id, day: DAY }, { id: other.id, day: DAY }])
  assert.deepEqual(ideologySummary(again.ideology, campaignOn(DAY, AREA)).raided, [raid.id, other.id])
})

test("a raid that reached AG just before midnight is taken in after it, once; every raid handed is noted", () => {
  const base = found()
  const settled = settleEvents(open(base.save, fedRules()), state({ day: DAY - 1, fervour: 40 }), inputs(DAY, "steady"), fedRules())
  // Yesterday's raid, first handed after midnight (AG hands a raid on the day after too): taken in today, answered by
  // the official and paid for once.
  const raid = { id: `${DAY}:town-d`, severity: 0.6 }
  const purse = { left: 100, spent: 0 }
  const after = settleEvents(open(base.save, fedRules()), settled.ideology, inputs(DAY + 1, "steady", { raids: [raid], purse }), fedRules())
  const taken = after.events.filter((e) => e.id === `${DAY + 1}:raid:${raid.id}`)
  assert.equal(taken.length, 1)
  assert.equal(taken[0]!.by, "official")
  assert.equal(purse.spent, RESPONSE_COST[taken[0]!.response!])
  // Handed again by a later call that day: not taken, not paid for.
  const repeatPurse = { left: 100, spent: 0 }
  const again = settleEvents(open(base.save, fedRules()), after.ideology, inputs(DAY + 1, "steady", { raids: [raid], purse: repeatPurse }), fedRules())
  assert.deepEqual(again.events, [])
  assert.equal(repeatPurse.spent, 0)
  // A raid that can do nothing is noted all the same, so AG does not send the town back for it: one of no force, and
  // one reaching a town whose save is already past its day.
  const weak = { id: `${DAY + 1}:town-e`, severity: 0 }
  const noted = settleEvents(open(base.save, fedRules()), again.ideology, inputs(DAY + 1, "steady", { raids: [weak] }), fedRules())
  assert.deepEqual(noted.events, [])
  assert.deepEqual(ideologySummary(noted.ideology, campaignOn(DAY + 1, AREA)).raided, [raid.id, weak.id])
  const past = settleEvents(open(base.save, fedRules()), noted.ideology, inputs(DAY, "steady", { raids: [{ id: `${DAY}:town-f`, severity: 0.5 }] }), fedRules())
  assert.deepEqual(past.events, [])
  assert.ok(past.ideology.raided!.some((x) => x.id === `${DAY}:town-f`))
  // Kept that day and the next: two days of raids from every linked town fit many times over (at most 256, the
  // newest), and two days on the first are let go.
  const many = settleEvents(open(base.save, fedRules()), noted.ideology, inputs(DAY + 1, "steady", { raids: Array.from({ length: 300 }, (_, i) => ({ id: `${DAY + 1}:t${i}`, severity: 0 })) }), fedRules())
  assert.equal(many.ideology.raided!.length, 256)
  assert.equal(many.ideology.raided!.at(-1)!.id, `${DAY + 1}:t299`)
  assert.equal(ideologyOf(JSON.parse(JSON.stringify(many.ideology)))!.raided!.length, 256, "and kept so in the save")
  const forty = settleEvents(open(base.save, fedRules()), noted.ideology, inputs(DAY + 1, "steady", { raids: Array.from({ length: 40 }, (_, i) => ({ id: `${DAY + 1}:t${i}`, severity: 0 })) }), fedRules())
  assert.equal(forty.ideology.raided!.length, 42, "forty raids in a day, and the two before them, all kept")
  const later = settleEvents(open(base.save, fedRules()), noted.ideology, inputs(DAY + 3, "steady", { raids: [{ id: `${DAY + 3}:town-g`, severity: 0 }] }), fedRules())
  assert.deepEqual(later.ideology.raided, [{ id: `${DAY + 3}:town-g`, day: DAY + 3 }])
  // On the day a town is founded it is quiet: a raid reaching it then is noted, and does nothing.
  const quiet = advance({ seed: SEED + 1, save: null, points: 40, growthMinutes: 0, budgetMinutes: 0, savedAt: 0, day: DAY, area: AREA, raids: [{ id: `${DAY}:town-h`, severity: 0.7 }] })
  assert.deepEqual(quiet.summary.ideology!.raided, [`${DAY}:town-h`])
  assert.ok(!quiet.events.some((e) => e.kind === "campaign"))
  // A malformed note is dropped with the rest of what is malformed.
  assert.deepEqual(ideologyOf({ ...FRESH, day: DAY, raided: [{ id: "a", day: DAY }, { id: "", day: DAY }, { id: "b" }, { day: DAY }, "c", { id: "x".repeat(81), day: DAY }] })!.raided, [{ id: "a", day: DAY }])
  assert.deepEqual(ideologyOf({ ...FRESH, day: DAY, raided: { day: DAY, ids: ["a"] } })!.raided, undefined)
})

test("平反 clears the 牛棚 from the public fund, and lets its people home", () => {
  const base = found()
  const town = open(base.save, fedRules())
  // Two of the town's people held: make room for them in its homes first.
  town.change((s) => {
    let freed = 2
    for (const e of s.entities) {
      const h = e.components["Town/House"] as { residents: number } | undefined
      if (h && freed > 0 && h.residents > 1) { h.residents -= 1; freed-- }
    }
  })
  const held = state({ fervour: 60, detained: [{ role: "teacher", count: 2, from: DAY - 3, until: DAY + 30 }] })
  const before = residents(town.snapshot() as unknown as World)
  const poor = settleEvents(open(base.save, fedRules()), held, inputs(DAY, "steady", { purse: { left: 10, spent: 0 }, orders: [{ id: "r0", rehabilitate: true }] }), fedRules())
  assert.deepEqual(poor.receipts, [{ id: "r0", applied: false, reason: "short:fund" }])
  const purse = { left: 100, spent: 0 }
  const out = settleEvents(town, held, inputs(DAY, "steady", { purse, orders: [{ id: "r1", rehabilitate: true }] }), fedRules())
  assert.deepEqual(out.receipts, [{ id: "r1", applied: true }])
  assert.equal(purse.spent, 2 * REHABILITATE_COST)
  assert.deepEqual(out.ideology.detained, [])
  assert.equal(out.ideology.fervour, 50)
  assert.equal(residents(town.snapshot() as unknown as World), before + 2, "back in their homes")
  assert.ok(out.events.some((e) => e.kind === "released" && e.by === "player" && e.arrived === 2))
  // Nobody held: nothing to clear.
  const empty = settleEvents(open(base.save, fedRules()), state(), inputs(DAY, "steady", { orders: [{ id: "r2", rehabilitate: true }] }), fedRules())
  assert.deepEqual(empty.receipts, [{ id: "r2", applied: false, reason: "nothingThere" }])
})

test("harm is never a benefit: a long hot campaign never adds coins or goods, and every loss is kept", () => {
  const base = found()
  const town = open(base.save, fedRules())
  // Only what the events themselves do: the town's own work (a step to apply a pause) is held still.
  town.run = () => {}
  let s: Ideology = state({ fervour: 95 })
  const w0 = town.snapshot() as unknown as World
  const coins0 = w0.resources["Town/Treasury"].coins as number, goods0 = stock(w0)
  let kinds = new Set<string>()
  for (let d = DAY + 1; d <= DAY + 60; d++) {
    const out = settleEvents(town, s, inputs(d, "hasty", { influence: { alignment: 80, fervour: 90, links: 3 } }), fedRules())
    s = out.ideology
    for (const e of out.events) kinds.add(e.kind)
    const w = town.snapshot() as unknown as World
    assert.ok((w.resources["Town/Treasury"].coins as number) <= coins0, `no coins from a campaign (day ${d})`)
    assert.ok(stock(w) <= goods0, `no goods from a campaign (day ${d})`)
  }
  assert.ok(kinds.size >= 4, `a hot campaign brings many kinds of events (${[...kinds].join(", ")})`)
  assert.ok(s.losses.deaths + s.losses.detained + s.losses.injured > 0, "and losses")
})

test("works a campaign stopped stay stopped: the official leaves them, the player's order to reopen is refused", () => {
  const base = found()
  const file = JSON.parse(base.save)
  const work = (file.world as World).entities.find((e) => e.components["Town/Building"] && !e.components["Town/TownHall"] && !e.components["Town/Site"])!
  const { x, y } = work.components["Town/Tile"]
  work.components["Town/Paused"] = {}
  file.agIdeology = state({ fervour: 30, stopped: [{ x, y, until: DAY + 9, why: "struggle" }] })
  const save = JSON.stringify(file)
  const out = advance({ seed: SEED, save, points: POINTS, growthMinutes: base.growthMinutes, budgetMinutes: 2, savedAt: 0, day: DAY + 1, area: AREA, council: true,
    commands: [{ id: "p1", edit: { type: "pause", cell: { x, y }, on: false } }] })
  assert.deepEqual(out.receipts, [{ id: "p1", applied: false, reason: "campaign" }])
  const still = worldOf(out.save).entities.find((e) => e.id === work.id)!
  assert.ok(still.components["Town/Paused"] !== undefined, "still stopped after the official's turn")
  assert.ok(out.summary.ideology, "the page is told of the campaign")
  assert.equal(out.summary.ideology!.stopped, 1)
  assert.equal(JSON.parse(out.save).agIdeology.stopped.length, 1, "saved with the town")
  // Its time up, it reopens.
  const later = JSON.parse(out.save)
  const done = advance({ seed: SEED, save: JSON.stringify(later), points: POINTS, growthMinutes: out.growthMinutes, budgetMinutes: 1, savedAt: 0, day: DAY + 9, area: AREA })
  assert.equal(JSON.parse(done.save).agIdeology.stopped.length, 0)
  assert.equal(worldOf(done.save).entities.find((e) => e.id === work.id)!.components["Town/Paused"], undefined)
})

test("ideology bears on the town's rules: less content, less orderly, and 大寨 land ripens sooner", () => {
  const land = [{ path: "grown.field", value: 300 }, { path: "risk.order.base", value: 2 }, { path: "goods.wheat.price", value: 5 }]
  assert.deepEqual(withIdeology(land, null), land)
  const hot = withIdeology(land, state({ fervour: 50, improved: 5, detained: [{ role: "household", count: 3, from: DAY, until: DAY + 9 }] }))
  assert.equal(hot.find((p) => p.path === "mood.base")!.value, shippedRules.mood.base - 5 - 3)
  assert.equal(hot.find((p) => p.path === "risk.order.base")!.value, 3)
  assert.equal(withIdeology(land, state({ fervour: 100, detained: [{ role: "household", count: 9, from: DAY, until: DAY + 9 }] })).find((p) => p.path === "mood.base")!.value, 0, "never below nothing")
  assert.equal(hot.find((p) => p.path === "grown.field")!.value, Math.round(300 / 1.15))
  assert.equal(hot.find((p) => p.path === "goods.wheat.price")!.value, 5)
  // A calm town keeps its rules.
  assert.equal(withIdeology(land, state({ fervour: 0 })).find((p) => p.path === "mood.base"), undefined)
})

test("the engine keeps the campaign with the town: founded quiet, then settled day by day, answers through orders", () => {
  const base = found()
  assert.deepEqual(JSON.parse(base.save).agIdeology.day, DAY, "a town is quiet on the day it is founded")
  const file = JSON.parse(base.save)
  file.agControl = { ...file.agControl, switches: { ...file.agControl.switches, events: "manual" } }
  file.agIdeology = state({ fervour: 50 })
  const day1 = advance({ seed: SEED, save: JSON.stringify(file), points: POINTS, growthMinutes: base.growthMinutes, budgetMinutes: 1, savedAt: 0, day: DAY + 1, area: AREA, purse: 100,
    raids: [{ id: "town-c", severity: 0.5 }], commands: [{ id: "st1", stance: "protective" }] })
  assert.deepEqual(day1.receipts, [{ id: "st1", applied: true }])
  const ideology = day1.summary.ideology!
  assert.equal(ideology.stance, "protective")
  assert.deepEqual(ideology.raided, ["town-c"], "the summary lists the raid handed")
  const raid = ideology.pending.find((p) => p.raid)!
  assert.ok(raid, "the raid waits for the player")
  assert.equal(raid.until, DAY + 2)
  const day1b = advance({ seed: SEED, save: day1.save, points: POINTS, growthMinutes: day1.growthMinutes, budgetMinutes: 1, savedAt: 0, day: DAY + 1, area: AREA, purse: 100,
    commands: [{ id: "a1", respond: { event: raid.id, choice: "team" } }] })
  assert.deepEqual(day1b.receipts, [{ id: "a1", applied: true }])
  assert.equal(day1b.spent >= RESPONSE_COST.team, true, "the team is paid from the public fund")
  const line = day1b.events.find((e) => e.kind === "campaign" && e.event.id === raid.id)
  assert.ok(line && line.kind === "campaign" && line.event.response === "team" && line.event.by === "player")
  assert.ok(day1b.summary.ideology!.team! >= DAY + 1, "a team is stationed")
  // Malformed orders are refused, never thrown.
  const bad = advance({ seed: SEED, save: day1b.save, points: POINTS, growthMinutes: day1b.growthMinutes, budgetMinutes: 0, savedAt: 0, day: DAY + 1, area: AREA,
    commands: [{ id: "b1", respond: { event: 5 } } as never, { id: "b2", rehabilitate: false } as never, { id: "b3", stance: "wild" } as never] })
  assert.deepEqual(bad.receipts.map((r) => [r.id, r.applied, r.reason]), [["b1", false, "invalid"], ["b2", false, "invalid"], ["b3", false, "invalid"]])
})

test("a saved state is checked: malformed parts are dropped, out-of-range numbers clamped", () => {
  assert.equal(ideologyOf(null), null)
  assert.equal(ideologyOf({ version: 2, day: 1 }), null)
  const s = ideologyOf({ version: 1, day: DAY, fervour: 400, alignment: -900, stance: "wild", detained: [{ role: "spy", count: 1, from: 1, until: 2 }, { role: "doctor", count: 2, from: 1, until: 9 }],
    stopped: [{ x: 1, y: 2, until: 3, why: "nope" }], pending: [{ id: "x", kind: "parade", day: 1, roles: [] }, { id: "y", kind: "struggle", day: 1, roles: ["cadre"] }], seized: { temperament: "nobody", term: 1 }, improved: 40, losses: { deaths: -3 } })!
  assert.equal(s.fervour, 100)
  assert.equal(s.alignment, -100)
  assert.equal(s.stance, undefined)
  assert.deepEqual(s.detained, [{ role: "doctor", count: 2, from: 1, until: 9 }])
  assert.deepEqual(s.stopped, [])
  assert.deepEqual(s.pending.map((p) => p.id), ["y"], "only heavy events wait")
  assert.equal(s.seized, undefined)
  assert.equal(s.improved, 5)
  assert.equal(s.losses.deaths, 0)
})
