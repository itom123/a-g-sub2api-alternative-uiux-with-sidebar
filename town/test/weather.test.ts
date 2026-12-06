import assert from "node:assert/strict"
import { test } from "node:test"
import { chance } from "../src/chance.ts"
import { advance, type AdvanceInput, type AdvanceOutput, type TownEvent } from "../src/engine.ts"
import { IDEAL, noticeChance, slipChance, temperamentOf, temperaments, TERM_DAYS, termOf, termStart } from "../src/temperament.ts"
import { CLIMATE, disasterOn, monthOf, SKIES, weatherOn, type Disaster, type Weather } from "../src/weather.ts"

/** 2026-01-01 as a calendar day number. */
const JAN_2026 = Date.UTC(2026, 0, 1) / 86_400_000

const settle = (input: AdvanceInput): AdvanceOutput => {
  let out = advance(input)
  for (let i = 0; i < 30 && !out.done; i++) out = advance({ ...input, save: out.save, growthMinutes: out.growthMinutes, rebuildMinutes: out.rebuildMinutes })
  assert.ok(out.done, "the town caught up")
  return out
}

const tenYears = (ax: number, ay: number): Array<Weather> => Array.from({ length: 3653 }, (_, i) => weatherOn(JAN_2026 + i, ax, ay))

test("chance: whole numbers in, the same number in [0, 1) out", () => {
  for (let i = 0; i < 1000; i++) {
    const r = chance(7, i, -3, 2 ** 33 + i)
    assert.ok(r >= 0 && r < 1)
    assert.equal(r, chance(7, i, -3, 2 ** 33 + i))
  }
  assert.notEqual(chance(1, 2), chance(2, 1))
  // Taken modulo 2^32, as the Go service takes them.
  assert.equal(chance(5, 2 ** 32 + 9), chance(5, 9))
})

test("the climate's months each add up to one, and the calendar's months are right", () => {
  for (const month of CLIMATE) assert.ok(Math.abs(month.reduce((a, b) => a + b, 0) - 1) < 1e-9)
  assert.equal(CLIMATE.length, 12)
  assert.equal(monthOf(JAN_2026), 1)
  assert.equal(monthOf(JAN_2026 + 31 + 28), 3)
  assert.equal(monthOf(JAN_2026 + 364), 12)
})

test("weather: East China's year, in spells, the same for a whole area", () => {
  const days = tenYears(1, 2)
  const share = (month: number, ok: (w: Weather) => boolean) => {
    const of = days.filter((w) => w.month === month)
    return of.filter(ok).length / of.length
  }
  const wet = (w: Weather) => w.sky === "rain" || w.sky === "downpour"
  assert.ok(share(6, wet) > share(10, wet) + 0.15, "June's plum rains are wetter than October")
  for (const w of days) {
    if (w.sky === "snow") assert.ok([1, 2, 12].includes(w.month), "snow only in winter")
    if (w.sky === "heat") assert.ok([7, 8, 9].includes(w.month), "heat only in summer")
    if (w.typhoon) assert.ok([7, 8, 9].includes(w.month), "typhoons July to September")
    if (w.spell === "drought") assert.ok(w.month >= 4 && w.month <= 10)
  }
  assert.ok(days.some((w) => w.spell === "drought"), "a drought now and then")
  assert.ok(days.some((w) => w.spell === "flood"), "waterlogging now and then")
  assert.ok(days.some((w) => w.typhoon), "a typhoon now and then")
  // Spells: a day keeps yesterday's sky more often than the month's odds alone would.
  let same = 0
  for (let i = 1; i < days.length; i++) if (days[i]!.sky === days[i - 1]!.sky) same++
  const expected = days.slice(1).reduce((n, w) => n + CLIMATE[w.month - 1]!.reduce((a, p) => a + p * p, 0), 0)
  assert.ok(same > expected * 1.2, `spells (${same} repeats against ${Math.round(expected)} by chance)`)
  // Every town in an area has the same weather; the next area its own.
  assert.deepEqual(weatherOn(JAN_2026 + 200, 1, 2), days[200])
  assert.ok(tenYears(2, 2).some((w, i) => w.sky !== days[i]!.sky))
  assert.ok(SKIES.every((s) => days.some((w) => w.sky === s)), "every sky turns up")
})

test("disasters: about one a month, at most one a day, and never the same for every town", () => {
  const days = tenYears(0, 0)
  const counts: Record<Disaster, number> = { fire: 0, storm: 0, flood: 0, frost: 0, pests: 0 }
  let total = 0
  for (const seed of [11, 4242, 90_001, 1_234_567]) {
    for (const w of days) {
      const hit = disasterOn(seed, w)
      if (!hit) continue
      total++
      counts[hit.disaster]++
      assert.ok(hit.severity >= 0.3 && hit.severity <= 1)
      if (hit.disaster === "storm") assert.equal(w.sky, "gale")
      if (hit.disaster === "flood") assert.equal(w.spell, "flood")
      if (hit.disaster === "frost") assert.ok(w.sky === "frost" || w.sky === "snow")
    }
  }
  const perYear = total / 4 / 10
  assert.ok(perYear > 6 && perYear < 24, `${perYear.toFixed(1)} a year`)
  for (const d of Object.keys(counts) as Array<Disaster>) assert.ok(counts[d] > 0, `${d} turns up`)
  const struck = (seed: number) => days.filter((w) => disasterOn(seed, w) !== null).map((w) => w.day)
  assert.notDeepEqual(struck(11), struck(4242), "towns meet their own disasters")
})

test("temperaments: drawn by weight, a new official each term and each tier", () => {
  const counts = new Map<string, number>()
  for (let seed = 0; seed < 8000; seed++) {
    const t = temperamentOf(seed * 7919, 1, 5)
    counts.set(t.id, (counts.get(t.id) ?? 0) + 1)
  }
  const total = temperaments.reduce((n, t) => n + t.weight, 0)
  for (const t of temperaments) assert.ok(Math.abs((counts.get(t.id) ?? 0) / 8000 - t.weight / total) < 0.02, `${t.id} by its weight`)
  const seed = 4242
  const term = termOf(seed, JAN_2026)
  assert.equal(termOf(seed, termStart(seed, term)), term)
  assert.equal(termOf(seed, termStart(seed, term) - 1), term - 1)
  assert.equal(termOf(seed, termStart(seed, term) + TERM_DAYS), term + 1)
  assert.deepEqual(temperamentOf(seed, 1, term), temperamentOf(seed, 1, term))
  // Some term or tier brings someone else.
  assert.ok([0, 1, 2, 3].some((tier) => [term, term + 1, term + 2].some((t) => temperamentOf(seed, tier as 0, t).id !== temperamentOf(seed, 1, term).id)))
  assert.equal(slipChance(IDEAL), 0)
  assert.equal(noticeChance(IDEAL), 1)
  const careless = temperaments.find((t) => t.id === "careless")!
  const handsOn = temperaments.find((t) => t.id === "handsOn")!
  assert.ok(noticeChance(careless) < noticeChance(handsOn))
  assert.ok(slipChance(temperaments.find((t) => t.id === "hasty")!) > slipChance(handsOn))
})

/** The first day from `from` on which `seed`'s town meets `kind` (as hard as `least`), in area [0, 0]. */
const dayOf = (seed: number, kind: Disaster, least = 0.3, from = JAN_2026): number => {
  for (let d = from; d < from + 4000; d++) {
    const hit = disasterOn(seed, weatherOn(d, 0, 0))
    if (hit?.disaster === kind && hit.severity >= least) return d
  }
  throw new Error(`no ${kind} for seed ${seed}`)
}

const burningIn = (save: string) =>
  (JSON.parse(save) as { world: { entities: Array<{ components: Record<string, unknown> }> } }).world.entities.some((e) => e.components["Town/Burning"] !== undefined)

test("a village meets the weather: a storm damages it, the official repairs it, and no day strikes twice", () => {
  const seed = 4242
  const village = settle({ seed, save: null, points: 2_000, growthMinutes: 0 })
  const base: AdvanceInput = { seed, save: village.save, points: 2_000, growthMinutes: village.growthMinutes, rebuildMinutes: 0 }
  const day = dayOf(seed, "storm", 0.7)
  const struck = advance({ ...base, day, weatherFrom: day - 1 })
  const storm = struck.events.find((e): e is Extract<TownEvent, { kind: "disaster" }> => e.kind === "disaster")
  assert.ok(storm, "the storm strikes")
  assert.equal(storm.disaster, "storm")
  assert.equal(storm.day, day)
  assert.ok(storm.lost + storm.damaged >= 1, "it does some harm")
  assert.equal(struck.weatherDay, day)
  assert.ok(struck.official, "an official is in office")
  assert.equal(struck.summary.damaged, storm.damaged)
  assert.ok(struck.repairMinutes >= (storm.lost > 0 ? 0.5 : 0))
  // Same input, same storm.
  assert.equal(advance({ ...base, day, weatherFrom: day - 1 }).save, struck.save)
  // The huddle that day: nothing strikes again, and the official sees to the damage (or misses it).
  const huddle = advance({ ...base, save: struck.save, day, weatherFrom: day, council: true, purse: 500, repairMinutes: struck.repairMinutes })
  assert.ok(!huddle.events.some((e) => e.kind === "disaster"), "a day strikes once")
  const tended = huddle.events.find((e): e is Extract<TownEvent, { kind: "tended" }> => e.kind === "tended")
  assert.ok(tended, "the huddle is written down")
  if (storm.damaged > 0) assert.ok(tended.items.some((i) => i.problem === "damaged") || tended.missed > 0)
  if (storm.lost > 0) assert.ok(huddle.repairMinutes < struck.repairMinutes, "rebuilding goes on")
  assert.ok(huddle.spent <= 500)
})

test("a fire burns out within the call, and catching up stops a few days back", () => {
  const seed = 90_001
  const village = settle({ seed, save: null, points: 2_000, growthMinutes: 0 })
  const base: AdvanceInput = { seed, save: village.save, points: 2_000, growthMinutes: village.growthMinutes, rebuildMinutes: 0 }
  const day = dayOf(seed, "fire")
  const out = advance({ ...base, day, weatherFrom: day - 1 })
  const fire = out.events.find((e): e is Extract<TownEvent, { kind: "disaster" }> => e.kind === "disaster")
  assert.ok(fire && fire.disaster === "fire")
  assert.ok(!burningIn(out.save), "no fire is left burning in the save")
  // A town last seen long ago has only the last three days' disasters.
  const late = advance({ ...base, day: day + 2, weatherFrom: day - 30 })
  for (const e of late.events) if (e.kind === "disaster") assert.ok(e.day >= day, "nothing older than three days")
  assert.ok(late.events.some((e) => e.kind === "disaster" && e.day === day), "the fire two days ago still came")
})
