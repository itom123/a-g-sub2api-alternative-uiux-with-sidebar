import assert from "node:assert/strict"
import { test } from "node:test"
import { BAND, districtsAsset, drawnStoreys, GAP, slotRect } from "../inkline/src/render/pixi3d/assets/districts.ts"
import { GRID } from "../inkline/src/game/world/iso.ts"
import { metroOf, ringLevel, slotsIn } from "../src/metro.ts"

const overlap = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }) =>
  a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9

test("each ring is a pinwheel of slots around the island: none overlap, none on the island's grid, water between", () => {
  const rects: Array<ReturnType<typeof slotRect> & { ring: number }> = []
  for (let ring = 1; ring <= 5; ring++) for (let slot = 0; slot < slotsIn(ring); slot++) rects.push({ ...slotRect(ring, slot), ring })
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]!
    assert.ok(r.x1 > r.x0 && r.y1 > r.y0)
    assert.ok(!overlap(r, { x0: -GAP + 1e-6, y0: -GAP + 1e-6, x1: GRID + GAP - 1e-6, y1: GRID + GAP - 1e-6 }), "never on the island or its first water")
    for (let j = i + 1; j < rects.length; j++) assert.ok(!overlap(r, rects[j]!), `slots ${i} and ${j} do not overlap`)
  }
  // A ring's slots cover its four bands exactly.
  for (let ring = 1; ring <= 3; ring++) {
    const area = rects.filter((r) => r.ring === ring).reduce((n, r) => n + (r.x1 - r.x0) * (r.y1 - r.y0), 0)
    const o = GAP + (ring - 1) * (BAND + GAP)
    assert.ok(Math.abs(area - 4 * BAND * (GRID + 2 * o + BAND)) < 1e-6)
  }
})

test("the city grows outwards in its eras: 苏式 blocks by the island, towers next, megastructures on the rim", () => {
  assert.equal(ringLevel(11, 1, 0), 4)
  assert.equal(ringLevel(11, 1, 1), 5)
  assert.equal(ringLevel(11, 2, 0), 6)
  assert.equal(ringLevel(11, 4, 1), 11)
  assert.equal(ringLevel(5, 3, 0), 5, "never past the town's own level")
  const top = metroOf(77, 11, 100_000, 320)
  assert.ok(top.list.filter((d) => d.ring === 1).every((d) => ["blocks", "dormitory", "works", "civic", "rail"].includes(d.kind)))
  assert.ok(top.list.some((d) => d.kind === "arcology" && d.ring >= 4))
})

test("every quarter draws finite pixel-art geometry, and very tall buildings are drawn compressed", () => {
  assert.equal(drawnStoreys(30), 30)
  assert.ok(drawnStoreys(300) < 110 && drawnStoreys(300) > drawnStoreys(100))
  const kinds = ["blocks", "dormitory", "towers", "superblock", "megablock", "arcology", "works", "civic", "rail", "unknown"]
  for (const [i, kind] of kinds.entries()) {
    for (const seed of [1, 2, 3, 4242]) {
      const asset = districtsAsset([{ kind, households: 400, storeys: kind === "arcology" ? 300 : 20, ring: 1 + (i % 3), slot: i }], seed)
      assert.ok(asset.faces.length > 0, `${kind} draws something`)
      for (const f of asset.faces) for (const p of f.points) assert.ok(p.every(Number.isFinite), `${kind}: finite vertices`)
      for (const s of asset.strokes) for (const p of s.points) assert.ok(p.every(Number.isFinite), `${kind}: finite strokes`)
    }
  }
  // A whole 终极城景 stays a drawable model.
  const all = districtsAsset(metroOf(9, 11, 100_000, 320).list, 9)
  assert.ok(all.faces.length < 120_000, `${all.faces.length} faces`)
})
