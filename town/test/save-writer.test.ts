import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { advance } from "../src/engine.ts"
import { requireSaveWriter, SAVE_WRITER_VERSION } from "../src/save-writer.ts"

test("legacy and supported writer requirements remain readable; future and malformed requirements fail closed", () => {
  for (const file of [{}, { agCompatibility: { version: 1, minimumWriter: 1 } },
    { agCompatibility: { version: 1, minimumWriter: SAVE_WRITER_VERSION, extra: "keep" } }]) {
    assert.doesNotThrow(() => requireSaveWriter(file))
  }
  for (const header of [null, [], {}, { version: 2, minimumWriter: 1 }, { version: 1, minimumWriter: 0 },
    { version: 1, minimumWriter: 1.5 }, { version: 1, minimumWriter: "14" },
    { version: 1, minimumWriter: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => requireSaveWriter({ agCompatibility: header }), /Invalid town save writer/)
  }
  assert.throws(() => requireSaveWriter({ agCompatibility: { version: 1, minimumWriter: SAVE_WRITER_VERSION + 1 } }), /read-only/)
})

test("the actual engine adopts legacy saves and preserves extension state, but refuses a newer writer before changing anything", () => {
  const text = readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8")
  const file = JSON.parse(text)
  file.agCompatibility = { version: 1, minimumWriter: 1, future: { districts: ["untouched"] } }
  const save = JSON.stringify(file)
  const out = advance({ seed: 8721, save, points: 40, growthMinutes: 180, budgetMinutes: 0, savedAt: 0 })
  const next = JSON.parse(out.save)
  assert.deepEqual(next.agCompatibility, { ...file.agCompatibility, minimumWriter: SAVE_WRITER_VERSION })
  assert.deepEqual(next.world, file.world, "an unchanged snapshot is not rewritten into another layout")
  const future = JSON.stringify({ ...file, agCompatibility: { version: 1, minimumWriter: SAVE_WRITER_VERSION + 1 } })
  assert.throws(() => advance({ seed: 8721, save: future, points: 1, growthMinutes: 180, keptHomes: 1,
    hungry: true, deliveries: [{ id: "unconsumed", good: "fish", amount: 5 }] }), /read-only/)
  assert.equal(JSON.parse(future).world.entities.length, file.world.entities.length)
})
