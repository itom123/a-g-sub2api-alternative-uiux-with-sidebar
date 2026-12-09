import assert from "node:assert/strict"
import { test } from "node:test"
import { Traffic, type TrafficJourney } from "../inkline/src/render/pixi3d/traffic.ts"
import { roadUser } from "../inkline/src/render/pixi3d/assets/period.ts"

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
        if (p.leaves[0]! > 0.01) assert.ok(!onLeaf(l.x, l.y), "never on a lifted leaf")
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

test("a walker waits at the end it came from while the leaf is up, and walks on from there when it is down, never jumping", () => {
  // The leaf is up from 2 s to 9 s; a walker crosses it at a cell a second.
  let up = false
  // As the traffic holds a road user: short of the leaf where it was last drawn; off at its own end if caught on it.
  const hold = (x: number, y: number, from?: readonly [number, number] | null) => {
    if (!up || !onLeaf(x, y)) return null
    if (from && !onLeaf(from[0], from[1])) return from
    const [fx, fy] = from ?? [x, y]
    const gates: Array<[number, number]> = [[10.5, 4.25], [10.5, 7.75]]
    return gates.sort((a, b) => Math.hypot(a[0] - fx, a[1] - fy) - Math.hypot(b[0] - fx, b[1] - fy))[0]!
  }
  const walker = roadUser()
  let prev: readonly [number, number] | null = null, waitedAt: readonly [number, number] | null = null, caught = false
  for (let t = 0; t <= 20; t += 1 / 60) {
    up = t >= 2 && t < 9
    const simY = 1 + t, at = walker(10.5, simY, hold)
    if (up) assert.ok(!onLeaf(at[0], at[1]), "never drawn on the lifted leaf")
    if (up && onLeaf(10.5, simY)) {
      waitedAt ??= at
      assert.ok(at[1] < 5 && at[1] > 4.9, `it waits short of the leaf on the side it came from (${at[1].toFixed(3)})`)
    }
    if (prev) {
      const step = Math.hypot(at[0] - prev[0], at[1] - prev[1]), behind = Math.hypot(10.5 - prev[0], simY - prev[1])
      assert.ok(step <= 0.12 + 0.04 * behind + 1 / 60 + 1e-9, `never jumps (${step.toFixed(3)})`)
    }
    if (!up && t > 9 && Math.abs(at[1] - simY) < 0.06) caught = true
    prev = at
  }
  assert.ok(waitedAt, "it met the leaf up")
  assert.ok(caught, "and caught up with the town after")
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
