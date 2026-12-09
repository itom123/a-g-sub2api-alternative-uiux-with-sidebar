/**
 * AG change (not upstream): the town's 水陆空 in motion. Vessels lie at the quay and aircraft on the apron; a
 * journey (from AG's atlas: a shipment to or from another town) is played at its real times: loading, casting
 * off and steaming out along the river or the fairway towards the other town's bearing, or taxiing, taking off
 * and climbing away on it; and the reverse on arrival, the vessel or aircraft coming in from that bearing,
 * berthing or landing, and unloading. Lorries carry the load between the quay or apron and the town while it
 * works. A journey can be replayed now (`replay`), its own timing kept.
 *
 * Speeds are the craft's own, in cells a second (1 cell ≈ 9.8 m): a barge 0.35 (12 km/h), a coaster 0.6, a
 * sampan 0.25; an aircraft taxis at 0.3, lifts off at 4 and cruises at 7.
 */
import { Container3D } from "@pixi/3d"
import { buildAsset, type BuiltAsset } from "./assets/renderer.ts"
import { vertex3 } from "./assets/space.ts"
import { Drawing, palette, type InkAsset } from "./assets/primitives.ts"
import { bargeAsset, biplaneAsset, freighterAsset, lorryAsset, sampanAsset, twinAsset } from "./assets/craft.ts"

export type XY = readonly [number, number]

/** A pose of a craft: cells along the ground, height units up, heading in radians; seconds on its own timeline. */
export interface CraftPose { readonly x: number; readonly y: number; readonly z: number; readonly heading: number; readonly t: number }
/** A vessel's planned way out and back (AG's `town/src/manoeuvre.ts`: every pose afloat). */
export interface CraftManoeuvre { readonly departure: ReadonlyArray<CraftPose>; readonly arrival: ReadonlyArray<CraftPose>; readonly bearing: number }

export interface TrafficWater {
  readonly kind: "jetty" | "wharf" | "port"
  readonly on: "river" | "sea"
  /** Where the vessel lies at rest, bow-out; a second berth's vessel stays put. */
  readonly berth: { readonly x: number; readonly y: number; readonly heading: number }
  readonly second?: { readonly x: number; readonly y: number; readonly heading: number }
  readonly vessel: { readonly length: number; readonly beam: number }
  readonly manoeuvres: ReadonlyArray<CraftManoeuvre>
  /** The lorries' road: from the quay into the town. */
  readonly road: ReadonlyArray<XY>
}
export interface TrafficAir {
  readonly kind: "airstrip" | "airfield"
  /** The flight to and from a bearing (AG's `manoeuvre.ts`): when the roll starts, when the wheels touch, and the stand. */
  readonly flight: (bearing: number) => { readonly departure: ReadonlyArray<CraftPose>; readonly arrival: ReadonlyArray<CraftPose>; readonly rollAt: number; readonly touchAt: number; readonly stand: { readonly x: number; readonly y: number; readonly heading: number } }
  readonly stand: { readonly x: number; readonly y: number; readonly heading: number }
  readonly road: ReadonlyArray<XY>
}
export interface TrafficJourney {
  readonly id: string
  readonly mode: "water" | "air"
  /** Leaving the town (true) or coming to it. */
  readonly out: boolean
  /** Milliseconds since the epoch. */
  readonly departsAt: number
  readonly arrivesAt: number
  /** The other town's bearing on the grid, in radians (0 along +x). */
  readonly bearing: number
}

/** How long a vessel loads before it leaves, and unloads after it berths; the same for an aircraft. */
const WORK_MS = 10 * 60_000

interface Pose { x: number; y: number; z: number; heading: number }
const at = (path: ReadonlyArray<XY>, s: number): Pose => {
  let left = Math.max(0, s)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (left <= l || i === path.length - 1) {
      const t = l > 0 ? Math.min(1, left / l) : 0
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: 0, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
    }
    left -= l
  }
  const p = path[0] ?? [0, 0]
  return { x: p[0], y: p[1], z: 0, heading: 0 }
}
const lengthOf = (path: ReadonlyArray<XY>) => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1]![0], p[1] - path[i - 1]![1]) : 0), 0)
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const signed = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
/** A pose along a timeline, by its time. */
const poseAt = (poses: ReadonlyArray<CraftPose>, t: number): Pose => {
  if (t <= poses[0]!.t) return poses[0]!
  if (t >= poses.at(-1)!.t) return poses.at(-1)!
  let lo = 0, hi = poses.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (poses[mid]!.t <= t) lo = mid; else hi = mid }
  const a = poses[lo]!, b = poses[hi]!, u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, heading: a.heading + signed(a.heading, b.heading) * u }
}

/** The shadow an aircraft casts on the ground: a soft dark cross of its wings and body, `span` cells across. */
const shadowAsset = (span: number, length: number): InkAsset => {
  const d = new Drawing("craft-shadow", "Shadow", "")
  const quad = (u0: number, v0: number, u1: number, v1: number) => d.asset.faces.push({ points: [[u0, v0, 0], [u1, v0, 0], [u1, v1, 0], [u0, v1, 0]], color: palette.ink, opacity: 0.22 })
  quad(-span * 0.08, -span / 2, span * 0.08, span / 2)
  quad(-length / 2, -span * 0.06, length / 2, span * 0.06)
  return d.asset
}

/** A model shown or hidden, placed each frame. */
class Piece {
  readonly built: BuiltAsset
  constructor(asset: InkAsset, parent: Container3D) {
    this.built = buildAsset(asset, { batchFaces: true })
    this.built.group.visible = false
    parent.addChild(this.built.group)
  }
  place(p: Pose | null) {
    const g = this.built.group
    g.visible = p !== null
    if (!p) return
    g.position.set(...vertex3([p.x, p.y, p.z]))
    g.rotation.y = -p.heading
  }
  dispose() { this.built.dispose() }
}

export class Traffic {
  readonly group = new Container3D({ label: "traffic" })
  private readonly vessel: Piece | null
  private readonly second: Piece | null
  private readonly aircraft: Piece | null
  private readonly shadow: Piece | null
  private readonly lorries: Array<Piece> = []
  private journeys: ReadonlyArray<TrafficJourney> = []
  private shift = new Map<string, number>()
  private last = ""

  private readonly water: TrafficWater | null
  private readonly air: TrafficAir | null

  constructor(water: TrafficWater | null, air: TrafficAir | null) {
    this.water = water
    this.air = air
    const sea = water?.on === "sea"
    this.vessel = water ? new Piece(water.kind === "jetty" ? sampanAsset() : sea ? freighterAsset(water.vessel.length, water.vessel.beam) : bargeAsset(), this.group) : null
    // A port's second berth keeps a barge in view.
    this.second = water?.second ? new Piece(bargeAsset(false), this.group) : null
    this.aircraft = air ? new Piece(air.kind === "airfield" ? twinAsset() : biplaneAsset(), this.group) : null
    this.shadow = air ? new Piece(air.kind === "airfield" ? shadowAsset(3.3, 2.4) : shadowAsset(1.6, 1.1), this.group) : null
    for (let i = 0; i < 2 && (water || air); i++) this.lorries.push(new Piece(lorryAsset(), this.group))
  }

  setJourneys(list: ReadonlyArray<TrafficJourney>) { this.journeys = list }

  /** Plays a journey's departure (or arrival) from a few seconds from `now`, its own timing kept. */
  replay(id: string, part: "departure" | "arrival", now: number) {
    const j = this.journeys.find((q) => q.id === id)
    if (!j) return false
    // A departure starts its roll or its casting off a little after now (an aircraft taxis first); an arrival's
    // approach starts now, the craft coming in from the other town's way.
    const lead = part === "departure" ? (j.mode === "air" ? 70_000 : 4_000) : j.mode === "air" ? 60_000 : 240_000
    this.shift.set(id, now + lead - (part === "departure" ? j.departsAt : j.arrivesAt))
    return true
  }

  /** Places everything for `now` (ms); true when anything is moving, so the frame is drawn. */
  update(now: number): boolean {
    let moving = false
    const timed = this.journeys.map((j) => {
      const s = this.shift.get(j.id) ?? 0
      return { ...j, departsAt: j.departsAt + s, arrivesAt: j.arrivesAt + s }
    })
    // Water: the journey nearest its departure or arrival has the vessel; it follows its planned manoeuvre.
    if (this.water && this.vessel) {
      const w = this.water
      const wayFor = (bearing: number) => [...w.manoeuvres].sort((a, b) => turn(a.bearing, bearing) - turn(b.bearing, bearing))[0]
      let pose: Pose | null = { x: w.berth.x, y: w.berth.y, z: 0, heading: w.berth.heading }
      let working = false
      const near = timed.filter((q) => q.mode === "water").sort((a, b) => Math.min(Math.abs(now - a.departsAt), Math.abs(now - a.arrivesAt)) - Math.min(Math.abs(now - b.departsAt), Math.abs(now - b.arrivesAt)))
      for (const j of near) {
        const m = wayFor(j.bearing)
        if (!m) break
        if (j.out) {
          if (now >= j.departsAt - WORK_MS && now < j.departsAt) { working = true; break }
          const t = (now - j.departsAt) / 1000
          if (t >= 0 && t <= m.departure.at(-1)!.t) { pose = poseAt(m.departure, t); moving = true; break }
          // Gone: away on its journey until it is due at the other end.
          if (t >= 0 && now < j.arrivesAt) { pose = null; break }
        } else {
          const span = m.arrival.at(-1)!.t, start = j.arrivesAt - span * 1000
          if (now >= start && now < j.arrivesAt) { pose = poseAt(m.arrival, (now - start) / 1000); moving = true; break }
          if (now >= j.arrivesAt && now < j.arrivesAt + WORK_MS) { working = true; break }
          // Not here yet: on its way from the other town.
          if (now >= j.departsAt && now < start) { pose = null; break }
        }
      }
      this.vessel.place(pose)
      if (this.second && w.second) this.second.place({ x: w.second.x, y: w.second.y, z: 0, heading: w.second.heading })
      if (working) moving = this.shuttle(now, w.road) || moving
    }
    if (this.air && this.aircraft) {
      const a = this.air
      let pose: Pose | null = { x: a.stand.x, y: a.stand.y, z: 0, heading: a.stand.heading }
      let working = false
      const near = timed.filter((q) => q.mode === "air").sort((p, q) => Math.min(Math.abs(now - p.departsAt), Math.abs(now - p.arrivesAt)) - Math.min(Math.abs(now - q.departsAt), Math.abs(now - q.arrivesAt)))
      for (const j of near) {
        const f = a.flight(j.bearing)
        if (j.out) {
          // The roll starts at the departure time; the taxi before it.
          const start = j.departsAt - f.rollAt * 1000
          if (now >= j.departsAt - WORK_MS && now < start) { working = true; break }
          const t = (now - start) / 1000
          if (t >= 0 && t <= f.departure.at(-1)!.t) { pose = poseAt(f.departure, t); moving = true; break }
          // Gone: away on its journey until it is due at the other end.
          if (t >= 0 && now < j.arrivesAt) { pose = null; break }
        } else {
          // The wheels touch at the arrival time; the approach before it, the rollout and taxi in after.
          const start = j.arrivesAt - f.touchAt * 1000, t = (now - start) / 1000
          if (t >= 0 && t <= f.arrival.at(-1)!.t) { pose = poseAt(f.arrival, t); moving = true; break }
          if (t > f.arrival.at(-1)!.t && now < j.arrivesAt + WORK_MS) { working = true; break }
          // Not here yet: on its way from the other town.
          if (now >= j.departsAt && t < 0) { pose = null; break }
        }
      }
      this.aircraft.place(pose)
      // In the air, its shadow keeps to the ground beneath it, a little off towards the light's far side.
      this.shadow?.place(pose && pose.z > 1 ? { x: pose.x + pose.z * 0.0035, y: pose.y + pose.z * 0.0035, z: -0.12, heading: pose.heading } : null)
      if (working) moving = this.shuttle(now, a.road) || moving
    }
    if (!moving) for (const l of this.lorries) if (l.built.group.visible && this.last !== "") l.place(null)
    this.last = moving ? "moving" : "still"
    return moving
  }

  /** Lorries back and forth along a road while a craft works: one going, one coming. */
  private shuttle(now: number, road: ReadonlyArray<XY>) {
    if (road.length < 2) return false
    const len = lengthOf(road), period = (2 * len) / 0.5
    for (const [i, lorry] of this.lorries.entries()) {
      const t = ((now / 1000 + i * period * 0.5) % period)
      const s = t < period / 2 ? t * 0.5 : len - (t - period / 2) * 0.5
      const p = at(road, s)
      lorry.place({ ...p, heading: t < period / 2 ? p.heading : p.heading + Math.PI })
    }
    return true
  }

  dispose() {
    for (const p of [this.vessel, this.second, this.aircraft, this.shadow, ...this.lorries]) p?.dispose()
    this.group.destroy({ children: true })
  }
}
