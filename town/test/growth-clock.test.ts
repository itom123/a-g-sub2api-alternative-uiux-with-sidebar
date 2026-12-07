import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { advance, type AdvanceInput, type AdvanceOutput } from "../src/engine.ts"
import { OPERATION_REAL_HOUR_MS as hour } from "../src/clocks.ts"

const settle = (input: AdvanceInput): AdvanceOutput => {
  let out = advance(input)
  for (let i = 0; i < 40 && !out.done; i++) out = advance({ ...input, save: out.save, growthMinutes: out.growthMinutes, rebuildMinutes: out.rebuildMinutes })
  assert.ok(out.done)
  return out
}
const world = (out: AdvanceOutput) => JSON.parse(out.save).world

test("frequent tiny usage and one equal-volume increment perform the same actual construction", () => {
  const input = { seed: 8721, points: 40, growthMinutes: 0, save: null, savedAt: 0 }
  const base = settle(input)
  const once = settle({ ...input, save: base.save, growthMinutes: base.growthMinutes, points: 41 })
  let spread = base
  for (let i = 1; i <= 100; i++) spread = settle({ ...input, save: spread.save,
    growthMinutes: spread.growthMinutes, points: 40 + i / 100 })
  assert.deepEqual(world(spread), world(once), "request splitting grants neither extra game steps nor extra material floors")
  assert.equal(spread.growthMinutes, once.growthMinutes)
  assert.ok(Math.abs(JSON.parse(spread.save).agConstruction.pendingMinutes - JSON.parse(once.save).agConstruction.pendingMinutes) < 1e-9)
})

test("ordinary production changes the actual saved world without more usage or construction", () => {
  const at = 1_800_000_000_000
  const base = settle({ seed: 8721, points: 1200, growthMinutes: 0, save: null, savedAt: at })
  const input = { seed: 8721, points: 1200, growthMinutes: base.growthMinutes, save: base.save, savedAt: at + 4 * hour }
  const worked = settle(input)
  assert.equal(worked.growthMinutes, base.growthMinutes)
  assert.equal(JSON.parse(worked.save).agOperations.minutes, 4)
  assert.notDeepEqual(worked.summary.stock, base.summary.stock, "food and workshop stocks actually turn over")
  const buildingIds = (value: AdvanceOutput) => world(value).entities.filter((e: any) => e.components["Town/Building"] || e.components["Town/House"]).map((e: any) => e.id)
  assert.deepEqual(buildingIds(worked), buildingIds(base), "ordinary work doesn't issue new construction orders")
  const retried = settle({ ...input, save: worked.save, growthMinutes: worked.growthMinutes })
  assert.deepEqual(world(retried), world(worked), "retrying the same real-time interval cannot produce twice")
  let spread = base
  for (let i = 1; i <= 4; i++) spread = settle({ ...input, save: spread.save, growthMinutes: spread.growthMinutes, savedAt: at + i * hour })
  assert.deepEqual(world(spread), world(worked), "ordinary production is independent of how frequently the owner opens the town")
})

test("legacy saved towns keep their identity, earned work and unknown extensions through clock adoption", () => {
  const original = JSON.parse(readFileSync(new URL("./fixtures/legacy-v7-town.json", import.meta.url), "utf8"))
  original.savedAt = 1_800_000_000_000
  original.futureWorldExtension = { region: "synthetic", values: [1, 2, 3] }
  const upgraded = settle({ seed: 8721, points: 40, growthMinutes: 5.941383916507874,
    save: JSON.stringify(original), savedAt: original.savedAt })
  const saved = JSON.parse(upgraded.save)
  assert.deepEqual(saved.futureWorldExtension, original.futureWorldExtension)
  assert.equal(saved.agOperations.through, original.savedAt)
  assert.equal(saved.agOperations.minutes, 0, "adoption itself invents no elapsed ordinary work")
  assert.equal(saved.world.resources["Town/Charter"].seed, original.world.resources["Town/Charter"].seed)
  for (const old of original.world.entities.filter((e: any) => e.components["Town/House"] && !e.components["Town/Site"])) {
    const current = saved.world.entities.find((e: any) => e.id === old.id)
    assert.ok(current?.components["Town/House"])
    assert.deepEqual(current.components["Town/Tile"], old.components["Town/Tile"])
  }
})
