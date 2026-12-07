import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { advance } from "../src/engine.ts"

const fixture = readFileSync(new URL("./fixtures/legacy-v8-town.json", import.meta.url), "utf8")
const prepare = () => {
  const file = JSON.parse(fixture)
  const stores = file.world.entities.filter((e: any) => e.components["Town/Storage"] && e.components["Town/Inventory"])
  // Give an existing non-hall workplace a synthetic warehouse inventory: no new IDs or tiles.
  const warehouse = file.world.entities.find((e: any) => e.components["Town/Building"] && !e.components["Town/TownHall"])
  assert.ok(warehouse)
  warehouse.components["Town/Storage"] = {}
  warehouse.components["Town/Inventory"] = structuredClone(stores[0].components["Town/Inventory"])
  stores.push(warehouse)
  assert.ok(stores.length >= 2)
  for (const e of stores) e.components["Town/Inventory"] = { ...e.components["Town/Inventory"],
    stock: Object.fromEntries(Object.keys(e.components["Town/Inventory"].stock).map(g => [g, 0])), cap: 10, accepts: ["wool"] }
  const run = (input: Record<string, unknown>) => advance({ seed: file.world.resources["Town/Charter"].seed,
    save: JSON.stringify(file), points: 40, growthMinutes: 0, budgetMinutes: 0, ...input })
  return { file, stores, run }
}
const stock = (save: string, good: string) => JSON.parse(save).world.entities
  .filter((e: any) => e.components["Town/Storage"] && e.components["Town/Inventory"])
  .reduce((n: number, e: any) => n + (e.components["Town/Inventory"].stock[good] ?? 0), 0)

test("shipment receipts report only goods really admitted, across accepting warehouses", () => {
  const { file, stores, run } = prepare()
  for (const e of stores) e.components["Town/Inventory"].stock.wool = 10
  stores[0].components["Town/Inventory"].stock.wool = 7
  stores[1].components["Town/Inventory"].stock.wool = 8
  const before = JSON.parse(JSON.stringify(file.world.entities.map((e: any) => [e.id, e.components["Town/Tile"]])))
  const out = run({ deliveries: [{ id: "101", good: "wool", amount: 10 }] })
  assert.deepEqual(out.deliveries, [{ id: "101", amount: 5 }])
  assert.equal(stock(out.save, "wool"), stores.length * 10)
  assert.deepEqual(JSON.parse(out.save).world.entities.map((e: any) => [e.id, e.components["Town/Tile"] ?? null]), before)
  const full = advance({ seed: file.world.resources["Town/Charter"].seed, save: out.save,
    points: 40, growthMinutes: out.growthMinutes, budgetMinutes: 0, deliveries: [{ id: "101", good: "wool", amount: 5 }] })
  assert.deepEqual(full.deliveries, [], "the service retains the unreceived five; it is never silently clamped away")
  assert.equal(stock(full.save, "wool"), stock(out.save, "wool"))
  const incompatible = run({ deliveries: [{ id: "102", good: "fish", amount: 10 }] })
  assert.deepEqual(incompatible.deliveries, [], "a specialised store cannot receive goods it does not accept")
})

test("legacy outgoing goods debit all warehouses and report any unmet amount", () => {
  const { stores, run } = prepare()
  stores[0].components["Town/Inventory"].stock.wool = 3
  stores[1].components["Town/Inventory"].stock.wool = 7
  const out = run({ goods: { wool: -8 } })
  assert.deepEqual(out.goodsApplied, { wool: -8 })
  assert.equal(stock(out.save, "wool"), 2)
  const short = run({ goods: { wool: -20 } })
  assert.deepEqual(short.goodsApplied, { wool: -10 })
  assert.equal(stock(short.save, "wool"), 0)
})

test("a malformed or duplicate shipment aborts the engine call without a saved-world result", () => {
  const { run } = prepare()
  for (const amount of [-1, 0, 0.5, 1001, NaN]) assert.throws(() => run({ deliveries: [{ id: "101", good: "wool", amount }] }), /Invalid shipment/)
  assert.throws(() => run({ deliveries: [{ id: "101", good: "wool", amount: 1 }, { id: "101", good: "wool", amount: 1 }] }), /Invalid shipment/)
  assert.throws(() => run({ goods: { wool: -0.5 } }), /Invalid shipment/)
})
