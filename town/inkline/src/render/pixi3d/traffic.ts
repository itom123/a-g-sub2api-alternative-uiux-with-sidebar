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
  /** Opening spans over the vessel's way (`assets/bridges.ts`): lifted while it passes. */
  readonly leaves?: ReadonlyArray<TrafficLeaf>
}
/** A bascule leaf: its model drawn about its hinge, the hinge's line, and the way the leaf reaches from it. */
export interface TrafficLeaf {
  readonly asset: InkAsset
  readonly hinge: { readonly x: number; readonly y: number; readonly z: number }
  readonly axis: "x" | "y"
  readonly toward: 1 | -1
  readonly cells: ReadonlyArray<{ readonly x: number; readonly y: number }>
  /** Where road users wait while it is up. */
  readonly gates: ReadonlyArray<readonly [number, number]>
}
export interface TrafficAir {
  readonly kind: "airstrip" | "airfield"
  /** The flight to and from a bearing (AG's `manoeuvre.ts`): when the roll starts, when the wheels touch, and the stand. */
  readonly flight: (bearing: number) => { readonly departure: ReadonlyArray<CraftPose>; readonly arrival: ReadonlyArray<CraftPose>; readonly rollAt: number; readonly touchAt: number; readonly stand: { readonly x: number; readonly y: number; readonly heading: number } }
  readonly stand: { readonly x: number; readonly y: number; readonly heading: number }
  readonly road: ReadonlyArray<XY>
}
export type Craft = "sampan" | "barge" | "coaster" | "freighter" | "biplane" | "twin"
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
  /** The craft that makes it (the same at both towns); the town's own when absent. */
  readonly craft?: Craft
  /**
   * When its moving leg starts (the vessel casts off, the aircraft starts its roll) and ends (it berths, the wheels
   * touch), milliseconds since the epoch: between `departsAt` and these, the goods go to and from the quay or apron.
   * The journey's own departure and arrival when absent.
   */
  readonly movesAt?: number
  readonly movedAt?: number
}

const movesOf = (j: TrafficJourney) => (j.movesAt !== undefined && j.movesAt >= j.departsAt && j.movesAt <= j.arrivesAt ? j.movesAt : j.departsAt)
const movedOf = (j: TrafficJourney) => (j.movedAt !== undefined && j.movedAt >= movesOf(j) && j.movedAt <= j.arrivesAt ? j.movedAt : j.arrivesAt)

/** How long a vessel loads before it leaves, and unloads after it berths; the same for an aircraft. */
const WORK_MS = 10 * 60_000
/** A leaf's lift: fully open (radians), seconds to rise or fall, and how long before and after the hull passes. */
const LEAF_OPEN = (72 * Math.PI) / 180
const LEAF_RISE = 4
const LEAF_LEAD = 2
/** A lorry's reach ahead of its centre (bumper and front tyres) and behind it (tailboard), in cells. */
const LORRY_FRONT = 0.4
const LORRY_REAR = 0.4
/**
 * Seconds the way is closed before a leaf rises, so whoever is on it has crossed: a whole lorry's time over it, front
 * bumper on to tailboard off (half a cell a second), and half a second more.
 */
const clearOf = (leaf: TrafficLeaf) => (new Set(leaf.cells.map((c) => (leaf.axis === "x" ? c.y : c.x))).size + LORRY_FRONT + LORRY_REAR) / 0.5 + 0.5
/** The longest of them, for the timelines' windows. */
const LEAF_CLEAR_MOST = 13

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

const isWater = (c: Craft) => c !== "biplane" && c !== "twin"
/** A vessel's class by its length in cells (a sampan 1.6, a barge 3.8, a coaster 5.2, a freighter 7). */
const craftOfLength = (length: number): Craft => (length <= 2.5 ? "sampan" : length <= 4.5 ? "barge" : length <= 6 ? "coaster" : "freighter")
const craftAsset = (c: Craft): InkAsset =>
  c === "sampan" ? sampanAsset() : c === "barge" ? bargeAsset() : c === "coaster" ? freighterAsset(5.2, 1.0) : c === "freighter" ? freighterAsset(7, 1.2) : c === "twin" ? twinAsset() : biplaneAsset()

/** A model shown or hidden, placed each frame. */
class Piece {
  readonly built: BuiltAsset
  constructor(asset: InkAsset, parent: Container3D) {
    this.built = buildAsset(asset, { batchFaces: true })
    this.built.group.visible = false
    parent.addChild(this.built.group)
  }
  /** Where it was last placed (null: hidden), for diagnostics. */
  shown: Pose | null = null
  place(p: Pose | null) {
    const g = this.built.group
    g.visible = p !== null
    this.shown = p
    if (!p) return
    g.position.set(...vertex3([p.x, p.y, p.z]))
    g.rotation.y = -p.heading
  }
  dispose() { this.built.dispose() }
}

/** A bascule leaf in the scene: open by an angle about its hinge. */
class LeafPiece {
  readonly built: BuiltAsset
  readonly leaf: TrafficLeaf
  private angle = -1
  constructor(leaf: TrafficLeaf, parent: Container3D) {
    this.leaf = leaf
    this.clear = Math.min(LEAF_CLEAR_MOST, clearOf(leaf))
    this.built = buildAsset(leaf.asset, { batchFaces: true })
    this.built.group.position.set(...vertex3([leaf.hinge.x, leaf.hinge.y, leaf.hinge.z]))
    parent.addChild(this.built.group)
    this.open(0)
  }
  /** The way over it is closed: no one goes on (from a few seconds before it rises until it is down again). */
  closed = false
  /** Seconds the way is closed before it rises (`clearOf`). */
  readonly clear: number
  /** Whether it is up (or going up or down) now. */
  get up() { return this.angle > 0.01 }
  /** Its angle now (radians). */
  get lift() { return Math.max(0, this.angle) }
  /** Lifts the leaf to `a` radians; whether it moved. */
  open(a: number) {
    if (Math.abs(a - this.angle) < 1e-4) return false
    this.angle = a
    const g = this.built.group
    // Its far end rises: about the hinge's own line (x or y on the ground).
    if (this.leaf.axis === "x") g.rotation.x = -this.leaf.toward * a
    else g.rotation.z = this.leaf.toward * a
    return true
  }
  dispose() { this.built.dispose() }
}

/**
 * When a hull is under a leaf along a timeline (seconds): the spans of time any part of it (its length and beam,
 * sampled every quarter cell) lies over the leaf's cells. A vessel lying beside the leaf, or a way that passes beside
 * it, never opens it.
 */
const nearTimes = (poses: ReadonlyArray<CraftPose>, cells: ReadonlyArray<{ readonly x: number; readonly y: number }>, hull: { readonly length: number; readonly beam: number }) => {
  const spans: Array<[number, number]> = []
  if (!poses.length) return spans
  const end = poses.at(-1)!.t
  const under = (px: number, py: number) => cells.some((c) => px > c.x && px < c.x + 1 && py > c.y && py < c.y + 1)
  let open: number | null = null
  for (let t = 0; t <= end + 0.25; t += 0.25) {
    const p = poseAt(poses, Math.min(t, end))
    const ax = Math.cos(p.heading), ay = Math.sin(p.heading)
    let near = false
    for (let s = -hull.length / 2; s <= hull.length / 2 + 1e-9 && !near; s += 0.25)
      for (const o of [-hull.beam / 2, 0, hull.beam / 2]) if (under(p.x + ax * s - ay * o, p.y + ay * s + ax * o)) { near = true; break }
    if (near && open === null) open = t
    if (!near && open !== null) { spans.push([open, t]); open = null }
  }
  if (open !== null) spans.push([open, end])
  return spans
}

/** A leaf's angle at time `t` of a timeline: open from a little before the hull comes near until a little after it has gone. */
/** Whether the way over a leaf is closed at time `t`: from a little before it rises until it is down. */
const closedAt = (spans: ReadonlyArray<[number, number]>, t: number, clear: number) =>
  spans.some(([from, to]) => t >= from - LEAF_LEAD - LEAF_RISE - clear && t <= to + LEAF_LEAD + LEAF_RISE)
const liftAt = (spans: ReadonlyArray<[number, number]>, t: number) => {
  let a = 0
  for (const [from, to] of spans) {
    const up0 = from - LEAF_LEAD - LEAF_RISE, up1 = from - LEAF_LEAD, down0 = to + LEAF_LEAD, down1 = to + LEAF_LEAD + LEAF_RISE
    const k = t < up0 || t > down1 ? 0 : t < up1 ? (t - up0) / LEAF_RISE : t <= down0 ? 1 : 1 - (t - down0) / LEAF_RISE
    a = Math.max(a, k)
  }
  // Eased, as a counterweighted leaf swings.
  return LEAF_OPEN * (a * a * (3 - 2 * a))
}

export class Traffic {
  readonly group = new Container3D({ label: "traffic" })
  /** The town's own craft at its quay and on its apron, and the others a journey may bring, made when first needed. */
  private readonly home: { water: Craft | null; air: Craft | null }
  private readonly crafts = new Map<Craft, Piece>()
  private readonly shadows = new Map<Craft, Piece>()
  private readonly second: Piece | null
  private readonly lorries: Array<Piece> = []
  /** Each lorry's paused time (ms) and where it was last drawn. */
  private readonly lorryState: Array<{ delay: number; at: Pose | null }> = []
  private lastNow: number | null = null
  private readonly leaves: Array<LeafPiece> = []
  /** Each manoeuvre's times near each leaf, worked out once. */
  private readonly leafTimes = new Map<CraftManoeuvre, { departure: Array<Array<[number, number]>>; arrival: Array<Array<[number, number]>> }>()
  private journeys: ReadonlyArray<TrafficJourney> = []
  private shift = new Map<string, number>()
  private last = ""

  private readonly water: TrafficWater | null
  private readonly air: TrafficAir | null
  /** The road's height at a point (a bridge's deck or ramp; 0 elsewhere), for the lorries. */
  private readonly deck: (x: number, y: number) => number

  constructor(water: TrafficWater | null, air: TrafficAir | null, deck: (x: number, y: number) => number = () => 0) {
    this.water = water
    this.air = air
    this.deck = deck
    this.home = { water: water ? craftOfLength(water.kind === "jetty" ? 1.6 : water.vessel.length) : null, air: air ? (air.kind === "airfield" ? "twin" : "biplane") : null }
    // A port's second berth keeps a barge in view.
    this.second = water?.second ? new Piece(bargeAsset(false), this.group) : null
    for (let i = 0; i < 2 && (water || air); i++) this.lorries.push(new Piece(lorryAsset(), this.group))
    for (const leaf of water?.leaves ?? []) this.leaves.push(new LeafPiece(leaf, this.group))
  }

  /** The leaves' angles while the vessel is at `t` seconds into a manoeuvre's departure or arrival (closed otherwise). */
  private lift(m: CraftManoeuvre | null, part: "departure" | "arrival", t: number) {
    let moved = false
    if (!this.leaves.length) return false
    let times = m ? this.leafTimes.get(m) : undefined
    if (m && !times && this.water) {
      const hull = this.water.vessel
      times = {
        departure: this.leaves.map((l) => nearTimes(m.departure, l.leaf.cells, hull)),
        arrival: this.leaves.map((l) => nearTimes(m.arrival, l.leaf.cells, hull))
      }
      this.leafTimes.set(m, times)
    }
    this.leaves.forEach((l, i) => {
      l.closed = times ? closedAt(times[part][i]!, t, l.clear) : false
      moved = l.open(times ? liftAt(times[part][i]!, t) : 0) || moved
    })
    return moved
  }

  /** The model of a craft, made the first time it is needed. */
  private piece(craft: Craft) {
    let p = this.crafts.get(craft)
    if (!p) { p = new Piece(craftAsset(craft), this.group); this.crafts.set(craft, p) }
    return p
  }
  private shadowOf(craft: Craft) {
    let p = this.shadows.get(craft)
    if (!p) { p = new Piece(craft === "twin" ? shadowAsset(3.3, 2.4) : shadowAsset(1.6, 1.1), this.group); this.shadows.set(craft, p) }
    return p
  }
  /** Shows one craft of a kind (by water or by air) at a pose, the rest of that kind hidden. */
  private show(kind: "water" | "air", craft: Craft | null, pose: Pose | null) {
    for (const [c, p] of this.crafts) if (isWater(c) === (kind === "water") && c !== craft) p.place(null)
    if (craft) this.piece(craft).place(pose)
  }

  setJourneys(list: ReadonlyArray<TrafficJourney>) { this.journeys = list }

  /** Plays a journey's departure (or arrival) from a few seconds from `now`, its own timing kept. */
  replay(id: string, part: "departure" | "arrival", now: number) {
    const j = this.journeys.find((q) => q.id === id)
    if (!j) return false
    // A departure casts off (or starts its roll) a little after now (an aircraft taxis first); an arrival's approach
    // starts now, the craft coming in from the other town's way, to berth (or touch down) at its moving leg's end.
    const lead = part === "departure" ? (j.mode === "air" ? 70_000 : 4_000) : j.mode === "air" ? 60_000 : 240_000
    this.shift.set(id, now + lead - (part === "departure" ? movesOf(j) : movedOf(j)))
    return true
  }

  /** Places everything for `now` (ms); true when anything is moving, so the frame is drawn. */
  update(now: number): boolean {
    let moving = false, shuttling = false
    const dt = this.lastNow === null ? 0 : Math.max(0, Math.min(1000, now - this.lastNow))
    this.lastNow = now
    // Each journey on its own clock: loaded at the quay (or apron) from its departure until its moving leg starts,
    // under way through that leg, and unloaded at the other end from the leg's end until the goods are received.
    const timed = this.journeys.map((j) => {
      const s = this.shift.get(j.id) ?? 0
      return { ...j, departsAt: j.departsAt + s, arrivesAt: j.arrivesAt + s, moves: movesOf(j) + s, moved: movedOf(j) + s }
    })
    const nearest = (list: typeof timed) => [...list].sort((a, b) => Math.min(Math.abs(now - a.moves), Math.abs(now - a.moved)) - Math.min(Math.abs(now - b.moves), Math.abs(now - b.moved)))
    // Water: the journey nearest its casting off or berthing has the vessel; it follows its planned manoeuvre.
    if (this.water && this.home.water) {
      const w = this.water
      const wayFor = (bearing: number) => [...w.manoeuvres].sort((a, b) => turn(a.bearing, bearing) - turn(b.bearing, bearing))[0]
      let pose: Pose | null = { x: w.berth.x, y: w.berth.y, z: 0, heading: w.berth.heading }
      let working = false
      let leafAt: { m: CraftManoeuvre; part: "departure" | "arrival"; t: number } | null = null
      // The craft at the quay: the journey's own while it is loading, under way or unloading, else the town's.
      let craft: Craft = this.home.water
      for (const j of nearest(timed.filter((q) => q.mode === "water"))) {
        const m = wayFor(j.bearing)
        if (!m) break
        const own: Craft = j.craft && isWater(j.craft) ? j.craft : this.home.water
        if (j.out) {
          const t = (now - j.moves) / 1000, span = m.departure.at(-1)!.t
          // The leaves rise ahead of a hull that must pass under one, even while it is still loading.
          if (t >= -(LEAF_LEAD + LEAF_RISE + LEAF_CLEAR_MOST) && t <= span + LEAF_LEAD + LEAF_RISE) leafAt = { m, part: "departure", t }
          if (now >= j.departsAt && now < j.moves) { working = now >= j.moves - WORK_MS; craft = own; break }
          if (t >= 0 && t <= span) { pose = poseAt(m.departure, t); moving = true; craft = own; break }
          // Gone: away on its journey until it is due at the other end.
          if (t >= 0 && now < j.arrivesAt) { pose = null; break }
        } else {
          const span = m.arrival.at(-1)!.t, start = j.moved - span * 1000
          const t = (now - start) / 1000
          if (t >= -(LEAF_LEAD + LEAF_RISE + LEAF_CLEAR_MOST) && t <= span + LEAF_LEAD + LEAF_RISE) leafAt = { m, part: "arrival", t }
          if (now >= start && now < j.moved) { pose = poseAt(m.arrival, t); moving = true; craft = own; break }
          if (now >= j.moved && now < j.arrivesAt) { working = now < j.moved + WORK_MS; craft = own; break }
          // Not here yet: on its way from the other town.
          if (now >= j.departsAt && now < start) { pose = null; break }
        }
      }
      this.show("water", craft, pose)
      moving = this.lift(leafAt?.m ?? null, leafAt?.part ?? "departure", leafAt?.t ?? 0) || moving
      if (this.second && w.second) this.second.place({ x: w.second.x, y: w.second.y, z: 0, heading: w.second.heading })
      if (working) { moving = this.shuttle(now, dt, w.road) || moving; shuttling = true }
    }
    if (this.air && this.home.air) {
      const a = this.air
      let pose: Pose | null = { x: a.stand.x, y: a.stand.y, z: 0, heading: a.stand.heading }
      let working = false
      // The aircraft: the journey's own airframe (the biplane whenever either end is an airstrip), else the town's.
      let craft: Craft = this.home.air
      for (const j of nearest(timed.filter((q) => q.mode === "air"))) {
        const f = a.flight(j.bearing)
        const own: Craft = j.craft && !isWater(j.craft) ? j.craft : this.home.air
        if (j.out) {
          // The roll starts when the flight leg does; the taxi before it.
          const start = j.moves - f.rollAt * 1000
          if (now >= j.departsAt && now < start) { working = now >= start - WORK_MS; craft = own; break }
          const t = (now - start) / 1000
          if (t >= 0 && t <= f.departure.at(-1)!.t) { pose = poseAt(f.departure, t); moving = true; craft = own; break }
          // Gone: away on its journey until it is due at the other end.
          if (t >= 0 && now < j.arrivesAt) { pose = null; break }
        } else {
          // The wheels touch when the flight leg ends; the approach before it, the rollout and taxi in after.
          const start = j.moved - f.touchAt * 1000, t = (now - start) / 1000, span = f.arrival.at(-1)!.t
          if (t >= 0 && t <= span) { pose = poseAt(f.arrival, t); moving = true; craft = own; break }
          if (t > span && now < j.arrivesAt) { working = now < start + span * 1000 + WORK_MS; craft = own; break }
          // Not here yet: on its way from the other town.
          if (now >= j.departsAt && t < 0) { pose = null; break }
        }
      }
      this.show("air", craft, pose)
      // In the air, its shadow keeps to the ground beneath it, a little off towards the light's far side.
      for (const [c, p] of this.shadows) if (c !== craft) p.place(null)
      this.shadowOf(craft).place(pose && pose.z > 1 ? { x: pose.x + pose.z * 0.0035, y: pose.y + pose.z * 0.0035, z: -0.12, heading: pose.heading } : null)
      if (working) { moving = this.shuttle(now, dt, a.road) || moving; shuttling = true }
    }
    // The lorries are out only while a craft is loaded or unloaded.
    if (!shuttling) for (const [i, l] of this.lorries.entries()) if (l.built.group.visible || l.shown) { l.place(null); this.lorryState[i] = { delay: 0, at: null } }
    this.last = moving ? "moving" : "still"
    return moving
  }

  /** Binds the walkers' `bridgeHints.hold` to this traffic's leaves, passing on where each walker was last drawn. */
  bindHints(hints: { hold: (x: number, y: number, from?: readonly [number, number] | null) => readonly [number, number] | null }) {
    hints.hold = (x, y, from) => this.hold(x, y, from ?? null)
  }

  /** Diagnostics for rendered acceptance tests: each leaf's angle, each lorry's and craft's pose (null: hidden). */
  probe() {
    return {
      leaves: this.leaves.map((l) => l.lift),
      lorries: this.lorries.map((l) => l.shown),
      crafts: Object.fromEntries([...this.crafts].map(([c, p]) => [c, p.shown]))
    }
  }

  /**
   * Where a road user at (x, y) waits while the way over an opening span is closed, or null to go on. Coming to the
   * leaf, it stays where it was last drawn (`from`, short of the leaf, on its own side); one already on it crosses
   * while the way is clearing, and only one still caught on it as it starts to rise steps off at the end it came
   * from. The walkers ask through `bridgeHints.hold`.
   */
  hold(x: number, y: number, from: readonly [number, number] | null = null): readonly [number, number] | null {
    const on = (l: LeafPiece, px: number, py: number) => l.leaf.cells.some((c) => c.x === Math.floor(px) && c.y === Math.floor(py))
    for (const l of this.leaves) {
      if (!(l.closed || l.up) || !on(l, x, y)) continue
      if (from && !on(l, from[0], from[1])) return from
      if (!l.up) return null
      const [fx, fy] = from ?? [x, y]
      if (!l.leaf.gates.length) return null
      return [...l.leaf.gates].sort((a, b) => Math.hypot(a[0] - fx, a[1] - fy) - Math.hypot(b[0] - fx, b[1] - fy))[0]!
    }
    return null
  }

  /**
   * Lorries back and forth along a road while a craft works: one going, one coming, on the bridges' decks. A lorry
   * that comes to a lifted leaf stops where it is and goes on from there when the leaf is down (its run paused, not
   * skipped).
   */
  private shuttle(now: number, dt: number, road: ReadonlyArray<XY>) {
    if (road.length < 2) return false
    const len = lengthOf(road), period = (2 * len) / 0.5
    const onClosed = (x: number, y: number) => this.leaves.some((l) => (l.closed || l.up) && l.leaf.cells.some((c) => c.x === Math.floor(x) && c.y === Math.floor(y)))
    // A lorry's front (bumper and front tyres) and its tailboard, at a pose.
    const front = (q: { x: number; y: number }, h: number): readonly [number, number] => [q.x + Math.cos(h) * LORRY_FRONT, q.y + Math.sin(h) * LORRY_FRONT]
    const rear = (q: { x: number; y: number }, h: number): readonly [number, number] => [q.x - Math.cos(h) * LORRY_REAR, q.y - Math.sin(h) * LORRY_REAR]
    const touches = (q: { x: number; y: number }, h: number) => [front(q, h), [q.x, q.y] as const, rear(q, h)].some(([x, y]) => onClosed(x, y))
    for (const [i, lorry] of this.lorries.entries()) {
      const state = this.lorryState[i] ?? (this.lorryState[i] = { delay: 0, at: null })
      const where = () => {
        const t = (((now - state.delay) / 1000 + i * period * 0.5) % period + period) % period
        const p = at(road, t < period / 2 ? t * 0.5 : len - (t - period / 2) * 0.5)
        return { p, heading: t < period / 2 ? p.heading : p.heading + Math.PI }
      }
      let { p, heading } = where()
      // Coming out onto a closed way over a leaf, it starts wholly short of it, on its way to it.
      if (!state.at) for (let k = 0; k < 300 && touches(p, heading); k++) { state.delay += 100; ({ p, heading } = where()) }
      // Its front decides: it stops with its bumper short of a closed leaf, and drives off one it was already on.
      const [fx, fy] = front(p, heading)
      const wait = this.hold(fx, fy, state.at ? front(state.at, state.at.heading) : null)
      if (wait) {
        // Waiting at the leaf, wholly short of it: the run's clock stands still.
        state.delay += dt
        const was = state.at ? front(state.at, state.at.heading) : null
        // Caught on it as it rises (it should have cleared): it backs its front onto the end it came from.
        if (!state.at || !was || was[0] !== wait[0] || was[1] !== wait[1]) {
          const x = wait[0] - Math.cos(heading) * LORRY_FRONT, y = wait[1] - Math.sin(heading) * LORRY_FRONT
          state.at = { x, y, z: this.deck(x, y), heading }
        }
        lorry.place(state.at)
        continue
      }
      state.at = { x: p.x, y: p.y, z: this.deck(p.x, p.y), heading }
      lorry.place(state.at)
    }
    return true
  }

  dispose() {
    for (const p of [...this.crafts.values(), ...this.shadows.values(), this.second, ...this.lorries, ...this.leaves]) p?.dispose()
    this.group.destroy({ children: true })
  }
}
