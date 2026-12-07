/**
 * AG change (not upstream): how a site looks in the state AG's server says it is in. This is the
 * renderer's side of the site-condition contract in the city systems plan (HAMLET-CITY-SYSTEMS-PLAN,
 * §8.2): the server works out water, snow, wetness, stoppages and repairs, and the viewer only draws
 * them. Nothing here decides that a site floods or stops, and a site without a reported state is
 * drawn as it always was. Nothing is randomised.
 *
 * What each state draws:
 * - `wet`: darker roofs, yards and the foot of walls.
 * - `snow`: snow lying on every surface that faces the sky, roofs included.
 * - `water`: standing water. Puddles first, then a sheet over the plot; for a pit, the water rises
 *   bench by bench (see landmarks.ts).
 * - `pumping`: a pump house and its pipe.
 * - `idle`: the crew standing about with nothing to work on.
 * - `stopped`: no crew, and a barrier across the way in.
 * - `repair`: scaffolding and a repair crew, rising with `repair`.
 * - `unknown`: nothing; the page says the state is being checked.
 * Levels are quantised to quarters, so a few model variants cover every state.
 */
import { Drawing, palette, type InkAsset, type Vertex } from "./primitives.ts"
import { mat, mixTone } from "./commune-kit.ts"
import { box, C, can, person, Z } from "./figures.ts"
import { floorScale, heightScale } from "./space.ts"

export type SiteState = "working" | "idle" | "stopped" | "repair" | "unknown"

/** A site's reported condition. Levels run 0 (none) to 1 (the most it shows). */
export interface SiteLook {
  readonly state: SiteState
  readonly water: number
  readonly wet: number
  readonly snow: number
  readonly pumping?: boolean
  /** Repair progress while `state` is "repair". */
  readonly repair?: number
}

const quarter = (x: number | undefined) => Math.round(Math.max(0, Math.min(1, Number.isFinite(x) ? (x as number) : 0)) * 4) / 4

/** A look at the levels the renderer draws (quarters), or null when it changes nothing. */
export function quantised(look: SiteLook | null | undefined): SiteLook | null {
  if (!look || !["working", "idle", "stopped", "repair"].includes(look.state)) return null
  const q: SiteLook = { state: look.state, water: quarter(look.water), wet: quarter(look.wet), snow: quarter(look.snow), pumping: !!look.pumping, repair: quarter(look.repair) }
  const plain = q.state === "working" && !q.water && !q.wet && !q.snow && !q.pumping
  return plain ? null : q
}

/** A short key for a look ("" when it changes nothing, so a site without one keeps its model key). */
export function lookKey(look: SiteLook | null | undefined): string {
  const q = quantised(look)
  return q ? `/${q.state[0]}${q.water}${q.wet}${q.snow}${q.pumping ? "p" : ""}${q.state === "repair" ? q.repair : ""}` : ""
}

/** The states the server reported, by entity id (engine buildings and homes). The viewer sets it; views read it. */
export const siteLooks = new Map<number, SiteLook>()

const SNOW = 0xf2f5f7
const sentinel = (c: number) => c >= 0xff0000 && c <= 0xff00ff
const blend = (a: number, b: number, t: number) =>
  [16, 8, 0].reduce((out, s) => out | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0)

/** How much a face looks at the sky (1 straight up, 0 a wall), in true proportions. */
function skyward(points: ReadonlyArray<Vertex>): number {
  if (points.length < 3) return 0
  const w = (p: Vertex) => [p[0] * floorScale, p[2] * heightScale, p[1] * floorScale] as const
  const a = w(points[0]!), b = w(points[1]!), c = w(points[2]!)
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const nx = u[1]! * v[2]! - u[2]! * v[1]!, ny = u[2]! * v[0]! - u[0]! * v[2]!, nz = u[0]! * v[1]! - u[1]! * v[0]!
  const len = Math.hypot(nx, ny, nz)
  return len < 1e-9 ? 0 : Math.abs(ny) / len
}

/**
 * A model under the weather it reports: snow on what faces the sky, darker wet surfaces. A new asset;
 * the original is shared by every site with the same model and stays as it is.
 */
export function weathered(asset: InkAsset, look: SiteLook | null | undefined): InkAsset {
  const q = quantised(look)
  if (!q || (!q.snow && !q.wet)) return asset
  const faces = asset.faces.map((f) => {
    if (sentinel(f.color) || f.color === palette.glass) return f
    const up = skyward(f.points), low = Math.max(...f.points.map((p) => p[2])) < 1.5
    let color = f.color
    if (q.wet) color = mixTone(color, 1 - q.wet * (up > 0.5 || low ? 0.22 : 0.08))
    if (q.snow && up > 0.5) color = blend(color, SNOW, Math.min(0.92, q.snow * (0.55 + up * 0.4)))
    if (color === f.color) return f
    const pattern = q.snow && up > 0.5 && q.snow >= 0.5 ? 0 : f.pattern
    return pattern === undefined ? { ...f, color } : { ...f, color, pattern }
  })
  return { ...asset, id: `${asset.id}${lookKey(q)}`, faces }
}

/**
 * Standing water on a plot `a` by `b` (cells, half sizes): a few puddles at a quarter, more at a half,
 * a sheet over the whole plot from three quarters, a few centimetres deep.
 */
export function standingWater(d: Drawing, a: number, b: number, level: number) {
  const q = quarter(level)
  if (!q) return
  const water = { color: palette.water, pattern: 6 }
  const z = 0.07 + q * 0.12
  if (q >= 0.75) {
    d.asset.faces.push({ points: [[-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]], color: mixTone(palette.water, 1.04), pattern: 6 })
    return
  }
  const spots: ReadonlyArray<readonly [number, number, number, number]> = [[-0.45, 0.35, 0.22, 0.12], [0.4, -0.4, 0.18, 0.14], [0.15, 0.55, 0.26, 0.1], [-0.3, -0.5, 0.2, 0.1], [0.55, 0.2, 0.16, 0.16], [-0.6, -0.05, 0.14, 0.2]]
  for (const [x, y, ra, rb] of spots.slice(0, q >= 0.5 ? 6 : 3)) {
    const cu = x * a, cv = y * b, ru = ra * a * (0.7 + q), rv = rb * b * (0.7 + q)
    const ring: Vertex[] = Array.from({ length: 8 }, (_, k) => [cu + Math.cos((k / 8) * Math.PI * 2) * ru, cv + Math.sin((k / 8) * Math.PI * 2) * rv, z])
    d.asset.faces.push({ points: ring, color: water.color, pattern: water.pattern })
  }
}

/**
 * A pump house standing at height `z` (units) on the edge of a plot, a brick hut with its pipe running
 * down to where the water is drawn (`pipeTo`), when the site reports pumping.
 */
export function pumpHouse(d: Drawing, u: number, v: number, pipeTo: Vertex, z = 0) {
  const zm = z / Z
  box(d, u, v, 0, 0, 1.4, 1.2, zm, 2.4, mat.redBrick())
  box(d, u, v, 0, 0, 1.6, 1.4, zm + 2.4, 0.2, mat.plain(palette.concreteShade))
  box(d, u, v, 1.42, 0, 0.02, 0.4, zm, 1.9, mat.plain(palette.doorGreen), null)
  const [pu, pv, pz] = pipeTo, n = 10
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n
    const at: Vertex = [u + (pu - u) * t, v + (pv - v) * t, z + 0.6 * Z + (pz - z - 0.6 * Z) * t]
    can(d, at[0], at[1], 0, 0, 0.16, at[2] / Z - 0.16, 0.32, mat.plain(palette.concreteShade), mat.plain(palette.concreteShade), 6)
  }
}

/** Scaffolding round a building `a` by `b` (cells) up to `h` units, rising with `progress`, and a repair crew. */
export function repairWorks(d: Drawing, a: number, b: number, h: number, progress: number) {
  const top = Math.max(2.4, (h / Z) * (0.35 + 0.65 * quarter(progress)))
  const pole = mat.plain(0x8c7a5b)
  for (const [x, y] of [[-a, -b], [a, -b], [-a, b], [a, b], [0, b], [0, -b]] as const) box(d, x, y, 0, 0, 0.05, 0.05, 0, top + 0.6, pole, null)
  for (let lift = 1.8; lift <= top; lift += 1.8) {
    box(d, 0, b + 0.06 * C, 0, 0, a / C, 0.35, lift, 0.06, mat.timber(), mat.timber())
    box(d, a + 0.06 * C, 0, 0, 0, 0.35, b / C, lift, 0.06, mat.timber(), mat.timber())
  }
  for (const [x, y, hat] of [[a * 0.5, b + 0.9 * C, "cap"], [a + 0.9 * C, -b * 0.4, "brim"]] as const) {
    const r = person(d, x, y, { coat: palette.workBlue, hat }, 0, "up")
    box(d, r.hand[0], r.hand[1], 0, 0, 0.02, 0.02, r.hand[2] / Z, 0.35, mat.plain(palette.timber))
    box(d, r.hand[0], r.hand[1], 0, 0, 0.06, 0.03, r.hand[2] / Z + 0.35, 0.08, mat.plain(palette.concreteShade))
  }
}

/** A barrier across a stopped site's way in: a red-and-white striped pole on two trestles. */
export function stoppedBarrier(d: Drawing, u: number, v: number, along: "u" | "v" = "v") {
  for (const s of [-1, 1]) box(d, u + (along === "u" ? s * 0.9 * C : 0), v + (along === "v" ? s * 0.9 * C : 0), 0, 0, 0.08, 0.08, 0, 0.9, mat.plain(palette.timber))
  for (let k = 0; k < 6; k++) {
    const t = -0.9 + 0.3 * k + 0.15
    box(d, u + (along === "u" ? t * C : 0), v + (along === "v" ? t * C : 0), 0, 0, along === "u" ? 0.15 : 0.04, along === "v" ? 0.15 : 0.04, 0.9, 0.08, mat.plain(k % 2 ? 0xf3efe6 : palette.lacquer))
  }
}

/**
 * A model as its site reports: weathered, with standing water over its plot (`P` cells from its middle),
 * a pump house when pumping, scaffolding and a repair crew round its walls (`half` cells, `height` units),
 * or a barrier when stopped. With no reported state it is the model itself.
 */
export function sitedAsset(asset: InkAsset, look: SiteLook | null | undefined, P: number, half: number, height: number): InkAsset {
  const q = quantised(look)
  if (!q) return asset
  const out = weathered(asset, q)
  const d = new Drawing(out.id, out.title, out.note)
  standingWater(d, P, P, q.water)
  if (q.pumping) pumpHouse(d, P * 0.78, -P * 0.78, [P * 0.1, -P * 0.1, 0.4])
  if (q.state === "repair") repairWorks(d, half, half, height, q.repair ?? 0)
  if (q.state === "stopped") stoppedBarrier(d, P * 0.92, 0)
  return { ...out, id: `${asset.id}${lookKey(q)}`, faces: [...out.faces, ...d.asset.faces], strokes: [...out.strokes, ...d.asset.strokes] }
}
