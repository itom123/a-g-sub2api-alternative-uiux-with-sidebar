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
import { beast, C, MAN, person, WOMAN, Z, type AnimalKind } from "../inkline/src/render/pixi3d/assets/figures.ts"
import { Drawing } from "../inkline/src/render/pixi3d/assets/primitives.ts"
import { lookKey, quantised, sitedAsset, weathered, type SiteLook } from "../inkline/src/render/pixi3d/assets/site-look.ts"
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
  const { policyOf, plannedWorks, planOf, policies, landmarks, SLOT } = await import("../src/policy.ts")
  const { landmarkAsset, landmarksAsset } = await import("../inkline/src/render/pixi3d/assets/landmarks.ts")
  assert.deepEqual(policyOf(4242), policyOf(4242), "the same seed keeps its line")
  const seen = new Set(Array.from({ length: 400 }, (_, s) => policyOf(s + 1).id))
  assert.equal(seen.size, Object.keys(policies).length, "every line is drawn for some towns")
  const hamlet = { development: 0, waterworks: 0, power: 0, industry: 0 }
  const market = { development: 2, waterworks: 5, power: 2, industry: 0 }
  const city = { development: 4, waterworks: 10, power: 7, industry: 4 }
  for (const policy of Object.values(policies)) {
    assert.equal(plannedWorks(policy, hamlet).length, 1, "a hamlet plans one work")
    // The plan keeps to the ratings (the 编制): nothing heavy at 工业 0 级, no power station at 电力 0 级, no water works at 水利 0 级.
    assert.ok(plannedWorks(policy, market).every((w) => SLOT[w.kind] !== "industry"), `${policy.id}: no heavy works at 工业 0 级`)
    assert.ok(plannedWorks(policy, hamlet).every((w) => SLOT[w.kind] === "farming" || SLOT[w.kind] === "services"), `${policy.id}: a hamlet without ratings builds only farms and services`)
    assert.deepEqual(new Set(plannedWorks(policy, city).map((w) => landmarks[w.kind].sector)), new Set([1, 2, 3]), `${policy.id} has all three sectors in a city`)
    assert.ok(plannedWorks(policy, city).length > plannedWorks(policy, market).length, "more use plans more works")
    assert.ok(plannedWorks(policy, city).some((w) => w.grand), "a heavily used town builds some works grand")
    for (const e of planOf(policy, hamlet)) if (!e.built && e.needs && SLOT[e.kind] === "industry") assert.deepEqual(e.needs, { slot: "industry", level: 1 })
  }
  for (const [kind, info] of Object.entries(landmarks))
    for (const grand of [false, true]) finite(landmarkAsset(kind, info.size[0], info.size[1], grand, 0.4))
  const town = landmarksAsset([{ kind: "steelWorks", x: 10, y: 10, w: 4, h: 4, grand: true, variant: 0.2 }, { kind: "school", x: 20, y: 12, w: 3, h: 2, grand: false, variant: 0.6 }])
  finite(town)
  assert.ok(town.faces.every((f) => f.points.every((p) => p[0] >= 9 && p[0] <= 24 && p[1] >= 9 && p[1] <= 16)), "works stand on their own plots")
})

/** The extent of what a drawing holds: metres along u and v (from its cell units) and up (from its height units). */
const extent = (a: InkAsset) => {
  const pts = a.faces.flatMap((f) => f.points)
  const span = (i: 0 | 1 | 2) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))] as const
  const [u0, u1] = span(0), [v0, v1] = span(1), [z0, z1] = span(2)
  return { long: (u1 - u0) / C, wide: (v1 - v0) / C, low: z0 / Z, high: z1 / Z }
}

test("people keep the chosen adult scale, six-head proportions and door/storey clearances", () => {
  for (const [long, stature] of [[false, MAN], [true, WOMAN]] as const) {
    const d = new Drawing("p", "p", "")
    const rig = person(d, 0, 0, { coat: palette.workBlue, hat: "none", long }, 0, "swing")
    const e = extent(d.asset)
    assert.ok(Math.abs(e.high - stature) < 0.03, `${long ? "a woman" : "a man"} stands ${e.high.toFixed(2)} m, not ${stature} m`)
    assert.equal(rig.crown, stature * Z)
    assert.ok(e.low >= 0, "standing on the ground")
    // Across the shoulders and arms, real breadths: 0.4–0.5 m.
    assert.ok(e.wide > 0.38 && e.wide < 0.5, `breadth ${e.wide.toFixed(2)} m`)
    // A door (2.25 m, 9 units) and a storey (3 m, 12 units) stand well above them.
    assert.ok(9 / Z > stature * 1.3 && 12 / Z > stature * 1.75)
    // Hands hang at the wrist, about 0.43–0.47 of stature; raised, they reach above the head.
    assert.ok(rig.hand[2] / Z > stature * 0.4 && rig.hand[2] / Z < stature * 0.48)
    const up = person(new Drawing("u", "u", ""), 0, 0, { coat: palette.workBlue, hat: "none", long }, 0, "up")
    assert.ok(up.hand[2] > up.crown, "a raised hand is above the head")
  }
  // Headwear sits on the head: a straw hat's brim is a wide disc, a cap only a little higher.
  const brim = extent((() => { const d = new Drawing("b", "b", ""); person(d, 0, 0, { coat: 0, hat: "brim" }); return d.asset })())
  assert.ok(brim.wide > 0.42 && brim.high < MAN + 0.1)
  // Seated (a walking tractor's driver), the hips rest on the bench and the head is lower.
  const seated = person(new Drawing("s", "s", ""), 0, 0, { coat: 0, hat: "none" }, 0, "forward", 0.75)
  assert.ok(Math.abs(seated.crown / Z - (0.75 + MAN * 0.52)) < 0.01)
})

test("animals are drawn at their real sizes, each with the traits that tell it apart", () => {
  const measured: Record<AnimalKind, { high: [number, number]; long: [number, number] }> = {
    sheep: { high: [0.6, 0.8], long: [0.95, 1.3] },
    ox: { high: [1.1, 1.3], long: [1.7, 2.1] },
    buffalo: { high: [1.15, 1.35], long: [1.8, 2.2] },
    pig: { high: [0.5, 0.7], long: [1.0, 1.3] }
  }
  for (const [kind, size] of Object.entries(measured) as Array<[AnimalKind, (typeof measured)[AnimalKind]]>)
    for (const q of [0, 1]) {
      const d = new Drawing(kind, kind, "")
      beast(d, 0, 0, kind, q, 0)
      finite(d.asset)
      const e = extent(d.asset)
      const long = q % 2 ? e.wide : e.long
      assert.ok(e.high >= size.high[0] && e.high <= size.high[1], `${kind} stands ${e.high.toFixed(2)} m`)
      assert.ok(long >= size.long[0] && long <= size.long[1], `${kind} is ${long.toFixed(2)} m long`)
    }
  // A sheep comes up to a man's hip, a buffalo to his shoulder.
  const high = (kind: AnimalKind) => { const d = new Drawing(kind, kind, ""); beast(d, 0, 0, kind); return extent(d.asset).high }
  assert.ok(high("sheep") < MAN * 0.52 && high("buffalo") < MAN * 0.82)
  // Grazing lowers the head.
  const head = (phase: number) => { const d = new Drawing("s", "s", ""); beast(d, 0, 0, "sheep", 0, phase); return JSON.stringify(d.asset.faces) }
  assert.notEqual(head(0), head(1))
})

test("a site is drawn in the state the server reports, and as always when it reports none", async () => {
  const { landmarkAsset } = await import("../inkline/src/render/pixi3d/assets/landmarks.ts")
  const dry: SiteLook = { state: "working", water: 0, wet: 0, snow: 0 }
  const home = communeHome(2, 0.3, doors)
  // Nothing reported, or a working dry site: the same model and the same key as before.
  assert.equal(lookKey(undefined), "")
  assert.equal(lookKey(dry), "")
  assert.equal(quantised(dry), null)
  assert.equal(sitedAsset(home, null, 0.46, 0.34, 28), home)
  assert.equal(weathered(home, { ...dry, state: "unknown" }), home, "an unknown state is never drawn as a guess")
  const unknown: SiteLook = { state: "unknown", water: 1, wet: 1, snow: 1, pumping: true }
  assert.equal(lookKey(unknown), "", "unverified levels cannot select a flooded or snowy model")
  assert.equal(weathered(home, unknown), home)
  assert.equal(sitedAsset(home, unknown, 0.46, 0.34, 28), home)
  // Snow whitens what faces the sky, and only that; wet darkens; a walker's sentinel colours stay exact.
  const snowy = weathered(home, { ...dry, snow: 1 }), wet = weathered(home, { ...dry, wet: 1 })
  const light = (c: number) => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255)
  const changed = home.faces.map((f, i) => [light(f.color), light(snowy.faces[i]!.color), light(wet.faces[i]!.color)] as const)
  assert.ok(changed.some(([a, s]) => s > a + 60), "roofs and yards whiten under snow")
  assert.ok(changed.some(([a, s]) => s === a), "walls stay their colour under snow")
  assert.ok(changed.every(([a, , w]) => w <= a), "wet only darkens")
  assert.ok(home.faces.every((f) => f.color < 0xff0000 || f.color > 0xff00ff || weathered(home, { ...dry, snow: 1, wet: 1 }).faces.some((g) => g.color === f.color)))
  // Standing water, pumping, repair and a stop each add what they show; levels are drawn in quarters.
  const faces = (look: Partial<SiteLook>) => sitedAsset(home, { ...dry, ...look }, 0.46, 0.34, 28).faces
  const water = (fs: ReadonlyArray<{ color: number; pattern?: number }>) => fs.filter((f) => f.pattern === PATTERN.water).length
  assert.ok(water(faces({ water: 0.25 })) > 0 && water(faces({ water: 0.5 })) > water(faces({ water: 0.25 })))
  assert.equal(lookKey({ ...dry, water: 0.3 }), lookKey({ ...dry, water: 0.26 }), "quarters: nearby levels share a model")
  for (const look of [{ pumping: true }, { state: "repair" as const, repair: 0.5 }, { state: "stopped" as const }]) {
    const fs = faces(look)
    assert.ok(fs.length > home.faces.length, JSON.stringify(look))
    for (const f of fs) for (const p of f.points) for (const v of p) assert.ok(Number.isFinite(v))
  }
  // The open-pit mine floods bench by bench: more water stands higher; pumping adds its pump house; a stopped pit
  // has no crowd in it.
  const pit = (look: SiteLook | null) => landmarkAsset("openPitMine", 5, 5, true, 0.3, look)
  const level = (a: InkAsset) => Math.max(0, ...a.faces.filter((f) => f.pattern === PATTERN.water).map((f) => f.points[0]![2]))
  assert.equal(level(pit(null)), 0)
  assert.ok(level(pit({ ...dry, water: 0.5 })) > level(pit({ ...dry, water: 0.25 })) && level(pit({ ...dry, water: 0.25 })) > 0)
  assert.ok(pit({ ...dry, water: 0.5, pumping: true }).faces.length > pit({ ...dry, water: 0.5 }).faces.length)
  assert.ok(pit({ ...dry, state: "stopped" }).faces.length < pit(null).faces.length + 40, "a stopped pit loses its crowd")
  for (const kind of ["coalMine", "steelWorks", "school"]) finite(landmarkAsset(kind, 3, 3, false, 0.4, { state: "repair", water: 0.75, wet: 1, snow: 0.5, pumping: true, repair: 0.5 }))
  // An idle crew stands about without its tools; it is not the working crew.
  assert.notEqual(JSON.stringify(crewAsset("smithy", 0.5, 0, true).faces), JSON.stringify(crewAsset("smithy", 0.5, 0).faces))
})
