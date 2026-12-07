/** Reading a town for people: one building or home (`inspect`) and the whole town (`ledger`). */
import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { advance } from "../src/engine.ts"
import { inspect, ledger, sectorOf, type WorldData } from "../src/inspect.ts"
import { goodIds, home, kinds, type KindId } from "../inkline/src/game/content/index.ts"

// The synthetic v7 fixture, grown once by the engine as AG grows a town.
const fixture = readFileSync(new URL("./fixtures/legacy-v7-town.json", import.meta.url), "utf8")
const grown = advance({ seed: 8721, save: fixture, points: 40, growthMinutes: 5.941383916507874, budgetMinutes: 8, savedAt: 0 })
const world = JSON.parse(grown.save).world as WorldData

test("the ledger counts the town as the engine's own census does", () => {
  const census = world.resources["Town/Census"] as { homes: number; settlers: number; citizens: number; jobs: number; employed: number }
  const l = ledger(world)
  assert.equal(l.homes, census.homes)
  assert.equal(l.people.settlers, census.settlers)
  assert.equal(l.people.citizens, census.citizens)
  assert.equal(l.labour.jobs, census.jobs)
  assert.equal(l.labour.employed, census.employed)
  assert.ok(l.homes > 0 && l.people.total > 0, "the fixture town has people")
  const workplaces = world.entities.filter((e) => e.components["Town/Building"] !== undefined && e.components["Town/Site"] === undefined && e.components["Town/Rising"] === undefined).length
  assert.equal(l.sectors[1] + l.sectors[2] + l.sectors[3], workplaces, "every workplace is in one sector")
  assert.equal(Object.values(l.works).reduce((a, b) => a + b, 0), workplaces, "and doing one thing")
  // The stores are what the engine reports the town holds.
  const stock = (grown.summary as unknown as { stock: Record<string, number> }).stock
  for (const g of goodIds) assert.equal(l.stores.find((s) => s.good === g)?.amount ?? 0, Math.round(stock[g] ?? 0), g)
  for (const n of l.needs) assert.ok(n.met >= 0 && n.met <= n.of, n.need)
  assert.ok(l.spirit >= -100 && l.spirit <= 100)
})

test("every building and home reads finitely, in its tier's needs and its kind's sector", () => {
  let buildings = 0, homes = 0
  for (const e of world.entities) {
    const read = inspect(world, e.id)
    if (e.components["Town/Building"] !== undefined) {
      assert.equal(read?.type, "building")
      if (read?.type !== "building") continue
      buildings += 1
      assert.equal(read.sector, sectorOf[read.kind])
      assert.ok(kinds[read.kind])
      for (const v of [read.condition, read.fire, read.health, read.order]) assert.ok(v >= 0 && v <= 1)
      if (read.makes) assert.ok(read.makes.progress >= 0 && read.makes.progress <= 1 && read.makes.seconds > 0)
      if (read.staff) assert.ok(read.staff.assigned <= read.staff.needed || read.staff.needed === 0)
    }
    if (e.components["Town/House"] !== undefined) {
      assert.equal(read?.type, "home")
      if (read?.type !== "home") continue
      homes += 1
      assert.deepEqual(read.needs.map((n) => n.need), [...home.tiers[read.tier].needs])
      for (const n of read.needs) assert.ok(n.left >= 0 && n.left <= 1 && n.met === n.left > 0)
      assert.equal(read.crew, read.tier === 1 ? "settlers" : "citizens")
    }
  }
  assert.ok(buildings > 0 && homes > 0)
  const hall = world.entities.find((e) => e.components["Town/TownHall"] !== undefined)
  const read = hall && inspect(world, hall.id)
  assert.ok(read?.type === "building" && read.hall && read.kind === "townhall")
  assert.equal(inspect(world, -1), null, "nothing there, nothing read")
  const tree = world.entities.find((e) => e.components["Town/Tree"] !== undefined)
  if (tree) assert.equal(inspect(world, tree.id), null, "trees are not read")
})

test("every kind has a sector, and each sector has kinds", () => {
  for (const id of Object.keys(kinds) as Array<KindId>) assert.ok([1, 2, 3].includes(sectorOf[id]), id)
  for (const s of [1, 2, 3]) assert.ok(Object.values(sectorOf).includes(s as 1 | 2 | 3))
})
