import assert from "node:assert/strict"
import { test } from "node:test"
import { Traffic, type TrafficJourney } from "../inkline/src/render/pixi3d/traffic.ts"
import { bridgeHints, roadUser } from "../inkline/src/render/pixi3d/assets/period.ts"

// A river along y = 5.5 with a bascule leaf over its cells (10, 5) and (10, 6), hinged at y = 5, and a road across it
// along x = 10.5. The barge berths beside the leaf, its hull reaching within half a cell of it.
const leafCells = [{ x: 10, y: 5 }, { x: 10, y: 6 }]
const road: Array<[number, number]> = Array.from({ length: 29 }, (_, i) => [10.5, i - 4] as [number, number])
const east = Array.from({ length: 200 }, (_, i) => ({ x: 8 + i * 0.1, y: 5.5, z: 0, heading: 0, t: i * 0.3 }))
// A way that leaves westward, never under the leaf.
const west = Array.from({ length: 120 }, (_, i) => ({ x: 8 - i * 0.1, y: 5.5, z: 0, heading: Math.PI, t: i * 0.3 }))
const back = (poses: typeof east) => poses.map((p, i) => ({ ...poses[poses.length - 1 - i]!, t: p.t, heading: poses[poses.length - 1 - i]!.heading + Math.PI }))
const water = {
  kind: "wharf" as const, on: "river" as const, berth: { x: 8, y: 5.5, heading: 0 }, vessel: { length: 3.8, beam: 0.8 },
  manoeuvres: [{ departure: east, arrival: back(east), bearing: 0 }, { departure: west, arrival: back(west), bearing: Math.PI }],
  road,
  leaves: [{ asset: { faces: [], strokes: [] } as never, hinge: { x: 10.5, y: 5, z: 13 }, axis: "x" as const, toward: 1 as const, cells: leafCells, gates: [[10.5, 4.25], [10.5, 7.75]] as Array<[number, number]> }]
}
const air = {
  kind: "airfield" as const,
  flight: () => ({ departure: [{ x: 0, y: 0, z: 0, heading: 0, t: 0 }, { x: 1, y: 0, z: 0, heading: 0, t: 10 }, { x: 9, y: 0, z: 60, heading: 0, t: 20 }], arrival: [{ x: 9, y: 0, z: 60, heading: Math.PI, t: 0 }, { x: 1, y: 0, z: 0, heading: Math.PI, t: 10 }, { x: 0, y: 0, z: 0, heading: Math.PI, t: 20 }], rollAt: 10, touchAt: 10, stand: { x: 0, y: 0, heading: 0 } }),
  stand: { x: 0, y: 0, heading: 0 },
  road: [[0, 0], [0, 10]] as Array<[number, number]>
}
const onLeaf = (x: number, y: number) => leafCells.some((c) => Math.floor(x) === c.x && Math.floor(y) === c.y)
const T0 = 1_000_000_000

test("a leaf rises ahead of a hull that must pass under it, even while it is loading, and never for a way that passes beside it", () => {
  const run = (bearing: number) => {
    const traffic = new Traffic(water as never, null)
    traffic.setJourneys([{ id: "out", mode: "water", out: true, departsAt: T0 - 3_600_000, movesAt: T0 + 20_000, movedAt: T0 + 3_600_000, arrivesAt: T0 + 7_200_000, bearing }])
    const angles: Array<[number, number]> = []
    for (let now = T0; now <= T0 + 90_000; now += 50) { traffic.update(now); angles.push([(now - T0 - 20_000) / 1000, traffic.probe().leaves[0]!]) }
    return angles
  }
  const eastward = run(0)
  const opens = eastward.find(([, a]) => a > 0.001)![0]
  // The hull's bow is over the leaf 0.3 s after casting off: the leaf starts six seconds before that, while loading.
  assert.ok(opens >= -5.5 && opens <= -5.3, `it starts rising while the barge is still loading (${opens})`)
  assert.ok(eastward.find(([t]) => t >= 0.3)![1] > 1.25, "fully up before the hull reaches it")
  for (let i = 1; i < eastward.length; i++) assert.ok(Math.abs(eastward[i]![1] - eastward[i - 1]![1]) < 0.05, "it swings, never jumps")
  assert.ok(eastward.at(-1)![1] < 0.001, "down again once the hull has passed")
  assert.ok(run(Math.PI).every(([, a]) => a < 0.001), "a way that never goes under the leaf leaves it down")
})

test("a lorry that comes to a lifted leaf stops short of it, waits on its own side and goes on from where it stopped", () => {
  // Unloading begins as the barge berths beside the leaf; the leaf is still up for a few seconds after. Tried at every
  // phase of the lorries' round so that one of them meets it.
  let met = 0
  for (let offset = 0; offset < 112_000; offset += 1_000) {
    const traffic = new Traffic(water as never, null)
    const span = back(east).at(-1)!.t * 1000
    traffic.setJourneys([{ id: "in", mode: "water", out: false, departsAt: T0 - 7_200_000, movesAt: T0 - 3_600_000, movedAt: T0 + offset, arrivesAt: T0 + offset + 3_600_000, bearing: 0 }])
    const last: Array<{ x: number; y: number } | null> = [null, null]
    let waited = false
    for (let now = T0 + offset - span; now <= T0 + offset + 40_000; now += 50) {
      traffic.update(now)
      const p = traffic.probe()
      p.lorries.forEach((l, i) => {
        if (!l) { last[i] = null; return }
        // Bumper, centre and tailboard all stay short of the leaf while it is up.
        if (p.leaves[0]! > 0.01) for (const r of [0.4, 0, -0.4])
          assert.ok(!onLeaf(l.x + Math.cos(l.heading) * r, l.y + Math.sin(l.heading) * r), `no part of a lorry over a lifted leaf (${r})`)
        if (last[i]) {
          const step = Math.hypot(l.x - last[i]!.x, l.y - last[i]!.y)
          assert.ok(step <= 0.026, `no jump (${step.toFixed(3)} cells in 50 ms)`)
          if (p.leaves[0]! > 0.01 && step === 0) waited = true
        }
        last[i] = { x: l.x, y: l.y }
      })
    }
    if (waited) met++
  }
  assert.ok(met > 0, "some round meets the leaf up")
})

test("a walker, bound as the viewer binds it, stops with its front short of a closing leaf and walks on after, never jumping", () => {
  // The real binding: the traffic's own hold behind bridgeHints, and the walker's roadUser with its last drawn point.
  const traffic = new Traffic(water as never, null)
  traffic.bindHints(bridgeHints)
  try {
    traffic.setJourneys([{ id: "out", mode: "water", out: true, departsAt: T0 - 3_600_000, movesAt: T0 + 20_000, movedAt: T0 + 3_600_000, arrivesAt: T0 + 7_200_000, bearing: 0 }])
    for (const [start, step] of [[-9, 1], [20, -1]] as const) {
      // From the north (y rising) and from the south, a cell a second, reaching the leaf while the way is closed.
      const walker = roadUser(0.3)
      let prev: readonly [number, number] | null = null, waited = false, caught = false
      for (let ms = 0; ms <= 80_000; ms += 1000 / 60) {
        const now = T0 + ms
        traffic.update(now)
        const up = traffic.probe().leaves[0]! > 0.01
        const simY = start + (step * ms) / 1000
        const at = walker(10.5, simY, bridgeHints.hold)
        const dir = prev && Math.hypot(at[0] - prev[0], at[1] - prev[1]) > 1e-9 ? Math.sign(at[1] - prev[1]) : step
        if (up) assert.ok(!onLeaf(at[0], at[1] + dir * 0.3) && !onLeaf(at[0], at[1]), `never over a lifted leaf (from ${step > 0 ? "north" : "south"}, y ${at[1].toFixed(3)})`)
        if (prev) {
          // At most its own pace and a twentieth of a cell a frame: a brisk walk, never a jump.
          const d = Math.hypot(at[0] - prev[0], at[1] - prev[1])
          assert.ok(d <= 0.05 + 1 / 60 + 1e-9, `never jumps (${d.toFixed(3)} at ${(ms / 1000).toFixed(2)} s)`)
          if (d < 1e-9 && step * (simY - at[1]) > 0.2) waited = true
        }
        if (waited && !up && Math.abs(at[1] - simY) < 0.06) caught = true
        prev = at
      }
      assert.ok(waited, "it met the leaf closed and waited")
      assert.ok(caught, "and caught up with the town after")
    }
  } finally {
    bridgeHints.hold = () => null
  }
})

test("a figure walking on after a wait faces the way it is drawn going, round the corners the town's walker took", () => {
  // The way is closed from 2 s to 9 s; meanwhile the town's walker goes north to (10.5, 8) and turns east.
  let closed = false
  const hold = (x: number, y: number, from?: readonly [number, number] | null) => (closed && onLeaf(x, y) ? (from && !onLeaf(from[0], from[1]) ? from : null) : null)
  const walker = roadUser(0.3)
  const sim = (t: number): [number, number] => (t <= 7 ? [10.5, 1 + t] : [10.5 + (t - 7), 8])
  let prev: readonly [number, number] | null = null, turned = false
  for (let t = 0; t <= 30; t += 1 / 60) {
    closed = t >= 2 && t < 9
    const [x, y] = sim(t), at = walker(x, y, hold)
    if (walker.behind && prev) {
      const mx = at[0] - prev[0], my = at[1] - prev[1], m = Math.hypot(mx, my)
      // It faces the segment it is drawn on, never the corner ahead of it.
      if (m > 1e-6) assert.ok(Math.abs(walker.facing[0] - mx / m) < 1e-6 && Math.abs(walker.facing[1] - my / m) < 1e-6, `faces the way it goes at ${t.toFixed(2)} s`)
      if (at[0] < 10.51 && at[1] < 7.99) assert.ok(walker.facing[0] === 0, `still facing north before the corner (${t.toFixed(2)} s)`)
      if (at[0] > 10.6) turned = true
    }
    prev = at
  }
  assert.ok(turned, "it turned the corner behind the town's walker")
  assert.equal(walker.behind, false, "and caught up")
})

test("each craft moves only in its journey's own leg: loading, the way, unloading", () => {
  const traffic = new Traffic(water as never, air as never)
  const j: Array<TrafficJourney> = [
    { id: "w", mode: "water", out: true, departsAt: T0, movesAt: T0 + 2.2 * 3_600_000, movedAt: T0 + 12 * 3_600_000, arrivesAt: T0 + 14 * 3_600_000, bearing: 0, craft: "sampan" },
    { id: "a", mode: "air", out: false, departsAt: T0, movesAt: T0 + 42 * 60_000, movedAt: T0 + 161 * 60_000, arrivesAt: T0 + 215 * 60_000, bearing: 0, craft: "biplane" }
  ]
  traffic.setJourneys(j)
  // An hour in: the sampan is still at its berth being loaded; the biplane is not here yet.
  traffic.update(T0 + 3_600_000)
  let p = traffic.probe()
  assert.deepEqual([p.crafts.sampan?.x, p.crafts.sampan?.y], [8, 5.5])
  assert.equal(p.crafts.biplane ?? null, null)
  // Just after its way starts it is under way; the twin never appears for the biplane's journey.
  traffic.update(T0 + 2.2 * 3_600_000 + 5_000)
  p = traffic.probe()
  assert.ok(p.crafts.sampan && p.crafts.sampan.x > 8)
  // The biplane touches down when its flight leg ends and stands at its stand while it is unloaded.
  traffic.update(T0 + 161 * 60_000 + 60_000)
  p = traffic.probe()
  assert.ok(p.crafts.biplane, "the biplane is here")
  assert.equal(p.crafts.twin ?? null, null, "and no twin in its place")
})
