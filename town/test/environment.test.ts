import assert from "node:assert/strict"
import { test } from "node:test"
import type { Snapshot } from "../inkline/src/game/headless.ts"
import { developmentOf } from "../src/development.ts"
import { environmentRates, mineRate, settleEnvironment, substrateFor, waterBalance } from "../src/environment.ts"
import { weatherOn } from "../src/weather.ts"

const world = (mine = true) => ({ entities: [
  ...(mine ? [{ id: 7, components: { "Town/Building": { kind: "mine" }, "Town/Tile": { x: 24, y: 32, size: 2 }, "Town/Status": "working" } }] : []),
  { id: 8, components: { "Town/Inventory": { stock: { tools: 20, wood: 1000 } } } },
  { id: 9, components: { "Town/Road": {}, "Town/Tile": { x: 25, y: 34, size: 1 } } }
] }) as unknown as Snapshot
const weak = developmentOf(40), strong = developmentOf(15_000)
const wetDay = Array.from({ length: 366 }, (_, d) => 20_600 + d).find(d => weatherOn(d, 0, 0).sky === "downpour")!

test("saved coherent substrate is fixed by seed and survives later generation inputs", () => {
  assert.deepEqual(substrateFor(123), substrateFor(123))
  assert.notDeepEqual(substrateFor(123), substrateFor(124))
  const first = settleEnvironment(undefined, 123, wetDay, [0, 0], world(), weak)
  const adopted = settleEnvironment(first, 999, wetDay + 1, [0, 0], world(), weak)
  assert.deepEqual(adopted.profile, first.profile)
  assert.equal(first.sites[0]!.water, 0, "adoption does not replay an unseen flood")
  assert.throws(() => settleEnvironment({ ...first, profile: { ...first.profile, permeability: [] } }, 1, wetDay + 1, [0, 0], world(), weak))
})

test("mine water is conserved including pump discharge, seepage and recorded overflow", () => {
  for (let i = 0; i < 500; i++) {
    const input = { water: i % 13, capacity: 12, rain: i % 11, groundwater: .4, seepage: (i % 7) / 3, pump: i % 9, outlet: i % 6 }
    const b = waterBalance(input)
    assert.ok(Math.abs(input.water + input.rain + input.groundwater - b.water - b.drained - b.seeped - b.overflow) < 1e-8)
    assert.ok(b.water >= 0 && b.water <= 12)
    assert.ok(b.drained <= input.pump && b.drained <= input.outlet)
  }
  assert.throws(() => waterBalance({ water: NaN, capacity: 12, rain: 1, groundwater: 0, seepage: 0, pump: 0, outlet: 0 }))
})

test("actual rain, earned pumps and power change retained mine water and working capacity", () => {
  let exposed = settleEnvironment(undefined, 123, wetDay, [0, 0], world(), weak)
  let protectedMine = settleEnvironment(undefined, 123, wetDay, [0, 0], world(), strong)
  const wet = settleEnvironment(exposed, 123, wetDay + 1, [0, 0], world(), weak)
  const drained = settleEnvironment(protectedMine, 123, wetDay + 1, [0, 0], world(), strong)
  assert.ok(wet.sites[0]!.water > drained.sites[0]!.water)
  assert.ok(drained.sites[0]!.totals.drained > 0)
  for (let d = wetDay + 1; d < wetDay + 30; d++) {
    exposed = settleEnvironment(exposed, 123, d, [0, 0], world(), weak)
    protectedMine = settleEnvironment(protectedMine, 123, d, [0, 0], world(), strong)
  }
  assert.ok(exposed.sites[0]!.totals.overflow > 0, "a sequence of wet days can exceed an unprotected sump")
  assert.ok(protectedMine.sites[0]!.totals.drained > exposed.sites[0]!.totals.drained)
  assert.ok(protectedMine.sites[0]!.rate > exposed.sites[0]!.rate)
})

test("blackouts, missing tools and blocked outlets cannot pump imaginary water", () => {
  const base = settleEnvironment(undefined, 123, wetDay, [0, 0], world(), strong)
  for (const patch of [{ powered: false }, { tools: false }, { connected: false }, { outletCapacity: 0 }]) {
    const cut = { ...base, sites: base.sites.map(s => ({ ...s, ...patch })) }
    const next = settleEnvironment(cut, 123, wetDay + 1, [0, 0], world(), strong)
    assert.equal(next.sites[0]!.totals.drained, 0)
    assert.ok(next.sites[0]!.water > 0)
  }
})

test("stop/reopen thresholds prevent a mine flickering on the same water line", () => {
  assert.equal(mineRate(8.7, 12, false).rate, 0)
  assert.equal(mineRate(6, 12, true).rate, 0)
  assert.ok(mineRate(3, 12, true).rate > 0)
  assert.equal(mineRate(6, 12, false).rate, .35)
})

test("read frequency, retry and bounded offline settlement preserve the same saved water", () => {
  const base = settleEnvironment(undefined, 123, wetDay, [0, 0], world(), weak)
  const once = settleEnvironment(base, 123, wetDay + 20, [0, 0], world(), weak)
  let daily = base
  for (let d = wetDay + 1; d <= wetDay + 20; d++) daily = settleEnvironment(daily, 123, d, [0, 0], world(), weak)
  assert.deepEqual(daily, once)
  assert.deepEqual(settleEnvironment(once, 123, wetDay + 20, [0, 0], world(), weak), once)
  assert.deepEqual(environmentRates(once, wetDay + 20), { 7: once.sites[0]!.rate })
  assert.deepEqual(environmentRates(once, wetDay - 100), {})
  const offline = settleEnvironment(base, 123, wetDay + 100, [0, 0], world(), weak)
  assert.equal(offline.skippedDays, 70)
  assert.throws(() => settleEnvironment(base, 123, wetDay - 1, [0, 0], world(), weak))
})

test("new sites receive no backdated rain and the legacy world is never changed", () => {
  const oldWorld = world(false), original = structuredClone(oldWorld)
  const base = settleEnvironment(undefined, 123, wetDay, [0, 0], oldWorld, strong)
  const added = settleEnvironment(base, 123, wetDay + 5, [0, 0], world(), strong)
  assert.equal(added.sites[0]!.water, 0)
  assert.equal(added.sites[0]!.totals.rain, 0)
  assert.deepEqual(oldWorld, original)
})

test("same-version future environment extensions are carried through the writer", () => {
  const state = settleEnvironment(undefined, 123, wetDay, [0, 0], world(), weak)
  const extended = { ...state, futureRiver: { height: 17 }, sites: state.sites.map(s => ({ ...s, futurePump: { serial: 'synthetic' }, totals: { ...s.totals, futureDischarge: 9 } })) }
  const saved = settleEnvironment(extended, 123, wetDay + 1, [0, 0], world(), weak) as unknown as typeof extended
  assert.deepEqual(saved.futureRiver, extended.futureRiver)
  assert.deepEqual(saved.sites[0]!.futurePump, extended.sites[0]!.futurePump)
  assert.equal(saved.sites[0]!.totals.futureDischarge, 9)
})

test("a paused status cannot hide a physically disconnected drainage site", () => {
  const disconnected = world()
  disconnected.entities = disconnected.entities.filter(e => e.components['Town/Road'] === undefined)
  disconnected.entities[0]!.components['Town/Status'] = 'paused'
  const state = settleEnvironment(undefined, 123, wetDay, [0, 0], disconnected, strong)
  assert.equal(state.sites[0]!.connected, false)
  assert.equal(state.sites[0]!.reason, 'unconnected')
})

test("heavier earned drainage never loses production capacity across seed and weather cohorts", () => {
  for (const seed of [11, 123, 8721, 99_901, 0xfffffff]) for (const area of [[0, 0], [1, 2], [2, 1]] as const) {
    const levels = [40, 150, 1500, 15000].map(points => ({ development: developmentOf(points), state: settleEnvironment(undefined, seed, wetDay, area, world(), developmentOf(points)), work: 0 }))
    for (let d = wetDay + 1; d <= wetDay + 120; d++) for (const cohort of levels) {
      cohort.state = settleEnvironment(cohort.state, seed, d, area, world(), cohort.development)
      cohort.work += cohort.state.sites[0]!.rate
    }
    for (let i = 1; i < levels.length; i++) assert.ok(levels[i]!.work >= levels[i - 1]!.work,
      `seed ${seed} area ${area}: heavier earned equipment cannot worsen the same exposure`)
  }
})
