import assert from "node:assert/strict"
import { test } from "node:test"
import type { Snapshot } from "../inkline/src/game/headless.ts"
import { developmentOf } from "../src/development.ts"
import { settleEnvironment, type EnvironmentState } from "../src/environment.ts"
import { PUMP_FUEL_PER_WATER, PUMP_TOOLS_PER_WATER, pumpDebit, pumpStock, withdrawPumpSupply } from "../src/pump-supply.ts"

const day = 20700, development = developmentOf(35_000)
const world = (wood = 20, tools = 10, count = 2) => ({ entities: [
  ...Array.from({ length: count }, (_, i) => ({ id: 7 + i, components: {
    "Town/Building": { kind: "mine" }, "Town/Tile": { x: 24 + i * 4, y: 32, size: 2 }, "Town/Status": "working"
  } })),
  ...Array.from({ length: count }, (_, i) => ({ id: 100 + i, components: { "Town/Road": {}, "Town/Tile": { x: 25 + i * 4, y: 34, size: 1 } } })),
  { id: 200, components: { "Town/Inventory": { stock: { tools: Math.floor(tools / 2), wood: Math.floor(wood / 2) } } } },
  { id: 201, components: { "Town/Inventory": { stock: { tools: tools - Math.floor(tools / 2), wood: wood - Math.floor(wood / 2) } } } }
] }) as unknown as Snapshot
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`)
const wet = (w: Snapshot): EnvironmentState => {
  const base = settleEnvironment(undefined, 123, day, [0, 0], w, development)
  return { ...base, sites: base.sites.map(s => ({ ...s, water: 10, stopped: true })) }
}

test("multiple mines share scarce real stock; water, per-site bills and distributed debits reconcile", () => {
  const w = world(1, 10, 4), original = structuredClone(w), base = wet(w)
  const next = settleEnvironment(base, 123, day + 1, [0, 0], w, development)
  const debit = pumpDebit(base.supply, next.supply)
  const drained = next.sites.reduce((n, s) => n + s.totals.drained, 0)
  close(debit.wood, 1)
  close(next.supply!.fuelUsed, drained * PUMP_FUEL_PER_WATER)
  close(next.supply!.toolsUsed, drained * PUMP_TOOLS_PER_WATER)
  close(next.supply!.fuelIssued, next.supply!.fuelUsed + next.supply!.fuelCredit)
  close(next.supply!.toolsIssued, next.supply!.toolsUsed + next.supply!.toolsCredit)
  close(next.supply!.fuelUsed, next.sites.reduce((n, s) => n + (s.totals.fuelUsed ?? 0), 0))
  close(next.supply!.toolsUsed, next.sites.reduce((n, s) => n + (s.totals.toolsUsed ?? 0), 0))
  assert.ok(next.sites.every(s => s.totals.drained > 0), "proportional service, not first-mine priority")
  assert.deepEqual(w, original, "settlement only plans the debit")
  withdrawPumpSupply(w, debit)
  close(pumpStock(w).wood, 0); close(pumpStock(w).tools, 10 - debit.tools)
  assert.deepEqual(w.entities.slice(0, 4), original.entities.slice(0, 4))
  const retry = settleEnvironment(next, 123, day + 1, [0, 0], w, development)
  assert.deepEqual(pumpDebit(next.supply, retry.supply), { wood: 0, tools: 0 })
  assert.ok(retry.sites.every(s => s.fuel === false && !s.pumping))
})

test("empty fuel or tools cannot drain for free, and supplies restore real recovery without construction credit", () => {
  for (const [wood, tools] of [[0, 10], [20, 0]]) {
    const w = world(wood, tools), base = wet(w)
    const stopped = settleEnvironment(base, 123, day + 1, [0, 0], w, development)
    assert.equal(stopped.sites.reduce((n, s) => n + s.totals.drained, 0), 0)
    assert.deepEqual(pumpDebit(base.supply, stopped.supply), { wood: 0, tools: 0 })
    const replenished = world()
    const serviced = settleEnvironment(stopped, 123, day + 1, [0, 0], replenished, development)
    assert.ok(serviced.sites.every(s => s.tools && s.fuel))
    const recovered = settleEnvironment(serviced, 123, day + 4, [0, 0], replenished, development)
    assert.ok(recovered.sites.reduce((n, s) => n + s.totals.drained, 0) > 0)
    assert.ok(pumpDebit(serviced.supply, recovered.supply).wood > 0)
  }
})

test("legacy drainage adopts today without retroactive bills or changing its fixed substrate", () => {
  const w = world(), base = wet(w), { supply: _supply, ...legacy } = base
  const next = settleEnvironment(legacy, 999, day + 20, [0, 0], w, development)
  assert.deepEqual(next.profile, legacy.profile)
  assert.deepEqual(next.supply, { ...base.supply, adoptedDay: day + 20 })
  assert.ok(next.sites.some(s => s.totals.drained > 0), "existing unmetered hydrology remains compatible until adoption")
  assert.deepEqual(pumpDebit(undefined, next.supply), { wood: 0, tools: 0 })
})

test("daily and offline drainage spend the same finite shared inventory; retries do not spend it again", () => {
  const onceWorld = world(1), dailyWorld = world(1), base = wet(onceWorld)
  const once = settleEnvironment(base, 123, day + 12, [0, 0], onceWorld, development)
  withdrawPumpSupply(onceWorld, pumpDebit(base.supply, once.supply))
  let daily = base
  for (let d = day + 1; d <= day + 12; d++) {
    const next = settleEnvironment(daily, 123, d, [0, 0], dailyWorld, development)
    withdrawPumpSupply(dailyWorld, pumpDebit(daily.supply, next.supply))
    daily = next
  }
  close(daily.supply!.fuelUsed, once.supply!.fuelUsed)
  close(daily.supply!.toolsUsed, once.supply!.toolsUsed)
  for (const [i, site] of daily.sites.entries()) close(site.water, once.sites[i]!.water)
  close(pumpStock(onceWorld).wood, pumpStock(dailyWorld).wood)
  close(pumpStock(onceWorld).tools, pumpStock(dailyWorld).tools)
})

test("unsupported supply state and nonfinite inventory fail before any mutation; both debits validate atomically", () => {
  const w = world(), base = wet(w), original = structuredClone(w)
  for (const supply of [{ ...base.supply!, fuelUsed: NaN }, { ...base.supply!, toolsUsed: -1 },
    { ...base.supply!, adoptedDay: day + 100 }, { ...base.supply!, version: 2 }]) {
    assert.throws(() => settleEnvironment({ ...base, supply } as typeof base, 123, day + 1, [0, 0], w, development), /saved pump supply/)
  }
  assert.throws(() => withdrawPumpSupply(w, { wood: 1, tools: 100 }), /exceeds/)
  assert.deepEqual(w, original)
  assert.throws(() => pumpDebit({ ...base.supply!, fuelIssued: 4 }, base.supply), /Invalid pump supply debit/)
  w.entities.find(e => e.id === 200)!.components["Town/Inventory"].stock.wood = NaN
  assert.throws(() => pumpStock(w), /Invalid pump supply inventory/)
})
