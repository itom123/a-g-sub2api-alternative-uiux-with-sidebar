import assert from "node:assert/strict"
import { test } from "node:test"
import { landArtAssets } from "../inkline/src/render/pixi3d/assets/terrain.ts"
import { mix, palette } from "../inkline/src/render/pixi3d/assets/primitives.ts"

// A plain of fields with a shelterbelt every 18 cells across the grain (as `landplan.ts` lays them) and one wood far out.
const grain = 0.3
const belt = (x: number, y: number) => ((((x * Math.cos(grain) + y * Math.sin(grain)) % 18) + 18) % 18) < 1
const wood = (x: number, y: number) => x >= 300 && x < 330 && y >= 300 && y < 330
const at = (x: number, y: number) => (wood(x, y) || belt(x, y) ? "f" : "g")
const extent = { x0: -32, y0: -32, x1: 96, y1: 96 }
const { ground, near } = landArtAssets({ at, core: () => false, built: () => false, extent, seed: 5, grain })
const outside = (p: readonly number[]) => p[0]! < extent.x0 || p[0]! > extent.x1 || p[1]! < extent.y0 || p[1]! > extent.y1
const area = (points: ReadonlyArray<readonly number[]>) => Math.abs(points.reduce((n, p, i) => { const q = points[(i + 1) % points.length]!; return n + p[0]! * q[1]! - q[0]! * p[1]! }, 0)) / 2

test("far woods are muted canopies of their own share of the land, never whole tiles from one sample", () => {
  const woodColour = mix(palette.land, palette.pine, 0.42)
  const far = ground.faces.filter((f) => f.points.every(outside))
  assert.ok(!far.some((f) => f.color === woodColour), "no far block drawn whole as wood")
  // The wood (900 cells) as canopies about its own size, in uneven outlines.
  const canopies = far.filter((f) => f.points.length > 4 && f.points.every((p) => p[2] === -0.28))
  const inWood = canopies.filter((f) => f.points.every((p) => p[0]! >= 296 && p[0]! <= 334 && p[1]! >= 296 && p[1]! <= 334))
  const covered = inWood.reduce((n, f) => n + area(f.points), 0)
  assert.ok(covered > 900 * 0.5 && covered < 900 * 1.5, `${covered} cells of canopy for 900 of wood`)
})

test("far shelterbelts are hedges broken here and there, on the plan's own lines", () => {
  const dashes = ground.faces.filter((f) => f.points.length === 4 && f.points.every((p) => p[2] === -0.27) && f.points.every(outside))
  assert.ok(dashes.length > 100, `${dashes.length} hedge dashes`)
  for (const f of dashes) {
    const cx = f.points.reduce((n, p) => n + p[0]!, 0) / 4, cy = f.points.reduce((n, p) => n + p[1]!, 0) / 4
    assert.ok(belt(Math.floor(cx), Math.floor(cy)), `a dash at ${cx},${cy} lies on a belt`)
  }
  // Broken, not solid: along one far belt, walked every two cells, the dashes cover most of it but not all.
  const ux = Math.cos(grain), uy = Math.sin(grain), vx = -uy, vy = ux, u0 = 18 * 12 + 0.5 + 0.5 * (ux + uy)
  const centres = dashes.map((f) => [f.points.reduce((n, p) => n + p[0]!, 0) / 4, f.points.reduce((n, p) => n + p[1]!, 0) / 4] as const)
  let steps = 0, covered = 0
  for (let t = -300; t <= 300; t += 2) {
    const px = u0 * ux + t * vx, py = u0 * uy + t * vy
    if (!outside([px, py]) || px < -350 || px > 400 || py < -350 || py > 400) continue
    steps++
    if (centres.some(([cx, cy]) => Math.abs((px - cx) * vx + (py - cy) * vy) <= 1.05 && Math.abs((px - cx) * ux + (py - cy) * uy) <= 0.5)) covered++
  }
  assert.ok(steps > 50, `${steps} steps walked`)
  assert.ok(covered > 0.55 * steps && covered < 0.85 * steps, `${covered} of ${steps} steps hedged`)
})

test("close up the trees stand on their belts; from far out the ground alone carries the hedges", () => {
  assert.ok(near.faces.some((f) => f.points.some((p) => p[2] > 5)), "the trees are close detail")
  assert.ok(ground.faces.every((f) => f.points.every((p) => p[2] <= 0)), "the ground has no trees")
  // Inside the detail a belt's ground is a hedge (wood where a tree stands) broken by gaps (where none does).
  const woodColour = mix(palette.land, palette.pine, 0.42), gapColour = mix(palette.land, palette.pine, 0.12)
  const inside = ground.faces.filter((f) => !f.points.some(outside))
  assert.ok(inside.some((f) => f.color === woodColour) && inside.some((f) => f.color === gapColour), "hedge and gaps along the belts")
})
