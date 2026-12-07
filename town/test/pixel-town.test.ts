/** The pixel-art town's families: every kind and home draws finite, varied, development-led models. */
import assert from "node:assert/strict"
import { test } from "node:test"
import { goodIds, kinds, type KindId } from "../inkline/src/game/content/index.ts"
import { carrierDress, cartLook } from "../inkline/src/render/art.ts"
import { townHints, seasonHint } from "../inkline/src/render/pixi3d/assets/period.ts"
import { palette, type InkAsset } from "../inkline/src/render/pixi3d/assets/primitives.ts"
import { builtTier, communeBuilding, communeHome, homeFamily, buildingHeight } from "../inkline/src/render/pixi3d/assets/commune.ts"
import { crewAsset, crewOf, fieldAsset, rockAsset, ruinAsset, siteAsset, treeAsset, walkerAsset } from "../inkline/src/render/pixi3d/assets/commune-life.ts"
import { inkMesh } from "../inkline/src/render/pixi3d/assets/ink-mesh.ts"
import { PATTERN } from "../inkline/src/render/pixi3d/pixel-style.ts"
import { darkPalette } from "../src/viewer.ts"

const withHints = <T>(hints: Partial<typeof townHints>, run: () => T): T => {
  const kept = { ...townHints }
  Object.assign(townHints, hints)
  try { return run() } finally { Object.assign(townHints, kept) }
}
const finite = (a: InkAsset) => {
  assert.ok(a.faces.length > 0, `${a.id} has faces`)
  const patterns = new Set(Object.values(PATTERN))
  for (const f of a.faces) {
    assert.ok(Number.isInteger(f.color) && f.color >= 0 && f.color <= 0xffffff, `${a.id} colour`)
    assert.ok(patterns.has((f.pattern ?? 0) as never), `${a.id} pattern ${f.pattern}`)
    for (const p of f.points) for (const v of p) assert.ok(Number.isFinite(v), `${a.id} finite`)
  }
  for (const s of a.strokes) for (const p of s.points) for (const v of p) assert.ok(Number.isFinite(v), `${a.id} stroke`)
  // And it builds into mesh parts the renderer can draw.
  assert.ok(inkMesh(a, { batchFaces: true, meshInk: true, contours: false }).length > 0, `${a.id} meshes`)
}
const doors = { right: true, left: false, backRight: false, backLeft: false }

test("every building kind draws a finite pixel-art model at every stage of development", () => {
  for (const development of [0, 1, 2, 3, 4])
    for (const city of [false, true])
      withHints({ development, city, waterworks: 3, power: 2, industry: 7 }, () => {
        for (const id of Object.keys(kinds) as Array<KindId>)
          for (const variant of [0.1, 0.6])
            for (const level of [0, 1, 2]) {
              const a = communeBuilding({ id, level, doors, fit: 1, variant })
              finite(a)
              assert.ok(buildingHeight(id, level, variant) > 0)
            }
      })
})

test("homes are built to a higher tier as a town earns development, a share at a time", () => {
  const plots = Array.from({ length: 48 }, (_, i) => i / 48 + 0.01)
  const mean = (development: number) => plots.reduce((n, p) => n + builtTier(1, p, development), 0) / plots.length
  assert.equal(mean(0), 1)
  assert.ok(mean(2) > 1 && mean(2) < 2, "a developing town rebuilds some cottages in brick")
  assert.ok(mean(4) > mean(3) && mean(3) >= 2, "a heavily used town moves on to blocks")
  const families = (development: number, city: boolean) => new Set(plots.flatMap((p) => ([1, 2, 3] as const).map((t) => homeFamily(builtTier(t, p, development), p, development, city))))
  assert.ok(families(0, false).has("cottage") && families(0, false).has("kilnRow") && families(0, false).has("dugout"))
  assert.ok(families(4, true).has("slab") && families(4, true).has("sovietBlock") && families(4, true).has("tube"))
  for (const development of [0, 2, 4])
    withHints({ development, city: development >= 4 }, () => {
      for (const tier of [1, 2, 3] as const) for (const n of [0.05, 0.3, 0.6, 0.9]) finite(communeHome(tier, n, doors))
    })
  // Neighbouring plots differ.
  withHints({ development: 1 }, () => {
    const ids = new Set(plots.map((n) => communeHome(1, n, doors).id))
    assert.ok(ids.size >= 2)
  })
})

test("carriers haul their goods by handcart, walking tractor or truck as the town develops", () => {
  const dress = { ...carrierDress(0.3), coat: 0xff0001 }
  const shape = (development: number, good: (typeof goodIds)[number]) =>
    withHints({ development, city: false }, () => JSON.stringify(walkerAsset("c", "c", dress, { kind: "cart", good, count: 4 }, cartLook(0.4), 0).faces.map((f) => [f.points, f.color])))
  assert.notEqual(shape(0, "wood"), shape(2, "wood"), "a walking tractor replaces the handcart")
  assert.notEqual(shape(2, "wood"), shape(3, "wood"), "a truck replaces the walking tractor")
  const loads = new Set(goodIds.map((g) => shape(0, g)))
  assert.equal(loads.size, goodIds.length, "every good has its own load")
  for (const load of [{ kind: "none" }, { kind: "basket", goods: ["fish", "wheat"] }, { kind: "bell" }, ...(["watchman", "firefighter", "physician", "constable", "builder"] as const).map((role) => ({ kind: "service", role }))] as const)
    for (const phase of [0, 1]) finite(walkerAsset("p", "p", dress, load as never, null, phase))
  // A copy recolours the jacket: its sentinel stays exact, never shaded.
  assert.ok(walkerAsset("p", "p", dress, { kind: "none" }, null, 0).faces.some((f) => f.color === 0xff0001))
})

test("every workplace has a crew at work, and the crew moves between beats", () => {
  for (const id of Object.keys(kinds) as Array<KindId>) {
    assert.ok(crewOf(id).length > 0, id)
    const a = crewAsset(id, kinds[id].half / 16, 0), b = crewAsset(id, kinds[id].half / 16, 1)
    finite(a)
    finite(b)
    assert.notEqual(JSON.stringify(a.faces), JSON.stringify(b.faces), `${id} crew animates`)
  }
})

test("land, stone, ruins and building sites are drawn in the same kit", () => {
  const kept = seasonHint.month
  try {
    for (const month of [1, 6, 10]) {
      seasonHint.month = month
      for (const type of ["fir", "poplar", "willow", "bamboo", "broadleaf"] as const) for (const grown of [0.3, 1]) finite(treeAsset(type, grown, type, 0.4))
    }
  } finally { seasonHint.month = kept }
  for (const stage of [0, 1, 2, 3] as const) withHints({ waterworks: stage % 2 }, () => finite(fieldAsset(stage)))
  finite(rockAsset(false, 0.2))
  finite(rockAsset(true, 0.7, 2, 1))
  for (const cause of ["burnt", "collapsed", "derelict"] as const) finite(ruinAsset(2, cause))
  for (const build of [0.05, 0.3, 0.6, 0.77]) finite(siteAsset(2, 12, 30, build, 0.5))
})

test("the night palette names every tone the day palette has", () => {
  for (const key of Object.keys(palette)) {
    if (["landLine"].includes(key)) continue
    assert.ok(key in darkPalette, `darkPalette.${key}`)
  }
})

test("each town draws a lasting policy line from its founding official, and every line plans all three sectors", async () => {
  const { policyOf, plannedWorks, policies, landmarks } = await import("../src/policy.ts")
  const { landmarkAsset, landmarksAsset } = await import("../inkline/src/render/pixi3d/assets/landmarks.ts")
  assert.deepEqual(policyOf(4242), policyOf(4242), "the same seed keeps its line")
  const seen = new Set(Array.from({ length: 400 }, (_, s) => policyOf(s + 1).id))
  assert.equal(seen.size, Object.keys(policies).length, "every line is drawn for some towns")
  for (const policy of Object.values(policies)) {
    const third = plannedWorks(policy, 2, 0)
    assert.equal(third.length, 3)
    assert.deepEqual(new Set(third.map((w) => landmarks[w.kind].sector)), new Set([1, 2, 3]), `${policy.id} has all three sectors by its third work`)
    assert.equal(plannedWorks(policy, 0, 0).length, 1, "a hamlet plans one work")
    assert.ok(plannedWorks(policy, 4, 6).length > plannedWorks(policy, 2, 0).length, "more use plans more works")
    assert.ok(plannedWorks(policy, 4, 0).some((w) => w.grand), "a heavily used town builds some works grand")
  }
  for (const [kind, info] of Object.entries(landmarks))
    for (const grand of [false, true]) finite(landmarkAsset(kind, info.size[0], info.size[1], grand, 0.4))
  const town = landmarksAsset([{ kind: "steelWorks", x: 10, y: 10, w: 4, h: 4, grand: true, variant: 0.2 }, { kind: "school", x: 20, y: 12, w: 3, h: 2, grand: false, variant: 0.6 }])
  finite(town)
  assert.ok(town.faces.every((f) => f.points.every((p) => p[0] >= 9 && p[0] <= 24 && p[1] >= 9 && p[1] <= 16)), "works stand on their own plots")
})
