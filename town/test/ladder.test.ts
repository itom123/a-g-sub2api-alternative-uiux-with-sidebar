import assert from "node:assert/strict"
import { test } from "node:test"
import { homesFor, householdsFor, MAX_HOUSEHOLDS, minutesFor, tierOf, tiers } from "../src/tiers.ts"
import { metroOf, slotsIn } from "../src/metro.ts"
import { maintain, upkeepFor } from "../src/upkeep.ts"
import { readFileSync } from "node:fs"
import { advance } from "../src/engine.ts"

/** The released four-tier ladder's core curves (ag-town-17), to prove the core does not move. */
const released = (points: number) => {
  const rows = [
    { from: 0, homes: [8, 36], minutes: [4, 18] },
    { from: 150, homes: [36, 84], minutes: [18, 45] },
    { from: 1_500, homes: [84, 160], minutes: [45, 85] },
    { from: 15_000, homes: [160, 240], minutes: [85, 192.5] }
  ] as const
  const p = Math.max(0, points)
  let i = 0
  for (let k = 0; k < rows.length; k++) if (p >= rows[k]!.from) i = k
  const row = rows[i]!, next = rows[i + 1]?.from ?? row.from * 2
  const t0 = Math.max(0, (p - row.from) / (next - row.from)), t = i === 3 ? t0 : Math.min(1, t0)
  const lerp = ([a, b]: readonly [number, number]) => a + (b - a) * t
  return { homes: Math.min(320, Math.round(lerp(row.homes))), minutes: Math.min(300, lerp(row.minutes)) }
}

test("twelve levels from 聚落 to 终极城景, the first four where they were, every city level run by a 市长 from the 市委", () => {
  assert.equal(tiers.length, 12)
  assert.deepEqual(tiers.map((t) => t.from), [0, 150, 1_500, 15_000, 30_000, 60_000, 100_000, 160_000, 250_000, 400_000, 650_000, 1_000_000])
  assert.deepEqual(tiers.map((t) => t.settlement.zh), ["聚落", "村庄", "城镇", "城市", "大城市", "特大城市", "超大城市", "大都会", "城市群", "巨构都市", "穹顶城", "终极城景"])
  for (const t of tiers.slice(3)) {
    assert.equal(t.official.zh, "市长")
    assert.equal(t.seat.zh, "市委")
    assert.equal(t.rank, 3)
    assert.equal(t.hall, 2)
  }
  assert.ok(!tiers.some((t) => /革委会|公社/.test(t.seat.zh + t.official.zh)), "the owner's standing names")
  assert.equal(tierOf(999_999).index, 10)
  assert.equal(tierOf(1e12).index, 11)
})

test("the core's homes and minutes follow the released curve exactly, so no existing town moves", () => {
  for (const p of [0, 1, 15, 150, 999.5, 1_500, 4_000, 15_000, 22_500, 29_999, 30_000, 31_135.547, 35_000, 44_999, 45_000, 60_000, 150_000, 2_000_000]) {
    const old = released(p)
    assert.equal(homesFor(p), old.homes, `homes at ${p}`)
    assert.ok(Math.abs(minutesFor(p) - old.minutes) < 1e-9, `minutes at ${p}`)
  }
})

test("households continue the homes curve without a jump, never fall with more use, and rise to the cap", () => {
  for (const p of [0, 150, 1_500, 15_000, 29_999.9]) assert.equal(householdsFor(p), homesFor(p), `households are homes below the large city (${p})`)
  assert.equal(householdsFor(30_000), 240)
  let last = 0
  for (let p = 0; p <= 3_000_000; p += 2_500) {
    const h = householdsFor(p)
    assert.ok(h >= last, `never fewer for more (${p})`)
    last = h
  }
  for (const t of tiers.slice(1)) assert.equal(householdsFor(t.from), t.households[0], `${t.settlement.en} starts where the last ended`)
  assert.equal(householdsFor(1e12), MAX_HOUSEHOLDS)
})

test("the higher the level, the more it takes to keep: the upkeep of each level's households", () => {
  // Owner, 9 December 2026: "the higher the level, the more it is requires to maintain".
  const perDay = (points: number) => upkeepFor(householdsFor(points))
  assert.ok(perDay(15_000) < 2)
  assert.ok(perDay(160_000) > 100 && perDay(160_000) < 200, `a 大都会 takes about 145 a day (${perDay(160_000)})`)
  assert.ok(perDay(400_000) > 1_000, `a 巨构都市 takes over a thousand a day (${perDay(400_000)})`)
  let last = 0
  for (const t of tiers) {
    const cost = upkeepFor(t.households[1]) / t.households[1]
    assert.ok(cost > last, `${t.settlement.en}: each household costs more than at the level below`)
    last = cost
  }
})

test("a heavy ledger earns households past the core, and a town that stops keeps fewer of them", () => {
  const heavy = Array.from({ length: 120 }, (_, day) => ({ day, points: 1_000 }))
  const kept = maintain(heavy, 119)
  assert.ok(kept.earned > 320, `earned ${kept.earned} households`)
  assert.equal(kept.earned, householdsFor(120_000))
  assert.equal(kept.condition, "thriving")
  const stopped = maintain(heavy, 260)
  assert.ok(stopped.kept < kept.kept, "an unfed metropolis loses households")
})

test("the districts take what the core cannot, ring by ring, the same for the same town, and empty from the outside in", () => {
  assert.deepEqual(metroOf(7, 3, 240, 240), { version: 1, households: 240, core: 240, districts: 0, list: [], kept: 240, earnedCore: 240 })
  // A core still being built counts the homes standing, not those it has earned.
  const building = metroOf(7, 7, 7_000, 320, 12)
  assert.equal(building.core, 12)
  assert.equal(building.earnedCore, 320)
  assert.equal(building.kept, 7_000)
  assert.equal(building.households, 12 + building.districts)
  assert.deepEqual(building.list, metroOf(7, 7, 7_000, 320).list, "the districts are drawn the same")
  const full = metroOf(4_242, 7, 7_000, 320)
  assert.equal(full.districts, 7_000 - 320)
  assert.equal(full.list.reduce((n, d) => n + d.households, 0), full.districts)
  assert.deepEqual(metroOf(4_242, 7, 7_000, 320), full, "deterministic")
  const rings = new Map<number, number>()
  for (const d of full.list) rings.set(d.ring, (rings.get(d.ring) ?? 0) + 1)
  for (const [ring, n] of rings) assert.ok(n <= slotsIn(ring), `ring ${ring} holds at most ${slotsIn(ring)}`)
  assert.ok(full.list.some((d) => d.kind === "works") && full.list.some((d) => d.kind === "civic"), "a metropolis has works and civic quarters")
  const fewer = metroOf(4_242, 7, 3_000, 320)
  for (let i = 0; i < fewer.list.length - 1; i++) assert.deepEqual(fewer.list[i], full.list[i], "the inner districts stay as they were")
  const top = metroOf(1, 11, 100_000, 320)
  assert.ok(top.list.length > 55, `a 终极城景 fills several rings (${top.list.length} quarters)`)
  assert.ok(Math.max(...top.list.map((d) => d.storeys)) >= 200, "and rises to its megastructures")
})

test("a town that passes into a new city level hears of it, and its summary carries its households and districts", () => {
  // A saved hamlet (its last call saw 40 points) whose customer's use now stands at 31,000: a 大城市.
  const text = readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8")
  const out = advance({ seed: 8721, save: text, points: 31_000, growthMinutes: 180, budgetMinutes: 0, savedAt: 0 })
  assert.equal(out.tier, 4)
  const up = out.events.find((e) => e.kind === "tierUp")
  assert.ok(up && up.kind === "tierUp" && up.tier === 4, "the journal names the new level")
  const metro = out.summary.metro
  assert.ok(metro)
  // What stands: the saved core's homes (no time to build in this call) and the districts as drawn; and what it earns.
  assert.equal(metro.core, out.summary.homes)
  assert.equal(metro.districts, metro.list.reduce((n, d) => n + d.households, 0))
  assert.equal(metro.households, metro.core + metro.districts)
  assert.equal(metro.kept, householdsFor(31_000))
  assert.equal(metro.earnedCore, homesFor(31_000))
  assert.equal(metro.districts, householdsFor(31_000) - homesFor(31_000))
  // Called again at the same points, nothing new is announced.
  const again = advance({ seed: 8721, save: out.save, points: 31_000, growthMinutes: out.growthMinutes, budgetMinutes: 0, savedAt: 0 })
  assert.ok(!again.events.some((e) => e.kind === "tierUp"))
})
