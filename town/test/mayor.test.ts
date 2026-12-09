import assert from "node:assert/strict"
import { test } from "node:test"
import { advance, open } from "../src/engine.ts"
import { createMayor, read } from "../src/mayor.ts"
import { fedRules } from "../src/rules.ts"
import type { Edit } from "../inkline/src/game/edits.ts"

const rules = fedRules()
/** A town a few minutes into its founding (the engine is deterministic: every test starts from the same save). */
const founded = advance({ seed: 9, save: null, points: 2000, growthMinutes: 0, budgetMinutes: 6, savedAt: 0 })

/**
 * The official's first decision that places something, for the founded town cut to forty homes, with or
 * without its workplaces, coins and planks enough for anything. Trade and tax settings it makes on the way
 * are applied and it is asked again, as the engine does.
 */
const choice = (works: boolean): ReadonlyArray<Edit> => {
  const town = open(founded.save, rules)
  const w0 = read(town.snapshot())
  const gone = [...w0.homes.slice(40), ...(works ? [] : w0.buildings.filter((b) => b.kind !== "townhall"))]
  town.edit(...gone.map((b) => ({ type: "remove" as const, cell: { x: b.tile.x, y: b.tile.y } })))
  town.run(1)
  town.change((s) => {
    ;(s.resources["Town/Treasury"] as { coins: number }).coins = 50_000
    const hall = s.entities.find((e) => e.components["Town/TownHall"] !== undefined)!
    ;(hall.components["Town/Inventory"] as { stock: Record<string, number> }).stock.planks = 30
  })
  const mayor = createMayor({ rules, homesCap: 400 })
  let w = read(town.snapshot())
  assert.equal(w.homes.length, 40)
  assert.equal(w.buildings.some((b) => b.kind !== "townhall"), works)
  let edits = mayor.decide(w)
  for (let i = 0; i < 6 && edits.every((e) => e.type === "trade" || e.type === "tax" || e.type === "reserve"); i++) {
    town.edit(...edits)
    town.run(1)
    w = read(town.snapshot())
    edits = mayor.decide(w)
  }
  return edits
}

test("an official puts homes first while the town has its workplaces", () => {
  assert.ok(founded.summary.buildings - 1 >= 4, "the founded town has workplaces")
  const edits = choice(true)
  assert.ok(edits.some((e) => e.type === "homes"), JSON.stringify(edits))
  assert.ok(!edits.some((e) => e.type === "building"))
})

test("a town whose workplaces burned, fell or closed builds what it works with before more homes", () => {
  // On harsh land the spots for homes keep opening where homes burned or fell; homes first would take every
  // decision and the town would never put its workplaces back (a desert city ended with one).
  const edits = choice(false)
  assert.ok(edits.some((e) => e.type === "building"), JSON.stringify(edits))
  assert.ok(!edits.some((e) => e.type === "homes"))
})
