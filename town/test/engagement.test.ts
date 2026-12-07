import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { engagementOf } from "../src/engagement.ts"
import { developmentOf } from "../src/development.ts"
import { advance, summarize } from "../src/engine.ts"
import { renewalBuilding } from "../inkline/src/render/pixi3d/assets/renewal.ts"
import { townHints } from "../inkline/src/render/pixi3d/assets/period.ts"

const use = (scale: number) => ({ requests: 1, cny: 15 * scale, inputTokens: 5_000_000 * scale, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 })
test("a stocked production site remains operational; missing inputs, staff or connection do not", () => {
  const file = JSON.parse(readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8"))
  for (const entity of file.world.entities) if (entity.components["Town/Building"]) entity.components["Town/Status"] = "paused"
  const workplace = file.world.entities.find((e: any) => e.components["Town/Building"]?.kind === "lumberjack" && !e.components["Town/Site"])
  assert.ok(workplace)
  workplace.components["Town/Status"] = "blocked"
  assert.equal(summarize(file.world).productiveWorkplaces, 1, "a full output store is not lost production capacity")
  for (const status of ["starved", "paused", "unstaffed", "unconnected"]) {
    workplace.components["Town/Status"] = status
    assert.equal(summarize(file.world).productiveWorkplaces, 0, status)
  }
})
test("presence grants and tiny repeat requests do not buy sustained-use facilities", () => {
  const tiny = Array.from({ length: 120 }, (_, day) => ({ day, use: { ...use(0), inputTokens: 1 } }))
  const a = engagementOf(tiny, 119)
  assert.equal(a.qualifyingWeeks, 0); assert.equal(a.commitment, 0)
  assert.ok(a.contribution30 < .001)
  const boundary = engagementOf([{ day: 3, use: use(7) }, { day: 4, use: use(7) }], 4)
  assert.equal(boundary.lifetimeWeeks, 2)
  assert.equal(boundary.commitment, 0, "two calls across midnight Sunday/Monday are not long-term use")
})
test("usage stays additive, future data is ignored and earned commitment survives a break", () => {
  const one = engagementOf([{ day: 0, use: use(10) }], 10)
  const split = engagementOf([{ day: 0, use: use(4) }, { day: 0, use: use(6) }], 10)
  assert.deepEqual(split, one)
  const ledger = Array.from({ length: 12 }, (_, n) => ({ day: n * 7, use: use(10) }))
  const loyal = engagementOf(ledger, 77)
  assert.equal(loyal.commitment, 4); assert.equal(loyal.qualifyingWeeks, 12)
  assert.equal(engagementOf([...ledger, { day: 400, use: use(10000) }], 77).commitment, 4)
  const resting = engagementOf(ledger, 200)
  assert.equal(resting.contribution30, 0); assert.equal(resting.qualifyingWeeks, 0)
  assert.equal(resting.commitment, 4, "earned facilities never decay with a rolling engagement window")
})
test("sustained-use rewards change actual town-hall and workshop geometry even at the housing cap", () => {
  const original = { ...townHints }
  const doors = { right: true, left: true, backRight: true, backLeft: true }
  try {
    const base = developmentOf(30_000)
    Object.assign(townHints, base)
    const hall = JSON.stringify(renewalBuilding("townhall", 2, doors))
    const workshop = JSON.stringify(renewalBuilding("smithy", 0, doors))
    Object.assign(townHints, developmentOf(30_000, 1))
    assert.notEqual(JSON.stringify(renewalBuilding("townhall", 2, doors)), hall)
    assert.notEqual(JSON.stringify(renewalBuilding("smithy", 0, doors)), workshop)
    // Even after size caps, every permanent commitment level must remain visible.
    for (const kind of ["townhall", "smithy"] as const) {
      const models = Array.from({ length: 5 }, (_, commitment) => {
        Object.assign(townHints, developmentOf(1_000_000_000, commitment))
        return JSON.stringify(renewalBuilding(kind, 2, doors).faces)
      })
      assert.equal(new Set(models).size, 5, `${kind} keeps all four facility rewards visible`)
    }
  } finally { Object.assign(townHints, original) }
})
test("v8 save reconciliation adds permanent facilities without moving or recreating homes", () => {
  const text = readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8")
  const old = JSON.parse(text)
  const renewed = advance({ seed: 8721, save: text, points: 40, growthMinutes: 180, budgetMinutes: 0, commitment: 3, savedAt: 0 })
  const current = JSON.parse(renewed.save)
  assert.equal(current.format, old.format); assert.equal(current.version, old.version)
  assert.deepEqual(current.world.entities, old.world.entities)
  assert.equal(current.agDevelopment.commitment, 3)
  const repeat = advance({ seed: 8721, save: renewed.save, points: 40, growthMinutes: 180, budgetMinutes: 0, savedAt: 0 })
  assert.deepEqual(JSON.parse(repeat.save).agDevelopment, current.agDevelopment, "missing older-caller metadata cannot remove earned facilities")
})
