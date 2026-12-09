import { test } from "node:test"
import assert from "node:assert/strict"
import { headless } from "../inkline/src/game/headless.ts"
import { GRID } from "../inkline/src/game/world/iso.ts"
import { CHARTER } from "../src/engine.ts"
import { drawnFacts, geographyOf, type GeographyFacts, type LandKind } from "../src/geography.ts"
import { applyLand, C, landPlanOf, landSummary, ROADS, SEA, VOID, WATER, type LandPlan } from "../src/landplan.ts"
import { layoutLand } from "../src/landlayout.ts"

const factsOf = (kind: LandKind): GeographyFacts => {
  if (kind === "farmland") return { version: 1, shares: { farmland: 0.6, plain: 0.3, forest: 0.1 }, river: false, coast: false, lake: false, elevation: 0.3, relief: 0.03 }
  for (let s = 0; s < 4000; s++) if (geographyOf(drawnFacts(s), s).kind === kind) return drawnFacts(s)
  throw new Error(`no drawn land of kind ${kind}`)
}
const fresh = (seed = 7) => headless({ ...CHARTER, seed }).snapshot()
type Snap = ReturnType<typeof fresh>
const tiles = (s: Snap, component: string) => s.entities.filter((e) => e.components[component] !== undefined && e.components["Town/Tile"] !== undefined)
const cellsOf = (s: Snap, component: string) => {
  const out = new Set<number>()
  for (const e of tiles(s, component)) {
    const t = e.components["Town/Tile"] as { x: number; y: number; size: number }
    for (let dy = 0; dy < t.size; dy++) for (let dx = 0; dx < t.size; dx++) out.add((t.y + dy) * GRID + t.x + dx)
  }
  return out
}
const groups = (cells: string, codes: string) => {
  const seen = new Set<number>()
  let n = 0
  for (let k = 0; k < GRID * GRID; k++) {
    if (!codes.includes(cells[k]!) || seen.has(k)) continue
    n += 1
    const stack = [k]
    seen.add(k)
    while (stack.length) {
      const c = stack.pop()!
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        const x = (c % GRID) + dx, y = Math.floor(c / GRID) + dy
        if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue
        const m = y * GRID + x
        if (codes.includes(cells[m]!) && !seen.has(m)) { seen.add(m); stack.push(m) }
      }
    }
  }
  return n
}
/** A built-up block of homes and a street south-west of the hall, where a plain's river would like to run. */
const settle = (s: Snap) => {
  const add = (x: number, y: number, components: Record<string, unknown>) => {
    s.entities.push({ id: s.nextEntity, components: { "Town/Tile": { x, y, size: 1 }, ...components } })
    s.nextEntity += 1
  }
  const mask = (s.resources["Town/Land"] as { mask: string }).mask
  const free = (x: number, y: number) => mask[y * GRID + x] === "1" && !s.entities.some((e) => { const t = e.components["Town/Tile"] as { x: number; y: number; size: number } | undefined; return t && x >= t.x && x < t.x + t.size && y >= t.y && y < t.y + t.size })
  const homes: Array<[number, number]> = []
  for (let y = 18; y < 46; y += 3) for (let x = 14; x < 50; x += 3) {
    if (!free(x, y) || Math.hypot(x - 31.5, y - 31.5) < 9) continue
    add(x, y, { "Town/House": { tier: 1, residents: 4, food: 0, bread: 0, cloth: 0, faith: 0, furniture: 0, clock: 0 }, "Town/Risk": { fire: 0, health: 0, order: 0, thefts: 0 }, "Town/Condition": { value: 1000 } })
    homes.push([x, y])
    if (free(x + 1, y)) add(x + 1, y, { "Town/Road": {} })
  }
  return homes
}

test("the land plan is the same for the same town and land, and keeps what stands", () => {
  for (const kind of ["riverPlain", "mountain", "coast", "desert", "marsh", "forest", "hills", "plain", "farmland"] as const) {
    const geo = geographyOf(factsOf(kind), 7)
    const a = landPlanOf(geo, 7, fresh(), 2, null), b = landPlanOf(geo, 7, fresh(), 2, null)
    assert.equal(a.cells, b.cells, `${kind}: deterministic`)
    assert.deepEqual(a.terminals, b.terminals)
    const s = fresh()
    const built = new Map([...tiles(s, "Town/Building"), ...tiles(s, "Town/Road")].map((e) => [e.id, JSON.stringify(e.components["Town/Tile"])]))
    applyLand(s, a, null)
    for (const [id, tile] of built) assert.equal(JSON.stringify(s.entities.find((e) => e.id === id)?.components["Town/Tile"]), tile, `${kind}: entity ${id} kept`)
    // The mask: sea is off the land, ground nothing stands on is "2", the rest stays land.
    const mask = (s.resources["Town/Land"] as { mask: string }).mask
    for (let k = 0; k < GRID * GRID; k++) {
      if (a.base[k] !== "1") { assert.equal(mask[k], a.base[k]); continue }
      const c = a.cells[k]!
      assert.equal(mask[k], SEA.has(c) ? "0" : VOID.has(c) ? "2" : "1", `${kind}: mask at ${k} (${c})`)
    }
    // Nothing natural stands on ground nothing stands on (it would make the cell buildable again).
    for (const k of [...cellsOf(s, "Town/Tree"), ...cellsOf(s, "Town/Rock"), ...cellsOf(s, "Town/Water")]) if (a.base[k] === "1") assert.ok(!VOID.has(a.cells[k]!) || a.quarries.some((q) => q.y * GRID + q.x === k), `${kind}: nothing natural on void ${k}`)
  }
})

test("a river is one continuous channel, bridged where streets cross it, and never under a home", () => {
  const s = fresh()
  const homes = settle(s)
  const geo = geographyOf(factsOf("riverPlain"), 7)
  const plan = landPlanOf(geo, 7, s, 4, null)
  assert.equal(groups(plan.cells, "~="), 1, "one channel across the square")
  for (const [x, y] of homes) assert.ok(![C.river, C.bridge, C.sea].includes(plan.cells[y * GRID + x] as never), `home at ${x},${y} kept dry`)
  const roadsBefore = cellsOf(s, "Town/Road")
  applyLand(s, plan, null)
  const roadsAfter = cellsOf(s, "Town/Road"), water = cellsOf(s, "Town/Water")
  for (const k of roadsBefore) assert.ok(roadsAfter.has(k), "every road kept")
  for (let k = 0; k < GRID * GRID; k++) {
    if (plan.base[k] !== "1") continue
    if (plan.cells[k] === C.bridge) assert.ok(roadsAfter.has(k) && !water.has(k), "a bridge carries a road, not water")
    if (plan.cells[k] === C.river) assert.ok(water.has(k), "the river is water")
  }
  assert.ok(landSummary(plan).bridges >= 1)
})

test("terminals fit their craft: a river wharf's barge floats, a harbour's course clears its mole, a mountain has neither", () => {
  const floats = (plan: LandPlan, ok: (c: string) => boolean) => {
    const w = plan.terminals.water!
    for (let i = 1; i < w.fairway.length; i++) {
      const a = w.fairway[i - 1]!, b = w.fairway[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (!l) continue
      for (let t = 0; t <= l; t += 0.25) for (const s of [-w.vessel.beam / 2, 0, w.vessel.beam / 2]) {
        const px = a[0] + ((b[0] - a[0]) / l) * t - ((b[1] - a[1]) / l) * s, py = a[1] + ((b[1] - a[1]) / l) * t + ((b[0] - a[0]) / l) * s
        const x = Math.floor(px), y = Math.floor(py)
        if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue
        assert.ok(ok(plan.cells[y * GRID + x]!), `afloat at ${px.toFixed(2)},${py.toFixed(2)} (${plan.cells[y * GRID + x]})`)
      }
    }
  }
  const river = landPlanOf(geographyOf(factsOf("riverPlain"), 7), 7, fresh(), 2, null)
  assert.equal(river.terminals.water?.kind, "wharf")
  assert.equal(river.terminals.water?.vessel.length, 3.8)
  assert.ok((river.terminals.water?.narrowest ?? 0) >= 2)
  floats(river, (c) => c === C.river || c === C.bridge || c === C.lake)
  for (const q of river.terminals.water!.quay) assert.equal(river.cells[q.y * GRID + q.x], C.quay)
  const coast = landPlanOf(geographyOf(factsOf("coast"), 7), 7, fresh(), 2, null)
  assert.equal(coast.terminals.water?.on, "sea")
  floats(coast, (c) => c === C.sea || c === C.shallows)
  const mountain = landPlanOf(geographyOf(factsOf("mountain"), 7), 7, fresh(), 2, null)
  assert.equal(mountain.terminals.water, null)
  assert.equal(mountain.terminals.waterWhy, "noWater")
  assert.equal(mountain.terminals.airWhy, "land")
  // A hamlet has no airstrip yet; a town on level dry land does.
  assert.equal(landPlanOf(geographyOf(factsOf("plain"), 7), 7, fresh(), 1, null).terminals.airWhy, "tier")
  const strip = landPlanOf(geographyOf(factsOf("plain"), 7), 7, fresh(), 2, null).terminals.air
  assert.equal(strip?.kind, "airstrip")
  assert.equal(Math.round(Math.hypot(strip!.to[0] - strip!.from[0], strip!.to[1] - strip!.from[1]) + 1), 28)
})

test("the land is part of the town: a mountain town keeps to its valley floor, a coast town loses land to the sea", () => {
  const mountain = landSummary(landPlanOf(geographyOf(factsOf("mountain"), 7), 7, fresh(), 2, null))
  assert.ok(mountain.cells.ridge > mountain.cells.land * 0.25, `ridges take a large share (${mountain.cells.ridge})`)
  const coast = landSummary(landPlanOf(geographyOf(factsOf("coast"), 7), 7, fresh(), 2, null))
  assert.ok(coast.cells.sea > coast.cells.land * 0.08, `the sea takes part of the island (${coast.cells.sea})`)
  const plain = landSummary(landPlanOf(geographyOf(factsOf("plain"), 7), 7, fresh(), 2, null))
  assert.ok(plain.blocked < mountain.blocked)
})

test("a new land replaces the old: the old river's water is taken up, the mask restored", () => {
  const s = fresh()
  const river = landPlanOf(geographyOf(factsOf("riverPlain"), 7), 7, s, 2, null)
  applyLand(s, river, null)
  const desert = landPlanOf(geographyOf(factsOf("desert"), 7), 7, s, 2, river)
  applyLand(s, desert, river)
  const water = cellsOf(s, "Town/Water")
  for (let k = 0; k < GRID * GRID; k++) if (river.cells[k] === C.river && river.base[k] === "1" && !WATER.has(desert.cells[k]!) && desert.cells[k] !== C.lake) assert.ok(!water.has(k), `old river water at ${k} taken up`)
  assert.equal(desert.base, river.base, "the plan keeps the land's own mask")
  // The same land at a higher tier keeps its cells and grows its terminals.
  const again = landPlanOf(geographyOf(factsOf("desert"), 7), 7, s, 5, desert)
  assert.equal(again.key, desert.key)
  assert.equal(again.tier, 5)
})

test("districts stand on land the town can reach, every one joined to its streets", () => {
  for (const kind of ["riverPlain", "mountain", "coast"] as const) {
    const s = fresh()
    const plan = landPlanOf(geographyOf(factsOf(kind), 7), 7, s, 5, null)
    applyLand(s, plan, null)
    const quarters = Array.from({ length: 6 }, (_, i) => ({ kind: "blocks", households: 100, storeys: 5, ring: 1, slot: i }))
    const layout = layoutLand({ plan, mask: (s.resources["Town/Land"] as { mask: string }).mask, features: plan.features, entities: s.entities, quarters })
    assert.ok(layout.rects.every((r) => r !== null), `${kind}: every district placed`)
    assert.ok(layout.linked.districts.every(Boolean), `${kind}: every district joined`)
    for (const r of layout.rects) for (let y = Math.floor(r!.y0); y < Math.ceil(r!.y1); y++) for (let x = Math.floor(r!.x0); x < Math.ceil(r!.x1); x++)
      assert.ok([".", "g", "f", "t", "b"].includes(layout.at(x, y)), `${kind}: plot on settleable land at ${x},${y}`)
    if (plan.terminals.water) {
      const q = plan.terminals.water.quay[Math.floor(plan.terminals.water.quay.length / 2)]!
      assert.ok(layout.road(q.x, q.y), `${kind}: the quay is on the town's roads`)
      assert.ok(layout.routeToHall(q.x, q.y) !== null)
    }
    if (plan.terminals.air?.kind === "airfield") assert.equal(layout.linked.airfield, true, `${kind}: the airfield is joined`)
  }
})

test("roads the plan lays are real roads in the core", () => {
  const s = fresh()
  const plan = landPlanOf(geographyOf(factsOf("riverPlain"), 7), 7, s, 2, null)
  applyLand(s, plan, null)
  const roads = cellsOf(s, "Town/Road")
  for (let k = 0; k < GRID * GRID; k++) if (plan.base[k] === "1" && ROADS.has(plan.cells[k]!)) assert.ok(roads.has(k), `road at ${k}`)
})

test("craft move only where they float and never jump: vessels crab off, turn with room and follow the way; aircraft meet every phase", async () => {
  const { watersideOf } = await import("../src/landlayout.ts")
  const { afloat, airManoeuvre } = await import("../src/manoeuvre.ts")
  for (const kind of ["riverPlain", "coast", "marsh"] as const) {
    const s = fresh()
    const plan = landPlanOf(geographyOf(factsOf(kind), 7), 7, s, 4, null)
    applyLand(s, plan, null)
    const layout = layoutLand({ plan, mask: (s.resources["Town/Land"] as { mask: string }).mask, features: plan.features, entities: s.entities, quarters: [] })
    const side = watersideOf(plan, layout)
    if (!plan.terminals.water) continue
    assert.ok(side && side.manoeuvres.length > 0, `${kind}: a planned quay has a clear way out`)
    for (const m of side!.manoeuvres) for (const poses of [m.departure, m.arrival]) {
      for (const [i, p] of poses.entries()) {
        assert.ok(afloat(p, side!.hull, side!.wet), `${kind}: afloat at ${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        if (i) {
          const q = poses[i - 1]!
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) <= 0.35, `${kind}: no jump`)
          assert.ok(p.t >= q.t, `${kind}: time runs on`)
        }
      }
      // Departure starts at the berth; arrival ends there, lying as it lay.
    }
    for (const m of side!.manoeuvres) {
      assert.ok(Math.hypot(m.departure[0]!.x - side!.berth.x, m.departure[0]!.y - side!.berth.y) < 1e-9)
      assert.ok(Math.hypot(m.arrival.at(-1)!.x - side!.berth.x, m.arrival.at(-1)!.y - side!.berth.y) < 1e-9)
    }
  }
  // Aircraft: an airstrip's biplane and an airfield's twin, on every way out, never touching the hangar or the hut
  // (the whole silhouette, span and length, on the ground), never jumping, from and back to the stand.
  const { clearOf } = await import("../inkline/src/render/pixi3d/assets/apron.ts")
  const airs = [landPlanOf(geographyOf(factsOf("plain"), 7), 7, fresh(), 2, null).terminals.air!, landPlanOf(geographyOf(factsOf("riverPlain"), 7), 7, fresh(), 2, null).terminals.air!]
  const field = landPlanOf(geographyOf(factsOf("plain"), 7), 7, fresh(), 5, null).terminals.air
  if (field) airs.push(field)
  assert.ok(airs.some((a) => a.kind === "airstrip"))
  for (const air of airs) for (const bearing of [0, 1, 2, 3, -1, -2]) {
    const f = airManoeuvre(air, bearing)
    for (const poses of [f.departure, f.arrival]) for (const p of poses) if (p.z === 0)
      for (const box of [f.layout.hangar, f.layout.hut]) assert.ok(clearOf(p, air.aircraft, box, 0.1), `${air.kind}: the aircraft at ${p.x.toFixed(2)},${p.y.toFixed(2)} keeps clear of the hangar and the hut`)
    for (const poses of [f.departure, f.arrival]) for (let i = 1; i < poses.length; i++)
      assert.ok(Math.hypot(poses[i]!.x - poses[i - 1]!.x, poses[i]!.y - poses[i - 1]!.y) <= 0.8, "no jump between poses")
    assert.ok(Math.hypot(f.departure[0]!.x - f.stand.x, f.departure[0]!.y - f.stand.y) < 1e-9, "departs from its stand")
    assert.ok(Math.hypot(f.arrival.at(-1)!.x - f.stand.x, f.arrival.at(-1)!.y - f.stand.y) < 1e-9, "arrives back on its stand")
    assert.ok(Math.abs(Math.atan2(Math.sin(f.arrival.at(-1)!.heading - f.stand.heading), Math.cos(f.arrival.at(-1)!.heading - f.stand.heading))) < 1e-9, "turned as it stood")
    const touch = f.arrival.find((p) => p.t >= f.touchAt - 1e-9)!
    assert.equal(touch.z, 0, "the wheels touch at the arrival time")
    assert.ok(f.departure.find((p) => p.t >= f.rollAt + 1)!.z === 0, "rolling, still on the ground")
  }
})
