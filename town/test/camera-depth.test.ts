import assert from "node:assert/strict"
import { test } from "node:test"
import { depthFor, DISTANCE, FAR, NEAR, OUTLINE } from "../inkline/src/render/pixi3d/camera-depth.ts"

test("the camera keeps all the ground a view shows between its planes at any zoom, and outlines in the scene's own raw step", () => {
  // At a town's usual zoom the planes and the outline are the scene's old fixed ones.
  const usual = depthFor(900, 1, Math.PI / 6)
  assert.equal(usual.distance, DISTANCE)
  assert.equal(usual.far, FAR)
  assert.ok(Math.abs(usual.threshold - 0.00012) < 1e-12)
  // Far out (a whole 终极城景 on a phone, down to the host's least zoom, at every tilt): the ground at the view's top and
  // bottom edges lies between the planes. The outline step stays the raw one (a WebGL depth buffer resolves it).
  for (const height of [568, 700, 900, 1200]) for (const zoom of [1, 0.3, 0.09, 0.024, 0.012]) for (const elevation of [Math.PI / 12, Math.PI / 6, (65 * Math.PI) / 180]) {
    const { distance, far, threshold } = depthFor(height, zoom, elevation)
    // The depth of the ground at the top and bottom edges of an orthographic view, from its target.
    const reach = height / 2 / zoom / Math.tan(elevation)
    assert.ok(distance - reach > NEAR, `${height} ${zoom} ${elevation}: the ground at the bottom is past the near plane`)
    assert.ok(distance + reach < far, `${height} ${zoom} ${elevation}: the ground at the top is before the far plane`)
    assert.equal(threshold, OUTLINE, "the outline step in raw depth")
    assert.ok(threshold * 65_535 >= 7, "at least seven steps of a 16-bit depth buffer")
  }
})

test("the land runs on past anything a view can show, in rings of coarser blocks, every cell drawn once", async () => {
  const { landArtAsset } = await import("../inkline/src/render/pixi3d/assets/terrain.ts")
  const art = { at: () => ".", core: () => false, built: () => false, extent: { x0: -48, y0: -48, x1: 112, y1: 112 }, seed: 1, grain: 0 }
  const ground = landArtAsset(art).faces.filter((f) => f.points.length === 4 && f.points.every((p) => p[2] < -0.15 && p[2] === f.points[0]![2]))
  const span = (f: (typeof ground)[number], k: 0 | 1) => [Math.min(...f.points.map((p) => p[k])), Math.max(...f.points.map((p) => p[k]))] as const
  const x0 = Math.min(...ground.map((f) => span(f, 0)[0])), x1 = Math.max(...ground.map((f) => span(f, 0)[1]))
  const y0 = Math.min(...ground.map((f) => span(f, 1)[0])), y1 = Math.max(...ground.map((f) => span(f, 1)[1]))
  // A whole 终极城景 on a phone at the host's least zoom (0.012) and the lowest tilt (15°) sees about 3,200 cells ahead.
  assert.ok(x0 < -4000 && x1 > 4000 && y0 < -4000 && y1 > 4000, `${x0} ${x1} ${y0} ${y1}`)
  // No gap and no overlap between the detail and the rings: the quads' areas add up to the box they fill.
  const area = ground.reduce((n, f) => { const [a0, a1] = span(f, 0), [b0, b1] = span(f, 1); return n + (a1 - a0) * (b1 - b0) }, 0)
  assert.ok(Math.abs(area - (x1 - x0) * (y1 - y0)) < 1e-6 * area, `${area} against ${(x1 - x0) * (y1 - y0)}`)
  assert.ok(ground.length < 20_000, `${ground.length} ground quads`)
})
