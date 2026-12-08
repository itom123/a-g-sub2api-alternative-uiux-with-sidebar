import assert from "node:assert/strict"
import { test } from "node:test"
import type { InkPart } from "../inkline/src/render/pixi3d/assets/ink-mesh.ts"
import { inkMesh } from "../inkline/src/render/pixi3d/assets/ink-mesh.ts"
import { communeHome } from "../inkline/src/render/pixi3d/assets/commune.ts"
import { paintBatches } from "../inkline/src/render/pixi3d/paint-batches.ts"
import { polygon, triangleCount, unindexed } from "../inkline/src/render/pixi3d/mesh/geometry.ts"
import { GLASS } from "../inkline/src/render/pixi3d/bits.ts"
import { Drawing } from "../inkline/src/render/pixi3d/assets/primitives.ts"
import { ModelHandle, ModelPool } from "../inkline/src/render/pixi3d/pool.ts"

const part = (color: number, pattern = 0, opacity = 1): InkPart => ({
  role: "fill", color, pattern, opacity, width: 0,
  mesh: polygon([[0, 0, 0], [1, 0, 0], [0, 1, 0]])
})
// Compare the actual authored triangle, normal, surface and colour, independent of draw grouping.
function paint(parts: ReadonlyArray<InkPart>) {
  return parts.flatMap(p => {
    const mesh = unindexed(p.mesh)
    return Array.from({ length: triangleCount(mesh) }, (_, i) => {
      const vertexColors = mesh.attributes.aColor?.data
      const colors = Array.from({ length: 3 }, (_, k) => vertexColors
        ? Array.from(vertexColors.slice((i * 3 + k) * 4, (i * 3 + k + 1) * 4)).map(c => Math.round(c * 255))
        : [(p.color >> 16) & 255, (p.color >> 8) & 255, p.color & 255, 255])
      return JSON.stringify([p.role, p.pattern ?? 0, p.opacity, p.glass ?? (p.role === "fill" && GLASS.includes(p.color)),
        Array.from(mesh.positions.slice(i * 9, i * 9 + 9)), Array.from(mesh.normals.slice(i * 9, i * 9 + 9)), colors])
    })
  }).sort()
}

test("opaque paint merges colours without losing surface boundaries or triangle colours", () => {
  const original = [part(0x123456), part(0xabcdef), part(GLASS[0]!), part(0x987654, 3), part(0x112233, 3)]
  const batched = paintBatches(original)
  assert.equal(batched.length, 3)
  assert.deepEqual(paint(batched), paint(original))
})

test("transparent geometry retains its own colour, opacity and relative order", () => {
  const glass = part(0x123456, 0, 0.4), water = part(0x334455, 6, 0.7)
  const batched = paintBatches([part(0xabcdef), glass, part(0xabcdef), water])
  assert.deepEqual(batched.filter(p => p.opacity < 1), [glass, water])
  assert.deepEqual(paint(batched), paint([part(0xabcdef), glass, part(0xabcdef), water]))
})

test("the existing homes retain every triangle, normal, paint and pattern with fewer meshes", () => {
  for (const tier of [1, 2, 3] as const) {
    const asset = communeHome(tier, 0.43, {})
    const original = inkMesh(asset, { batchFaces: true, meshInk: true, contours: false }).filter(p => p.role !== "line" && p.role !== "hull")
    const batched = paintBatches(original)
    assert.ok(batched.length < original.length)
    assert.deepEqual(paint(batched), paint(original))
  }
})

test("a late palette override preserves colours, ray selection and model disposal", () => {
  const pool = new ModelPool(), model = new ModelHandle(pool, 42)
  const create = () => {
    const d = new Drawing("paint-picking", "Paint picking", "Synthetic geometry")
    d.face([[0, 0, 0], [1, 0, 0], [0, 1, 0]], 0x123456, 0)
    d.face([[1, 0, 0], [1, 1, 0], [0, 1, 0]], 0xabcdef, 0)
    return d.asset
  }
  const ray = { origin: [1, 100, 1] as const, direction: [0, -1, 0] as const }
  model.use("paint-picking", create)
  pool.flush()
  assert.equal(pool.pick(ray)?.handle.entity, 42)
  assert.equal(model.pieces.length, 1)
  model.colors = new Map([[0x123456, 0x214365]])
  pool.flush()
  const changed = model.pieces.find(p => p.part.color === 0x123456)!
  const color = changed.mesh.material.data.color as ReadonlyArray<number>
  assert.ok(Math.abs(color[0]! - 0x21 / 255) < 1e-6)
  assert.ok(Math.abs(color[1]! - 0x43 / 255) < 1e-6)
  assert.ok(Math.abs(color[2]! - 0x65 / 255) < 1e-6)
  assert.equal(pool.pick(ray)?.handle.entity, 42)
  model.colors = null
  pool.flush()
  assert.equal(model.pieces.length, 1)
  assert.equal(pool.pick(ray)?.handle.entity, 42)
  model.dispose()
  pool.flush()
  assert.equal(pool.pick(ray), null)
  assert.equal(pool.stats().models, 0)
  pool.dispose()
})

test("switching painted and palette models keeps the existing idle geometry cache bounded", () => {
  const pool = new ModelPool(), model = new ModelHandle(pool)
  const create = () => {
    const d = new Drawing("cache", "Cache", "Synthetic cache control")
    d.face([[0, 0, 0], [1, 0, 0], [0, 1, 0]], 0x123456, 0)
    return d.asset
  }
  for (let i = 0; i < 90; i++) {
    model.colors = i % 2 ? new Map([[0x123456, 0xabcdef]]) : null
    model.use(`cache-${i}`, create)
    pool.flush()
    assert.ok(pool.stats().templates <= 65)
    assert.equal(pool.stats().models, 1)
    assert.ok(model.sets.size <= 65)
  }
  model.dispose()
  pool.flush()
  assert.equal(pool.stats().models, 0)
  pool.dispose()
})
