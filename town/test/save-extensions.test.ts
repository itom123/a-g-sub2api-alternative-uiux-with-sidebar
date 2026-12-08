import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { advance } from "../src/engine.ts"

const legacy = () => JSON.parse(readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8"))

test("ordinary advancement preserves unknown AG save extensions without changing the core world", () => {
  const file = legacy()
  const input = { seed: 8721, points: 40, growthMinutes: 10, budgetMinutes: 0, savedAt: 1234 }
  const expected = advance({ ...input, save: JSON.stringify(file) })
  file.agRegionalWorld = { version: 2, synthetic: true, discoveries: [{ tile: [12, 34], resource: "clay" }] }
  file.ownerExtension = { nested: { values: [1, "two", null] } }
  const actual = JSON.parse(advance({ ...input, save: JSON.stringify(file) }).save)
  assert.deepEqual(actual.agRegionalWorld, file.agRegionalWorld)
  assert.deepEqual(actual.ownerExtension, file.ownerExtension)
  assert.deepEqual(actual.world, JSON.parse(expected.save).world)
  assert.equal(actual.format, file.format)
  assert.equal(actual.version, file.version)
  assert.equal(actual.savedAt, input.savedAt)
})

test("future construction and production cursors survive a round trip with no newly earned work", () => {
  const file = legacy()
  file.agConstruction = { version: 1, pendingMinutes: 1 / 16, lastFundMinute: 37, future: "retained" }
  file.agOperations = { version: 1, through: 1_800_000_000_000, minutes: 14, skippedRealMs: 0 }
  const input = { seed: 8721, points: 40, growthMinutes: 10, budgetMinutes: 0, savedAt: file.agOperations.through }
  const saved = JSON.parse(advance({ ...input, save: JSON.stringify(file) }).save)
  assert.deepEqual(saved.agConstruction, file.agConstruction)
  assert.deepEqual(saved.agOperations, file.agOperations, "the same settled cursor must not be advanced twice")
  const again = JSON.parse(advance({ ...input, save: JSON.stringify(saved) }).save)
  assert.deepEqual(again.agConstruction, file.agConstruction)
  assert.deepEqual(again.agOperations, file.agOperations)
})
