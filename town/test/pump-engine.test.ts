import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { advance } from "../src/engine.ts"
import { settleEnvironment } from "../src/environment.ts"
import { developmentOf } from "../src/development.ts"
import { pumpStock } from "../src/pump-supply.ts"
import { SAVE_WRITER_VERSION } from "../src/save-writer.ts"

const make = (fuel: number) => {
  const file = JSON.parse(readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8"))
  const stores = file.world.entities.filter((e: { components: Record<string, unknown> }) => e.components["Town/Inventory"])
  for (const e of stores) { e.components["Town/Inventory"].stock.wood = 0; e.components["Town/Inventory"].stock.tools = 0 }
  const hall = stores.find((e: { components: Record<string, unknown> }) => e.components["Town/TownHall"] !== undefined)
  hall.components["Town/Inventory"].stock.wood = fuel; hall.components["Town/Inventory"].stock.tools = 10
  hall.components["Town/Inventory"].accepts = ["wood", "tools"]; hall.components["Town/Inventory"].cap = 100
  hall.components["Town/Upgraded"] = { level: 2 }
  delete hall.components["Town/Works"]
  for (const entity of file.world.entities) delete entity.components["Town/Paused"]
  const state = settleEnvironment(undefined, 8721, 20700, [0, 0], file.world, developmentOf(35_000))
  assert.ok(state.sites.length > 0, "real saved mines, not a fabricated engine stub")
  file.agEnvironment = { ...state, sites: state.sites.map(s => ({ ...s, water: 10, stopped: true })) }
  return file
}
const input = { seed: 8721, points: 35_000, growthMinutes: 300, keptHomes: 320, budgetMinutes: 0, purse: 0, savedAt: 0, day: 20701, weatherFrom: 20701 }

test("actual engine commits water cursor and exact physical debits together; the same-day retry spends nothing", () => {
  const file = make(1), before = pumpStock(file.world)
  const out = advance({ ...input, save: JSON.stringify(file) })
  const next = JSON.parse(out.save), after = pumpStock(next.world)
  // Pump debits need writer 16 or later; the save carries the current writer, which stamps its own.
  assert.equal(next.agCompatibility.minimumWriter, SAVE_WRITER_VERSION)
  assert.ok(next.agCompatibility.minimumWriter >= 16)
  assert.ok(next.agEnvironment.supply.fuelUsed > 0)
  assert.equal(before.wood - after.wood, next.agEnvironment.supply.fuelIssued)
  assert.equal(before.tools - after.tools, next.agEnvironment.supply.toolsIssued)
  assert.equal(out.spent, 0)
  const retried = JSON.parse(advance({ ...input, save: out.save }).save)
  assert.deepEqual(retried.agEnvironment.supply, next.agEnvironment.supply)
  assert.deepEqual(pumpStock(retried.world), after)
  const positions = (f: typeof file) => f.world.entities.map((e: { id: number; components: Record<string, unknown> }) => [e.id, e.components["Town/Tile"]])
  assert.deepEqual(positions(next), positions(file), "no buildings or earned land are moved to pay for pumps")
})

test("arriving real supplies are not backdated; a same-day delivery retry cannot double the fuel", () => {
  const file = make(0)
  const out = advance({ ...input, save: JSON.stringify(file), deliveries: [{ id: "synthetic-pump-fuel", good: "wood", amount: 1 }] })
  const next = JSON.parse(out.save)
  assert.equal(next.agEnvironment.supply.fuelUsed, 0)
  assert.equal(pumpStock(next.world).wood, 1)
  const replay = advance({ ...input, save: JSON.stringify(file), deliveries: [{ id: "synthetic-pump-fuel", good: "wood", amount: 1 }] })
  assert.equal(pumpStock(JSON.parse(replay.save).world).wood, 1, "a failed database commit retries from the same original save")
  const retry = advance({ ...input, save: out.save }) // committed receipt is removed by the Go outbox transaction
  assert.equal(pumpStock(JSON.parse(retry.save).world).wood, 1)
  const later = JSON.parse(advance({ ...input, day: 20702, weatherFrom: 20702, save: retry.save }).save)
  assert.ok(later.agEnvironment.supply.fuelUsed > 0)
  assert.ok(pumpStock(later.world).wood < 1)
})
