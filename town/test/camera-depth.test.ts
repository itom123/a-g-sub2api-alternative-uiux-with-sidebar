import assert from "node:assert/strict"
import { test } from "node:test"
import { depthFor, DISTANCE, FAR, NEAR } from "../inkline/src/render/pixi3d/camera-depth.ts"

test("the camera keeps all the ground a view shows between its planes at any zoom, and outlines the same depth step", () => {
  // At a town's usual zoom the planes and the outline are the scene's old fixed ones.
  const usual = depthFor(900, 1, Math.PI / 6)
  assert.equal(usual.distance, DISTANCE)
  assert.equal(usual.far, FAR)
  assert.ok(Math.abs(usual.threshold - 0.00012) < 1e-12)
  // Far out (a whole 终极城景 on a phone, down to the host's least zoom, at every tilt): the ground at the view's top and
  // bottom edges lies between the planes, and the outline's step in world units is unchanged.
  for (const height of [568, 700, 900, 1200]) for (const zoom of [1, 0.3, 0.09, 0.024, 0.012]) for (const elevation of [Math.PI / 12, Math.PI / 6, (65 * Math.PI) / 180]) {
    const { distance, far, threshold } = depthFor(height, zoom, elevation)
    // The depth of the ground at the top and bottom edges of an orthographic view, from its target.
    const reach = height / 2 / zoom / Math.tan(elevation)
    assert.ok(distance - reach > NEAR, `${height} ${zoom} ${elevation}: the ground at the bottom is past the near plane`)
    assert.ok(distance + reach < far, `${height} ${zoom} ${elevation}: the ground at the top is before the far plane`)
    assert.ok(Math.abs(threshold * (far - NEAR) - 0.00012 * (FAR - NEAR)) < 1e-9, "the outline step in world units")
  }
})
