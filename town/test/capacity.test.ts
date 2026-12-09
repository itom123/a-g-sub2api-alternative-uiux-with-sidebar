import assert from "node:assert/strict"
import { test } from "node:test"
import { capacityAdoption } from "../src/capacity.ts"
import { infillPlots, infillRoad, connectedStreets } from "../src/infill.ts"
import { read } from "../src/mayor.ts"
import { headless } from "../inkline/src/game/headless.ts"
import { CHARTER } from "../src/engine.ts"
import { GridBuilder, DIRS, key, useAt } from "../inkline/src/game/world/grid.ts"
import { homesFor, householdsFor, minutesFor } from "../src/tiers.ts"
import { maintain, upkeepFor } from "../src/upkeep.ts"

test("capacity follows usage beyond the released limit with enough construction for service lanes", () => {
  for (const [points, homes] of [[30000, 240], [31135.547, 246], [35000, 267], [45000, 320]]) {
    assert.equal(homesFor(points!), homes)
    assert.ok(minutesFor(points!) > 180)
  }
  assert.equal(homesFor(1e9), 320)
  assert.equal(minutesFor(1e9), 300)
  assert.equal(minutesFor(15000), 85)
})

test("expansion never retrospectively charges old years at a larger size", () => {
  const ledger = [{ day: 0, points: 45000 }]
  // Everything before adoption is exactly the immutable 240-home law.
  const legacy = maintain(ledger, 150, 1000)
  const adoption = maintain(ledger, 150, 150)
  assert.equal(adoption.points, legacy.points)
  assert.ok(adoption.kept >= legacy.kept)
  // Households (ag-town-18): the large city's districts on top of the core's 320 homes.
  assert.equal(adoption.earned - legacy.earned, householdsFor(45000) - 240)
  assert.ok(Math.abs(adoption.granary - legacy.granary) < 1e-8, "the empty historical granary is not charged a fictional expansion")
  const fed = maintain(ledger, 0, 0)
  assert.equal(fed.upkeep, upkeepFor(householdsFor(45000)))
  assert.deepEqual(maintain(ledger, 150, 150), adoption, "replay is idempotent")
  assert.notDeepEqual(maintain(ledger, 150), adoption, "the control catches retroactive expanded upkeep")
  const abandoned = maintain(ledger, 10000, 10000)
  assert.equal(abandoned.condition, "abandoned", "capacity adoption cannot revive an unfed abandoned city")
  assert.ok(abandoned.kept < 1)
})

test("capacity adoption is permanent and unknown fields survive; malformed dates fail closed", () => {
  assert.deepEqual(capacityAdoption(undefined, 20795), { version: 1, adoptedDay: 20795 })
  assert.deepEqual(capacityAdoption({ version: 1, adoptedDay: 20795, future: true }, 20820), { version: 1, adoptedDay: 20795, future: true })
  for (const bad of [null, [], {}, {version:2,adoptedDay:1}, {version:1,adoptedDay:1.5}, {version:1,adoptedDay:"1"}, {version:1,adoptedDay:Infinity}])
    assert.throws(() => capacityAdoption(bad, 2), /capacity adoption/)
})

test("infill opens actual frontage from the seat, preserving occupied cells and resources", () => {
  const w = read(headless({ ...CHARTER, seed: 4242 }).snapshot())
  const builder = new GridBuilder("1".repeat(4096))
  // An otherwise occupied town with one empty pocket: the only route goes around a rock.
  builder.use.fill("building")
  for (let y = 1; y < 9; y++) for (let x = 1; x < 12; x++) builder.use[key(x,y)] = "empty"
  builder.use[key(4,3)] = "rock"
  builder.use[key(9,7)] = "water"
  builder.use[key(2,2)] = "road"
  builder.use[key(2,3)] = "road"
  builder.use[key(10,8)] = "road" // disconnected roads cannot grant frontage
  const world = { ...w, grid: builder.value(), buildings: [{kind:"townhall" as const,tile:{x:3,y:2,size:1},status:"working",site:false,nearby:0,level:0,works:true}] }
  assert.ok(connectedStreets(world).has(key(2,2)))
  assert.ok(!connectedStreets(world).has(key(10,8)))
  assert.ok(!infillPlots(world).some(p => p.x===11 && p.y===8))
  const path = infillRoad(world)
  assert.ok(path.length > 0 && path.length <= 8)
  const old = [...builder.use], connected = new Set(connectedStreets(world))
  for (const p of path) {
    assert.ok(["empty","tree"].includes(useAt(world.grid,p.x,p.y)))
    assert.ok(DIRS.some(d=>connected.has(key(p.x+d.x,p.y+d.y))))
    connected.add(key(p.x,p.y)); builder.use[key(p.x,p.y)]="road"
  }
  assert.equal(builder.use[key(4,3)], "rock")
  assert.equal(builder.use[key(9,7)], "water")
  assert.ok(old.every((u,k)=>["empty","tree"].includes(u)||builder.use[k]===u))
  assert.ok(infillPlots(world).some(p=>path.some(r=>Math.abs(r.x-p.x)+Math.abs(r.y-p.y)===1)))
})
