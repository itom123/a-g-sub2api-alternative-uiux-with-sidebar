import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { advance, type AdvanceInput, type AdvanceOutput } from "../src/engine.ts"
import { nameOf, stemOf } from "../src/names.ts"
import { ACTIVE_DAY_POINTS, pointsOf, REFERENCE_CNY, REFERENCE_WORK, TYPICAL_DAY_POINTS } from "../src/points.ts"
import { homesFor, minutesFor, progressFor, tierOf, tiers } from "../src/tiers.ts"
import { halfLifeDays, keptCap, maintain, sustainableHomes, upkeepFor, type LedgerDay } from "../src/upkeep.ts"

const hash = (text: string) => createHash("sha256").update(text).digest("hex")

/** Advances until the engine says the town is where it should be; events from every call, as the service keeps them. */
const settle = (input: AdvanceInput): AdvanceOutput => {
  let out = advance(input)
  const events = [...out.events]
  for (let i = 0; i < 30 && !out.done; i++) {
    out = advance({ ...input, save: out.save, growthMinutes: out.growthMinutes, rebuildMinutes: out.rebuildMinutes, goods: {}, relief: false })
    events.push(...out.events)
  }
  assert.ok(out.done, "the town caught up")
  return { ...out, events }
}

/** Distances of a save's standing homes from its town hall, farthest first. */
const homeDistances = (save: string): Array<number> => {
  const world = (JSON.parse(save) as { world: { entities: Array<{ components: Record<string, any> }> } }).world
  const hall = world.entities.find((e) => e.components["Town/TownHall"])!.components["Town/Tile"]
  const centre = (t: { x: number; y: number; size: number }) => [t.x + t.size / 2, t.y + t.size / 2] as const
  const [hx, hy] = centre(hall)
  return world.entities
    .filter((e) => e.components["Town/House"] && !e.components["Town/Site"] && !e.components["Town/Rising"])
    .map((e) => {
      const [x, y] = centre(e.components["Town/Tile"])
      return Math.hypot(x - hx, y - hy)
    })
    .sort((a, b) => b - a)
}

test("the ladder: ten times each tier, monotonic minutes and homes", () => {
  assert.deepEqual(tiers.map((t) => t.from), [0, 1_500, 15_000, 150_000])
  assert.equal(tierOf(1_499.99).index, 0)
  assert.equal(tierOf(1_500).index, 1)
  assert.equal(tierOf(14_999).index, 1)
  assert.equal(tierOf(15_000).index, 2)
  assert.equal(tierOf(150_000).index, 3)
  assert.equal(tierOf(Number.NaN).index, 0)
  let lastMinutes = -1, lastHomes = -1
  for (const v of [0, 1, 10, 50, 150, 500, 1_000, 1_499, 1_500, 3_000, 14_999, 15_000, 60_000, 150_000, 1_500_000, 1e9]) {
    const m = minutesFor(v), h = homesFor(v)
    assert.ok(m >= lastMinutes, `minutes never fall (¥${v})`)
    assert.ok(h >= lastHomes, `homes never fall (¥${v})`)
    assert.ok(progressFor(v) >= 0)
    lastMinutes = m
    lastHomes = h
  }
  // Tiers join without a jump.
  assert.ok(Math.abs(minutesFor(1_499.999) - minutesFor(1_500)) < 0.01)
  assert.ok(Math.abs(minutesFor(14_999.99) - minutesFor(15_000)) < 0.01)
})

test("points: any use counts, more use counts less and less, and money and tokens weigh alike", () => {
  const day = (cny: number, input = 0, output = 0, requests = 1) => ({ requests, cny, inputTokens: input, outputTokens: output, cacheWriteTokens: 0, cacheReadTokens: 0 })
  assert.equal(pointsOf(day(0, 0, 0, 0)), 0, "no use, no points")
  assert.equal(pointsOf(day(0, 0, 0, 1)), ACTIVE_DAY_POINTS, "any use, free models too")
  assert.ok(Math.abs(pointsOf(day(REFERENCE_CNY, REFERENCE_WORK)) - TYPICAL_DAY_POINTS) < 1e-9, "a typical day")
  let last = 0
  for (const k of [0.1, 1, 10, 100, 1000]) {
    const p = pointsOf(day(REFERENCE_CNY * k, REFERENCE_WORK * k))
    assert.ok(p > last, "more use, more points")
    last = p
  }
  const typical = pointsOf(day(REFERENCE_CNY, REFERENCE_WORK))
  assert.ok(pointsOf(day(REFERENCE_CNY * 10, REFERENCE_WORK * 10)) < 3 * typical, "ten times the use earns under three times the points")
  const cheapFlood = pointsOf(day(2, 40_000_000, 4_000_000))
  const dearFew = pointsOf(day(120, 400_000, 60_000))
  assert.ok(Math.abs(cheapFlood - dearFew) / Math.max(cheapFlood, dearFew) < 0.2, "a cheap model's flood of tokens and a dear model's few earn about alike")
  // Spread over days, the same use earns more than in one day: coming back is what counts.
  assert.ok(7 * pointsOf(day(REFERENCE_CNY, REFERENCE_WORK)) > pointsOf(day(7 * REFERENCE_CNY, 7 * REFERENCE_WORK)))
})

test("upkeep: superlinear in size, so big towns halve fast and small ones slowly", () => {
  assert.ok(Math.abs(TYPICAL_DAY_POINTS / upkeepFor(200) - 10) < 1e-9, "a typical day feeds a 200-home city for ten days")
  assert.ok(Math.abs(halfLifeDays(18) - 30) < 1e-9, "an 18-home town halves in thirty days unfed")
  assert.ok(Math.abs(upkeepFor(36) / upkeepFor(18) - 2 ** 1.5) < 1e-12, "twice the homes, 2.8 times the upkeep")
  let lastHalfLife = Infinity
  for (const homes of [6, 18, 30, 70, 120, 200]) {
    assert.ok(halfLifeDays(homes) < lastHalfLife, `a bigger town halves sooner (${homes})`)
    lastHalfLife = halfLifeDays(homes)
    assert.ok(Math.abs(sustainableHomes(upkeepFor(homes)) - homes) < 1e-9, "income equal to upkeep keeps the town as it is")
  }
  assert.ok(halfLifeDays(200) < 10 && halfLifeDays(6) > 50)
  assert.ok(sustainableHomes(ACTIVE_DAY_POINTS / 7) > 100, "a day of any use a week keeps a big town fed")
  assert.equal(keptCap(0.99), 0, "under a home kept, nobody stays")
  assert.equal(keptCap(17.6), 18)
})

test("maintain: a full granary, then a decline that slows as the town shrinks", () => {
  const once: Array<LedgerDay> = [{ day: 0, points: 150 }]
  assert.equal(maintain([], 10).started, false)
  assert.equal(maintain([], 10).condition, "thriving", "no upkeep before the first day of use")
  // The day of use, then a full granary: 120 days of upkeep.
  const fed = maintain(once, 120)
  assert.equal(fed.condition, "thriving")
  assert.equal(fed.kept, fed.earned)
  assert.equal(fed.points, 150)
  assert.ok(Math.abs(fed.granaryCap - 120 * upkeepFor(fed.earned)) < 1e-9)
  const ranOut = maintain(once, 121)
  assert.equal(ranOut.fed, false)
  assert.equal(ranOut.condition, "hungry")
  assert.equal(ranOut.ranOut, 121)
  assert.equal(ranOut.kept, fed.kept, "the day under way costs no homes until it closes")
  let lastKept = ranOut.kept
  let lastLoss = Infinity
  for (let day = 140; day <= 400; day += 20) {
    const m = maintain(once, day)
    const loss = lastKept - m.kept
    assert.ok(m.kept < lastKept, `still declining on day ${day}`)
    assert.ok(loss < lastLoss, `and losing fewer homes each stretch (day ${day})`)
    lastKept = m.kept
    lastLoss = loss
  }
  assert.equal(maintain(once, 150).condition, "famine")
  assert.equal(maintain(once, 250).condition, "ruined")
  assert.equal(maintain(once, 600).condition, "abandoned")
})

test("maintain: a bigger town loses its share faster", () => {
  const big = Array.from({ length: 300 }, (_, day) => ({ day, points: 55 }))
  const small: Array<LedgerDay> = [{ day: 0, points: 150 }]
  const ranOut = (ledger: ReadonlyArray<LedgerDay>) => Array.from({ length: 800 }, (_, d) => d).find((d) => !maintain(ledger, d).fed)!
  const bigOut = ranOut(big)
  const smallOut = ranOut(small)
  assert.ok(maintain(big, bigOut).earned > 60 && maintain(small, smallOut).earned < 25)
  assert.ok(maintain(big, bigOut + 20).vitality < maintain(small, smallOut + 20).vitality - 0.2, "twenty days unfed cost a big town far more of itself than a hamlet")
})

test("maintain: keep using AG and the town grows; light monthly use keeps a smaller town than it earned", () => {
  const weekly = Array.from({ length: 105 }, (_, w) => ({ day: 7 * w, points: ACTIVE_DAY_POINTS + 1 }))
  let lastEarned = 0
  for (const day of [30, 180, 365, 730]) {
    const m = maintain(weekly, day)
    assert.equal(m.condition, "thriving", `weekly use keeps the town whole (day ${day})`)
    assert.ok(m.earned >= lastEarned, "and it keeps growing")
    lastEarned = m.earned
  }
  const monthly: Array<LedgerDay> = [...Array.from({ length: 300 }, (_, day) => ({ day, points: 55 })), ...Array.from({ length: 20 }, (_, i) => ({ day: 330 + 30 * i, points: ACTIVE_DAY_POINTS + 1 }))]
  const keeps = sustainableHomes((ACTIVE_DAY_POINTS + 1) / 30)
  for (const day of [880, 895, 900, 905, 915]) {
    const settled = maintain(monthly, day)
    assert.ok(settled.kept < settled.earned * 0.85, "a light monthly visit cannot keep a big town")
    assert.ok(Math.abs(settled.kept - keeps) < 4, `it settles where that use keeps it, visit after visit (day ${day})`)
    assert.equal(settled.condition, "hungry", "fed, but held below what it earned")
  }
})

test("maintain: back after a long absence, the town regrows over days and never past what it earned", () => {
  const back: Array<LedgerDay> = [{ day: 0, points: 150 }, ...Array.from({ length: 10 }, (_, i) => ({ day: 600 + i, points: 20 }))]
  assert.equal(maintain(back, 599).condition, "abandoned")
  const first = maintain(back, 600)
  assert.equal(first.condition, "recovering")
  assert.ok(first.kept > 5 && first.kept < first.earned)
  assert.equal(first.today, 20)
  let last = first.kept
  for (let day = 601; day <= 609; day++) {
    const m = maintain(back, day)
    assert.ok(m.kept >= last - 1e-9 && m.kept <= m.earned + 1e-9)
    last = m.kept
  }
  assert.equal(maintain(back, 609).condition, "thriving")
})

test("maintain: neighbours' grain slows a decline", () => {
  const alone: Array<LedgerDay> = [{ day: 0, points: 400 }]
  const helped: Array<LedgerDay> = [...alone, ...Array.from({ length: 40 }, (_, i) => ({ day: 125 + i, points: 0, aid: 0.02 }))]
  assert.ok(maintain(helped, 165).kept > maintain(alone, 165).kept)
  assert.ok(Math.abs(maintain(helped, 165).aid - 0.8) < 1e-9)
})

test("maintain: what the full granary cannot hold goes to the purse; spending comes out; the purse never feeds the granary", () => {
  const daily = Array.from({ length: 60 }, (_, day) => ({ day, points: TYPICAL_DAY_POINTS }))
  const full = maintain(daily, 59)
  assert.ok(full.purse > 55 * TYPICAL_DAY_POINTS, "nearly all of a daily user's points reach the purse")
  assert.equal(full.spent30, 0)
  const spending = [...daily, ...Array.from({ length: 30 }, (_, i) => ({ day: 10 + i, points: 0, spent: 5 }))]
  const spent = maintain(spending, 59)
  assert.ok(Math.abs(full.purse - spent.purse - 150) < 1e-6, "thirty days of five points come out of it")
  assert.ok(Math.abs(spent.spent30 - 5 * 10) < 1e-9, "the last thirty days' spending (days 30 to 39)")
  const stopped = maintain(daily, 59 + 200)
  assert.ok(stopped.purse > 1000, "the purse keeps")
  assert.equal(stopped.fed, false, "but the granary still runs out")
  assert.ok(stopped.kept < stopped.earned, "and the town still declines")
})

const PROBLEMS = ["stopped", "noInput", "surplus", "unstaffed", "growing", "depleted", "unconnected", "upgradeReady"]
const ACTIONS = ["reopen", "buy", "sell", "merge", "close", "upgrade", "wait"]

test("a council session tends the town from its purse and builds nothing new", () => {
  const town = settle({ seed: 31, save: null, points: 1_200, growthMinutes: 0, purse: 500 })
  assert.ok(town.spent > 0, "growth is paid from the purse")
  const council = advance({ seed: 31, save: town.save, points: 1_200, growthMinutes: town.growthMinutes, council: true, purse: 40 })
  assert.ok(council.spent <= 40 + 1e-9, "never more than the purse")
  assert.ok(council.summary.buildings <= town.summary.buildings, "no new building in a council session")
  assert.ok(council.summary.homes <= town.summary.homes, "no new home either")
  for (const e of council.events) {
    if (e.kind !== "tended") continue
    assert.ok(Math.abs(e.points - council.spent) < 1e-6)
    for (const item of e.items) {
      assert.ok(PROBLEMS.includes(item.problem), item.problem)
      assert.ok(ACTIONS.includes(item.action), item.action)
      if (item.action === "wait") assert.equal(item.fixed, false)
    }
  }
  const broke = advance({ seed: 31, save: town.save, points: 1_200, growthMinutes: town.growthMinutes, council: true, purse: 0 })
  assert.equal(broke.spent, 0, "an empty purse pays for nothing")
  const quiet = advance({ seed: 31, save: town.save, points: 1_200, growthMinutes: town.growthMinutes, purse: 40 })
  assert.ok(!quiet.events.some((e) => e.kind === "tended"), "no session unless AG calls one")
})

test("names: stable per seed, the suffix follows the tier", () => {
  assert.equal(stemOf(4242), stemOf(4242))
  assert.equal(nameOf(4242, 0).slice(0, 2), nameOf(4242, 3).slice(0, 2))
  assert.deepEqual([0, 1, 2, 3].map((t) => nameOf(7, t as 0 | 1 | 2 | 3).at(-1)), ["屯", "村", "镇", "市"])
})

test("the same input makes the same town", () => {
  const input: AdvanceInput = { seed: 99, save: null, points: 40, growthMinutes: 0, savedAt: 1 }
  const a = advance(input), b = advance(input)
  assert.equal(hash(a.save), hash(b.save))
  assert.deepEqual(a.events, b.events)
})

test("points grow a town within its tier's homes; a tier raises its seat", () => {
  const hamlet = settle({ seed: 7, save: null, points: 150, growthMinutes: 0 })
  assert.equal(hamlet.tier, 0)
  assert.ok(hamlet.summary.homes > 0 && hamlet.summary.homes <= homesFor(150))
  assert.equal(hamlet.summary.hall, 0)
  assert.equal(hamlet.rebuildMinutes, 0)
  const village = settle({ seed: 7, save: hamlet.save, points: 1_600, growthMinutes: hamlet.growthMinutes })
  assert.equal(village.tier, 1)
  assert.equal(village.summary.rank, 1)
  assert.equal(village.summary.hall, 1, "the village committee (guildhall) stands")
  assert.ok(village.events.some((e) => e.kind === "tierUp"))
  assert.ok(village.summary.homes >= hamlet.summary.homes, "a kept-up town only grows")
  assert.ok(village.growthMinutes >= hamlet.growthMinutes)
})

test("unpaid upkeep brings down the farthest homes; fed again, the official rebuilds them", () => {
  const earnedPoints = 300
  const full = settle({ seed: 11, save: null, points: earnedPoints, growthMinutes: 0 })
  const earned = homesFor(earnedPoints)
  const kept = earned * 0.5
  const hungry = settle({ seed: 11, save: full.save, points: earnedPoints, growthMinutes: full.growthMinutes, keptHomes: kept, hungry: true })
  assert.ok(hungry.summary.homes <= keptCap(kept), "no more homes than upkeep keeps")
  assert.ok(hungry.summary.ruins > full.summary.ruins, "they fell into ruin")
  assert.ok(hungry.summary.paused > 0, "the works stand idle")
  assert.ok(hungry.rebuildMinutes > 0, "the minutes they stood for are owed back")
  const shrank = hungry.events.find((e) => e.kind === "shrank")
  assert.ok(shrank && shrank.kind === "shrank" && shrank.homes > 0 && shrank.total === hungry.summary.homes)
  // Edges first: what stands is the nearer part of what stood.
  const before = homeDistances(full.save)
  const after = homeDistances(hungry.save)
  assert.ok(after[0]! <= before[full.summary.homes - hungry.summary.homes]! + 1e-9, "the farthest homes fell first")

  const back = settle({ seed: 11, save: hungry.save, points: earnedPoints + 20, growthMinutes: hungry.growthMinutes, rebuildMinutes: hungry.rebuildMinutes, keptHomes: homesFor(earnedPoints + 20), hungry: false, relief: true })
  assert.equal(back.summary.paused, 0, "the works reopen")
  assert.ok(back.events.some((e) => e.kind === "regrew"))
  assert.ok(back.summary.homes > hungry.summary.homes, "homes are rebuilt")
  assert.ok(back.summary.homes <= homesFor(earnedPoints + 20), "never past what the points have earned")
  assert.ok(back.rebuildMinutes < hungry.rebuildMinutes)
})

test("neighbours' goods land in the town hall's store, never below empty", () => {
  const town = settle({ seed: 5, save: null, points: 20, growthMinutes: 0 })
  const given = advance({ seed: 5, save: town.save, points: 20, growthMinutes: town.growthMinutes, goods: { planks: 7, fish: -100000 } })
  const planks = given.events.find((e) => e.kind === "goods" && e.good === "planks")
  assert.ok(planks && planks.kind === "goods" && planks.delta > 0)
  assert.ok(given.summary.stock.fish >= 0)
})

test("a town founded after its customer stopped shows what they built, then its decline", () => {
  const out = settle({ seed: 21, save: null, points: 300, growthMinutes: 0, keptHomes: 4, hungry: true })
  assert.ok(out.growthMinutes >= minutesFor(300) - 1e-6, "built to what they spent")
  assert.ok(out.summary.homes <= 4)
  assert.ok(out.summary.ruins > 0, "the rest in ruins")
  assert.ok(out.events.some((e) => e.kind === "founded"))
  assert.ok(out.events.some((e) => e.kind === "shrank"))
})

test("stems: every index a different stem; the engine names a town by the stem AG gives it", async () => {
  const { stems, STEM_COUNT, validStem } = await import("../src/names.ts")
  const all = stems()
  assert.equal(all.length, STEM_COUNT)
  assert.equal(new Set(all).size, STEM_COUNT, "no two indexes share a stem")
  assert.ok(all.every(validStem))
  assert.equal(validStem("青溪</script>"), false)
  const out = advance({ seed: 3, stem: "白桥", save: null, points: 0, growthMinutes: 0 })
  assert.equal(out.name, "白桥屯")
  const fallback = advance({ seed: 3, stem: "<b>", save: null, points: 0, growthMinutes: 0 })
  assert.equal(fallback.name, nameOf(3, 0))
})

test("a town hall at its last level is never wished a third raising (cities save)", async () => {
  const { nextUpgrade, kinds } = await import("../inkline/src/game/content/index.ts")
  assert.ok(nextUpgrade(kinds.townhall, 1), "a guildhall can still become a city hall")
  assert.equal(nextUpgrade(kinds.townhall, 2), undefined, "nothing past the city hall")
  // A city: grown to its tier and saved without an unencodable third raising.
  let out = advance({ seed: 777001, save: null, points: 170_000, growthMinutes: 0 })
  for (let i = 0; i < 60 && !out.done; i++) out = advance({ seed: 777001, save: out.save, points: 170_000, growthMinutes: out.growthMinutes })
  assert.ok(out.done)
  assert.equal(out.tier, 3)
  assert.equal(out.summary.rank, 3)
  assert.ok(out.summary.hall <= 2)
})
