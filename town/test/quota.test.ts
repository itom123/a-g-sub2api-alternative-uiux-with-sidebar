import assert from "node:assert/strict"
import { test } from "node:test"
import { kindOrder } from "../inkline/src/game/content/index.ts"
import { advance, enforceQuota, open, summarize, type AdvanceInput, type AdvanceOutput } from "../src/engine.ts"
import { fedRules } from "../src/rules.ts"
import { allows, capsFor, excessOf, HEAVY, quotaSummary, SECTOR } from "../src/quota.ts"

const none = { waterworks: 0, power: 0, industry: 0 }

test("工业 0 级 allows no mine and no smithy; each level allows one heavy work, mines and smithies together", () => {
  const caps0 = capsFor({ homes: 120, buildings: 40, ratings: none, counts: {} })
  assert.equal(caps0.mine, 0)
  assert.equal(caps0.smithy, 0)
  assert.equal(allows(caps0, {}, "mine"), false)
  assert.equal(allows(caps0, {}, "smithy"), false)
  const caps1 = capsFor({ homes: 120, buildings: 40, ratings: { ...none, industry: 1 }, counts: {} })
  assert.equal(allows(caps1, {}, "smithy"), true)
  assert.equal(allows(caps1, { smithy: 1 }, "mine"), false, "one heavy work at 工业 1 级, not one of each")
  const caps3 = capsFor({ homes: 120, buildings: 40, ratings: { ...none, industry: 3 }, counts: {} })
  assert.equal(allows(caps3, { smithy: 1, mine: 1 }, "mine"), true)
  assert.equal(allows(caps3, { smithy: 1, mine: 2 }, "mine"), false)
  assert.deepEqual(excessOf(caps1, { smithy: 1, mine: 1 }), { mine: 1 }, "the smithy is kept before the mine")
  assert.equal(allows(caps3, {}, "townhall"), false, "the hall stands outside the quota")
})

test("the live 36-home village's over-built kinds stand over their caps; its farms and sheep do not", () => {
  // Kinds of the 158-point village in the 8 December live snapshot (水利 1 级, 工业 0 级).
  const counts = { farm: 5, fishery: 2, sheep: 3, lumberjack: 1, forester: 1, quarry: 1, mine: 1, sawmill: 1, smithy: 1, mill: 6, bakery: 7, weaver: 4, carpenter: 2, market: 4, warehouse: 1, chapel: 2 }
  const buildings = Object.values(counts).reduce((a, b) => a + b, 0)
  const caps = capsFor({ homes: 36, buildings, ratings: { ...none, waterworks: 1 }, counts })
  assert.deepEqual(excessOf(caps, counts), { mill: 4, bakery: 5, weaver: 2, carpenter: 1, market: 2, smithy: 1, mine: 1 })
})

test("a healer and a hospital share one cap; the hospital closes first when they stand over it", () => {
  const caps = capsFor({ homes: 40, buildings: 30, ratings: none, counts: {} })
  assert.equal(caps.healer, 2)
  assert.equal(allows(caps, { healer: 1, hospital: 1 }, "healer"), false)
  assert.deepEqual(excessOf(caps, { healer: 2, hospital: 1 }), { hospital: 1 })
  assert.deepEqual(excessOf(caps, { healer: 3 }), { healer: 1 })
})

test("chain caps follow what feeds them: no mill without a farm, a bakery for each mill kept and one more", () => {
  const caps = capsFor({ homes: 90, buildings: 40, ratings: none, counts: { farm: 0, mill: 2 } })
  assert.equal(caps.mill, 0)
  assert.equal(caps.bakery, 1)
  const fed = capsFor({ homes: 90, buildings: 40, ratings: none, counts: { farm: 3, mill: 3 } })
  assert.equal(fed.mill, 3)
  assert.equal(fed.bakery, 4)
})

test("the summary reads used and cap for every kind, each sector and the heavy works, each group counted once", () => {
  const counts = { farm: 4, mill: 2, bakery: 2, market: 3, healer: 1, hospital: 1, smithy: 1 }
  const s = quotaSummary({ homes: 60, buildings: 14, ratings: { waterworks: 2, power: 1, industry: 1 }, counts }, kindOrder)
  assert.equal(s.kinds.length, Object.keys(SECTOR).length)
  assert.ok(s.kinds.every((k) => k.kind !== ("townhall" as string)))
  const caps = capsFor({ homes: 60, buildings: 14, ratings: { waterworks: 2, power: 1, industry: 1 }, counts })
  const services = s.sectors.find((x) => x.sector === 3)!
  const expectServices = caps.market + caps.warehouse + caps.granary + caps.chapel + caps.firewatch + caps.healer + caps.watchhouse + caps.builder
  assert.equal(services.cap, expectServices, "healer and hospital share one cap")
  const industry = s.sectors.find((x) => x.sector === 2)!
  assert.equal(industry.cap, caps.quarry + caps.sawmill + caps.smithy + caps.mill + caps.bakery + caps.smokehouse + caps.weaver + caps.carpenter,
    "a mine and a smithy share one cap")
  assert.deepEqual(s.ratings.industry, { level: 1, heavy: 1, heavyCap: 1 })
  assert.equal(s.ratings.waterworks.farms, 2)
  for (const k of s.kinds) assert.equal(HEAVY.has(k.kind) ? k.sector : k.sector, SECTOR[k.kind])
})

const settle = (input: AdvanceInput, calls = 40): AdvanceOutput => {
  let out = advance(input)
  for (let i = 0; i < calls && !out.done; i++)
    out = advance({ ...input, save: out.save, growthMinutes: out.growthMinutes, rebuildMinutes: out.rebuildMinutes, repairMinutes: out.repairMinutes, goods: {}, relief: false })
  return out
}

const withinQuota = (out: AdvanceOutput) => {
  const q = out.summary.quota
  assert.ok(q, "the summary carries the 编制")
  for (const k of q.kinds) assert.ok(k.used <= k.cap, `${k.kind} ${k.used}/${k.cap}`)
  assert.ok(q.ratings.industry.heavy <= q.ratings.industry.heavyCap)
}

test("a growing town never builds past its 编制, and a town below 工业 1 级 has no mine or smithy", () => {
  const out = settle({ seed: 424_242, save: null, points: 2_200, growthMinutes: 0 })
  assert.ok(out.summary.homes >= 60, `a town of ${out.summary.homes} homes`)
  withinQuota(out)
  assert.equal(out.summary.development?.industry, 0)
  assert.equal(out.summary.kinds.mine ?? 0, 0)
  assert.equal(out.summary.kinds.smithy ?? 0, 0)
  assert.ok(!out.events.some((e) => e.kind === "overQuota"), "nothing to close in a town built under its quota")
})

test("a town that shrinks keeps within its smaller quota", () => {
  const grown = settle({ seed: 515_151, save: null, points: 2_200, growthMinutes: 0 })
  withinQuota(grown)
  const shrunk = advance({ seed: 515_151, save: grown.save, points: 2_200, growthMinutes: grown.growthMinutes, keptHomes: 14, budgetMinutes: 0 })
  assert.ok(shrunk.summary.homes <= 14)
  withinQuota(shrunk)
})

test("what stands over the quota closes: heavy works built at 工业 4 级 close at 工业 0 级, once", () => {
  const rated = settle({ seed: 606_060, save: null, points: 2_600, growthMinutes: 0, commitment: 4 })
  assert.equal(rated.summary.development?.industry, 4)
  const heavy = (rated.summary.kinds.mine ?? 0) + (rated.summary.kinds.smithy ?? 0)
  assert.ok(heavy >= 1, "the official built heavy works the ratings allowed")
  withinQuota(rated)
  const town = open(rated.save, fedRules())
  const closed = enforceQuota(town, { waterworks: 0, power: 0, industry: 0 })
  assert.equal(closed.total, heavy)
  assert.equal((closed.closed.mine ?? 0) + (closed.closed.smithy ?? 0), heavy)
  const after = summarize(town.snapshot())
  assert.equal((after.kinds.mine ?? 0) + (after.kinds.smithy ?? 0), 0)
  assert.equal(after.buildings, rated.summary.buildings - heavy, "nothing else closes")
  assert.equal(after.homes, rated.summary.homes, "no home is touched")
  assert.equal(enforceQuota(town, { waterworks: 0, power: 0, industry: 0 }).total, 0, "kept once, nothing more to close")
})
