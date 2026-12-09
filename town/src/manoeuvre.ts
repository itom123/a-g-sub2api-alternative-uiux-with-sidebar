/**
 * How the town's craft move (水陆空): every pose of a departure and an arrival, planned on the land plan's own
 * cells and checked against the whole hull, so a vessel never touches a quay, a bank or a mole and an aircraft
 * never jumps (owner direction relayed 9 December 2026: craft that "actually" use the water and the runway).
 *
 * A vessel leaving its berth first crabs sideways off the quay (as tugs or poles push it), keeping its heading,
 * into water where it can turn with room for its whole length; turns there; then follows the channel or the
 * harbour's course, its heading changing no faster than its turning circle allows. Coming in it does the same in
 * the other order: up the channel, turns in that water to lie along the quay, crabs on. An aircraft taxis from
 * its apron to the runway's end, rolls, lifts off, climbs and turns onto the other town's bearing; its arrival is
 * that flight run backwards (facing the way it moves), so every phase meets the next.
 *
 * Pure: poses in cells (and height units up for aircraft), headings in radians on the grid, times in seconds.
 */
import { apronLayout, type ApronInput } from "../inkline/src/render/pixi3d/assets/apron.ts"

export type XY = readonly [number, number]

export interface Pose {
  readonly x: number
  readonly y: number
  /** Height units above the ground (4 a metre); 0 on the water or the ground. */
  readonly z: number
  /** The way the bow (or nose) points. */
  readonly heading: number
  /** Seconds from the start of the manoeuvre. */
  readonly t: number
}

export interface Hull {
  readonly length: number
  readonly beam: number
}

/**
 * Whether a hull at a pose lies wholly on water: its whole length and beam (taken square at both ends, so a
 * hull checked one way round is checked the other way round too), sampled every quarter cell.
 */
export const afloat = (pose: { x: number; y: number; heading: number }, hull: Hull, wet: (x: number, y: number) => boolean) => {
  const ax = Math.cos(pose.heading), ay = Math.sin(pose.heading)
  const half = hull.length / 2, side = hull.beam / 2
  // Evenly from end to end (and side to side), so the samples are the same whichever way the hull points.
  const n = Math.max(2, Math.ceil((2 * half) / 0.25))
  for (let k = 0; k <= n; k++) {
    const s = -half + (2 * half * k) / n
    for (const o of [-side, 0, side]) {
      const px = pose.x + ax * s - ay * o, py = pose.y + ay * s + ax * o
      if (!wet(Math.floor(px), Math.floor(py))) return false
    }
  }
  return true
}

const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

/** Whether a hull can swing at a point from one heading to another, checked every 5 degrees. */
const canTurn = (x: number, y: number, from: number, to: number, hull: Hull, wet: (x: number, y: number) => boolean) => {
  const d = turnBetween(from, to), steps = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 36)))
  for (let i = 0; i <= steps; i++) if (!afloat({ x, y, heading: from + (d * i) / steps }, hull, wet)) return false
  return true
}

export interface WaterWay {
  /** The way the vessel goes, from near its berth out past the town (cell centres or points). */
  readonly route: ReadonlyArray<XY>
  /** Where it leads, for choosing a way by the other town's bearing. */
  readonly bearing: number
}

export interface WaterManoeuvre {
  readonly departure: ReadonlyArray<Pose>
  readonly arrival: ReadonlyArray<Pose>
  readonly bearing: number
  /** False when no clear way out was found: the vessel stays at its berth. */
  readonly clear: boolean
  /** Why not: no water to turn in off the berth, or the way grounds the hull (and where). */
  readonly why?: string
}

/**
 * A vessel's departure and arrival along one way, from its berth (`berth`, lying along the quay), at `speed`
 * cells a second. The poses are a fifth of a cell apart once under way.
 */
export const waterManoeuvre = (berth: { x: number; y: number; heading: number }, hull: Hull, way: WaterWay, wet: (x: number, y: number) => boolean, speed: number): WaterManoeuvre => {
  const fail: WaterManoeuvre = { departure: [], arrival: [], bearing: way.bearing, clear: false }
  // The side of the quay: the water is where the hull can move to.
  const nx = -Math.sin(berth.heading), ny = Math.cos(berth.heading)
  const side = afloat({ x: berth.x + nx * 0.5, y: berth.y + ny * 0.5, heading: berth.heading }, hull, wet) ? 1 : -1
  const out = { x: nx * side, y: ny * side }
  const first = way.route[Math.min(way.route.length - 1, 2)] ?? way.route[0]
  if (!first) return fail
  // 1. Crab off: sideways, a fifth of a cell at a time, until the hull can turn towards the way (or as far as the water goes).
  const crab: Array<{ x: number; y: number; heading: number }> = [{ x: berth.x, y: berth.y, heading: berth.heading }]
  let turnAt: { x: number; y: number; to: number } | null = null
  for (let k = 1; k <= 30; k++) {
    const p = { x: berth.x + out.x * 0.2 * k, y: berth.y + out.y * 0.2 * k, heading: berth.heading }
    if (!afloat(p, hull, wet)) break
    crab.push(p)
    // The way's first point a little way off (past the one the crab is reaching for).
    const next = way.route.find((q) => Math.hypot(q[0] - p.x, q[1] - p.y) > 2) ?? first
    const to = Math.atan2(next[1] - p.y, next[0] - p.x)
    // Lie along the quay facing the way, or turn where there is room for the whole hull.
    for (const target of [berth.heading, berth.heading + Math.PI, to]) {
      if (Math.cos(turnBetween(target, to)) < 0.2) continue
      if (k >= 3 && canTurn(p.x, p.y, berth.heading, target, hull, wet)) { turnAt = { x: p.x, y: p.y, to: target }; break }
    }
    if (turnAt) break
  }
  if (!turnAt) return { ...fail, why: `no room to turn off the berth (crabbed ${crab.length - 1} steps)` }
  // 2. Follow the way: aim a hull's length ahead along it, turning no faster than a circle of 0.6 of the hull's
  // length allows, a fifth of a cell a step; every pose afloat.
  const run: Array<{ x: number; y: number; heading: number }> = []
  let x = turnAt.x, y = turnAt.y, h = turnAt.to
  const route = way.route
  let i = 0
  const ds = 0.2, most = ds / Math.max(0.8, hull.length * 0.6)
  for (let step = 0; step < 4000; step++) {
    // The route's next point a look-ahead away.
    while (i < route.length - 1 && Math.hypot(route[i]![0] - x, route[i]![1] - y) < Math.max(1.2, hull.length * 0.7)) i++
    const target = route[i]!
    const want = Math.atan2(target[1] - y, target[0] - x)
    // Steer for the way as gently as the hull allows; harder where that would ground it; and where even that
    // would, stop and swing on the spot (only where the whole hull has room), then go on.
    let pose: { x: number; y: number; heading: number } | null = null
    for (const k of [1, 2, 3, 5]) {
      const nh = h + Math.max(-most * k, Math.min(most * k, turnBetween(h, want)))
      const candidate = { x: x + Math.cos(nh) * ds, y: y + Math.sin(nh) * ds, heading: nh }
      if (afloat(candidate, hull, wet)) { pose = candidate; break }
    }
    if (!pose) {
      const swing = Math.max(-Math.PI / 12, Math.min(Math.PI / 12, turnBetween(h, want)))
      if (Math.abs(swing) > 1e-3 && canTurn(x, y, h, h + swing, hull, wet)) {
        h += swing
        run.push({ x, y, heading: h })
        continue
      }
      if (run.length > 10 && i >= route.length - 1) break
      return { ...fail, why: `grounds at ${x.toFixed(1)},${y.toFixed(1)} heading ${h.toFixed(2)} after ${run.length} steps (way point ${i}/${route.length})` }
    }
    h = pose.heading
    run.push(pose)
    x = pose.x; y = pose.y
    if (i >= route.length - 1 && Math.hypot(target[0] - x, target[1] - y) < 0.5) break
  }
  if (run.length < 5) return fail
  // Times: crabbing at a tenth of the speed (at least 0.05 a second), turning 3 degrees a second, then easing
  // up to speed over the first five cells.
  const crabSpeed = Math.max(0.05, speed * 0.1)
  const departure: Array<Pose> = []
  let t = 0
  for (const [k, p] of crab.entries()) { if (k) t += 0.2 / crabSpeed; departure.push({ ...p, z: 0, t }) }
  const swing = turnBetween(berth.heading, turnAt.to), swingSteps = Math.max(1, Math.ceil(Math.abs(swing) / (Math.PI / 36)))
  for (let k = 1; k <= swingSteps; k++) { t += (Math.PI / 36) / (Math.PI / 60); departure.push({ x: turnAt.x, y: turnAt.y, z: 0, heading: berth.heading + (swing * k) / swingSteps, t }) }
  let travelled = 0
  for (const p of run) {
    travelled += ds
    const v = speed * Math.min(1, 0.25 + travelled / 5)
    t += ds / v
    departure.push({ ...p, z: 0, t })
  }
  // The arrival: the way in, facing the way it moves, until deep water where it can swing end for end; it swings
  // there, comes the rest of the way stern first (lying as it will lie), turns as it turned leaving, and crabs on.
  const total = departure.at(-1)!.t
  const underway = crab.length + swingSteps
  const back = departure.map((p, k) => ({ ...p, t: total - p.t, k })).reverse()
  let swingAt = -1
  for (let k = 0; k < back.length; k++) {
    const p = back[k]!
    if (p.k < underway) break
    if (canTurn(p.x, p.y, p.heading + Math.PI, p.heading, hull, wet)) swingAt = k
    // The deepest water nearest the berth: keep the last point that allows it before the run ends.
  }
  if (swingAt < 0) return { ...fail, why: "no water deep enough to swing end for end coming in" }
  const arrival: Array<Pose> = []
  for (let k = 0; k <= swingAt; k++) { const p = back[k]!; arrival.push({ x: p.x, y: p.y, z: 0, heading: p.heading + Math.PI, t: p.t }) }
  const pivot = back[swingAt]!, steps = 36
  for (let k = 1; k <= steps; k++) arrival.push({ x: pivot.x, y: pivot.y, z: 0, heading: pivot.heading + Math.PI - (Math.PI * k) / steps, t: pivot.t + k * 1.5 })
  const shift = steps * 1.5
  for (let k = swingAt + 1; k < back.length; k++) { const p = back[k]!; arrival.push({ x: p.x, y: p.y, z: 0, heading: p.heading, t: p.t + shift }) }
  return { departure, arrival, bearing: way.bearing, clear: true }
}

/** A pose along a timed list, by time (held at the ends). */
export const poseAt = (poses: ReadonlyArray<Pose>, t: number): Pose | null => {
  if (!poses.length) return null
  if (t <= poses[0]!.t) return poses[0]!
  if (t >= poses.at(-1)!.t) return poses.at(-1)!
  let lo = 0, hi = poses.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (poses[mid]!.t <= t) lo = mid; else hi = mid }
  const a = poses[lo]!, b = poses[hi]!, u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, heading: a.heading + turnBetween(a.heading, b.heading) * u, t }
}

/** The runway with its apron and aircraft (the land plan's air terminal): the apron is laid out by `apronLayout`. */
export type Runway = ApronInput

/**
 * An aircraft's departure towards `bearing`, from its stand in front of the hangar (`apronLayout`): nose first
 * straight onto the runway's centre line, a turn there and the taxi to the runway's end, a turn to line up, a roll
 * accelerating to lift-off at 60% of the runway, a climb straight on, a turn onto the bearing, and the cruise away
 * until well past the town. Its arrival is that flight run backwards facing the way it moves, back along the
 * runway to the line abeam the stand; there it turns its tail to the apron and is pushed back onto the stand, so it
 * never swings near the hangar or the hut. Speeds in cells a second: taxi 0.3, push-back 0.15, lift-off 4, climb 5,
 * cruise 7.
 */
export const airManoeuvre = (runway: Runway, bearing: number) => {
  const along = Math.atan2(runway.to[1] - runway.from[1], runway.to[0] - runway.from[0])
  // Take off the way that points nearer the other town.
  const forward = Math.cos(turnBetween(along, bearing)) >= 0
  const start = forward ? runway.from : runway.to, end = forward ? runway.to : runway.from
  const dir = Math.atan2(end[1] - start[1], end[0] - start[0]), len = Math.hypot(end[0] - start[0], end[1] - start[1])
  const layout = apronLayout(runway)
  const stand: XY = [layout.stand.x, layout.stand.y], standHeading = layout.stand.heading, onLine = layout.onLine
  let poses: Array<Pose> = []
  let t = 0
  const push = (x: number, y: number, z: number, heading: number) => poses.push({ x, y, z, heading, t })
  /** Straight on at the taxi speed from a to b, facing `heading`. */
  const roll = (a: XY, b: XY, heading: number, speed = 0.3) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), want = Math.atan2(b[1] - a[1], b[0] - a[0])
    for (let s = 0.2; s <= l + 1e-9; s += 0.2) { t += 0.2 / speed; push(a[0] + Math.cos(want) * s, a[1] + Math.sin(want) * s, 0, heading) }
    if (l % 0.2 > 1e-6) { t += (l % 0.2) / speed; push(b[0], b[1], 0, heading) }
  }
  /** A turn on the spot from one heading to another, a tenth of a radian at a time. */
  const swing = (at: XY, from: number, to: number) => {
    const d = turnBetween(from, to), steps = Math.max(1, Math.ceil(Math.abs(d) / 0.1))
    for (let k = 1; k <= steps; k++) { t += 0.35; push(at[0], at[1], 0, from + (d * k) / steps) }
    return from + d
  }
  push(stand[0], stand[1], 0, standHeading)
  // Out of the stand nose first onto the centre line, then a turn towards the start of the roll.
  roll(stand, onLine, standHeading)
  const toStart = Math.atan2(start[1] - onLine[1], start[0] - onLine[0])
  let h = Math.hypot(start[0] - onLine[0], start[1] - onLine[1]) > 1e-6 ? swing(onLine, standHeading, toStart) : standHeading
  const turned = poses.length - 1
  roll(onLine, start, h)
  // Line up.
  h = swing(start, h, dir)
  // The roll: each pose at its own time.
  const rollAt = t
  const run = len * 0.6, vr = 4, accel = (vr * vr) / (2 * run), tr = vr / accel
  const ticks = Math.max(1, Math.ceil(tr / 0.05))
  for (let k = 1; k <= ticks; k++) {
    const s = (tr * k) / ticks, d = 0.5 * accel * s * s
    poses.push({ x: start[0] + Math.cos(dir) * d, y: start[1] + Math.sin(dir) * d, z: 0, heading: dir, t: rollAt + s })
  }
  t = rollAt + tr
  let x = start[0] + Math.cos(dir) * run, y = start[1] + Math.sin(dir) * run, z = 0
  // The climb, the turn onto the bearing, and the cruise: stepped a tenth of a second at a time.
  let heading = dir
  for (let s = 0; s < 70; s += 0.1) {
    const v = s < 6 ? vr + (5 - vr) * (s / 6) : Math.min(7, 5 + (s - 6) * 0.2)
    if (s > 6) heading += Math.max(-0.035, Math.min(0.035, turnBetween(heading, bearing)))
    x += Math.cos(heading) * v * 0.1; y += Math.sin(heading) * v * 0.1; z = Math.min(560, z + 2.6)
    t += 0.1
    push(x, y, z, heading)
  }
  const departure = poses
  const total = t
  // In: the flight from the turn on the centre line onward, run backwards, facing the way it moves.
  const back = departure.slice(turned).map((p) => ({ ...p, heading: p.heading + Math.PI, t: total - p.t })).reverse()
  const t0 = back[0]!.t
  for (const p of back) (p as { t: number }).t = p.t - t0
  t = back.at(-1)!.t
  poses = []
  // Abeam the stand on the centre line: tail to the apron, then pushed back onto the stand.
  h = swing(onLine, back.at(-1)!.heading, standHeading)
  roll(onLine, stand, standHeading, 0.15)
  const arrival = [...back, ...poses]
  // When the roll starts (departure) and when the wheels touch (arrival), on their own timelines.
  return { departure, arrival, stand: { x: stand[0], y: stand[1], heading: standHeading }, rollAt, touchAt: total - (rollAt + tr) - t0, total, layout }
}

/** The ways a vessel leaves its berth by: both ways along a river's centre line; out along a harbour's course at sea. */
export const waysFor = (on: "river" | "sea", berth: { x: number; y: number }, riverLine: ReadonlyArray<XY>, course: ReadonlyArray<XY>): Array<WaterWay> => {
  const ways: Array<WaterWay> = []
  const way = (route: ReadonlyArray<XY>) => { if (route.length > 3) ways.push({ route, bearing: Math.atan2(route.at(-1)![1] - berth.y, route.at(-1)![0] - berth.x) }) }
  if (on === "river" && riverLine.length > 2) {
    let at = 0, best = Infinity
    for (const [i, p] of riverLine.entries()) { const d = Math.hypot(p[0] - berth.x, p[1] - berth.y); if (d < best) { best = d; at = i } }
    way(riverLine.slice(at, at + 220))
    way(riverLine.slice(Math.max(0, at - 220), at + 1).reverse())
  } else if (on === "sea" && course.length > 1) {
    const last = course.at(-1)!, prev = course.at(-2)!
    const l = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1
    way([...course.slice(1), [last[0] + ((last[0] - prev[0]) / l) * 120, last[1] + ((last[1] - prev[1]) / l) * 120] as const])
  }
  return ways
}

/**
 * A berth's manoeuvres, the vessel lying bow-out: along the quay facing the way it leaves by (the orientation that
 * clears the most ways), so it need not turn end for end in the basin; at rest it lies so too.
 */
export const berthManoeuvres = (berth: { x: number; y: number; heading: number }, hull: Hull, ways: ReadonlyArray<WaterWay>, wet: (x: number, y: number) => boolean, speed: number) => {
  let best = { heading: berth.heading, planned: ways.map((w) => waterManoeuvre(berth, hull, w, wet, speed)) }
  const clearOf = (list: ReadonlyArray<WaterManoeuvre>) => list.filter((m) => m.clear).length
  const flipped = { heading: berth.heading + Math.PI, planned: ways.map((w) => waterManoeuvre({ ...berth, heading: berth.heading + Math.PI }, hull, w, wet, speed)) }
  if (clearOf(flipped.planned) > clearOf(best.planned)) best = flipped
  return { berth: { x: berth.x, y: berth.y, heading: best.heading }, manoeuvres: best.planned.filter((m) => m.clear), why: best.planned.filter((m) => !m.clear).map((m) => m.why ?? "") }
}
