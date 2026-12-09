/**
 * AG change: an airstrip's or airfield's apron, laid out once for both the drawing (`terrain.ts`) and the flights
 * (AG's `town/src/manoeuvre.ts`), so the aircraft parks clear of what stands there. Pure geometry, in cells.
 *
 * Across the apron from the runway: the hangar along its back edge at the far end, its door the aircraft's span and
 * a little more; the control hut (a small tower at an airfield) in the back corner at the near end; the stand in
 * front of the hangar's door, nose to the runway, with clear ground all round the aircraft; the taxi line straight
 * from the stand onto the runway's centre line.
 */
export interface ApronInput {
  readonly kind: "airstrip" | "airfield"
  readonly from: readonly [number, number]
  readonly to: readonly [number, number]
  readonly width: number
  readonly apron: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly aircraft: { readonly span: number; readonly length: number }
}

/** A box on the ground: its middle and half-extents along x and y (cells). */
export interface GroundBox { readonly x: number; readonly y: number; readonly a: number; readonly b: number }

export interface ApronLayout {
  readonly hangar: GroundBox
  /** The hut's (or tower's) footprint. */
  readonly hut: GroundBox
  /** Where the aircraft stands, nose to the runway. */
  readonly stand: { readonly x: number; readonly y: number; readonly heading: number }
  /** Where the taxi line meets the runway's centre line. */
  readonly onLine: readonly [number, number]
  /** The runway's direction (radians, from `from` to `to`) and its axis. */
  readonly along: "x" | "y"
}

/** Clear ground kept round a parked aircraft, cells. */
export const APRON_CLEAR = 0.3

export const apronLayout = (air: ApronInput): ApronLayout => {
  const horizontal = Math.abs(air.to[0] - air.from[0]) >= Math.abs(air.to[1] - air.from[1])
  const ap = air.apron
  const { span, length } = air.aircraft
  // Along the runway (u) and across it (v), the apron's own extents.
  const u0 = horizontal ? ap.x : ap.y, u1 = horizontal ? ap.x + ap.w : ap.y + ap.h
  const v0 = horizontal ? ap.y : ap.x, v1 = horizontal ? ap.y + ap.h : ap.x + ap.w
  const line = horizontal ? air.from[1] : air.from[0]
  // Which way the apron lies from the runway, and its near (runway) and back edges.
  const side = (v0 + v1) / 2 >= line ? 1 : -1
  const near = side > 0 ? v0 : v1, back = side > 0 ? v1 : v0
  const depthRoom = Math.abs(back - near)
  // The hangar: its door the span and a little; as deep as the apron allows with the aircraft and its clearance in front.
  const door = span + 0.5
  const deep = Math.max(1, Math.min(1.6, depthRoom - length - 2 * APRON_CLEAR))
  const hu = u1 - 0.1 - door / 2
  const hv = back - side * (deep / 2)
  // The stand in front of the door, clear of it by `APRON_CLEAR`.
  const sv = back - side * (deep + APRON_CLEAR + length / 2)
  const su = hu
  // The hut in the back corner at the near end.
  const t = air.kind === "airfield" ? 0.55 : 0.45
  const tu = u0 + 0.1 + t, tv = back - side * (0.1 + t)
  const box = (u: number, v: number, au: number, av: number): GroundBox => (horizontal ? { x: u, y: v, a: au, b: av } : { x: v, y: u, a: av, b: au })
  const heading = horizontal ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : side > 0 ? Math.PI : 0
  return {
    hangar: box(hu, hv, door / 2, deep / 2),
    hut: box(tu, tv, t, t),
    stand: horizontal ? { x: su, y: sv, heading } : { x: sv, y: su, heading },
    onLine: horizontal ? [su, line] : [line, su],
    along: horizontal ? "x" : "y"
  }
}

/** Whether an aircraft at a pose (its span across its heading, its length along it) keeps `clear` cells off a box. */
export const clearOf = (pose: { x: number; y: number; heading: number }, craft: { span: number; length: number }, box: GroundBox, clear = 0) => {
  // Separating axes of two rectangles: the box's (x, y) and the aircraft's (along, across).
  const ax = Math.cos(pose.heading), ay = Math.sin(pose.heading)
  const corners: Array<[number, number]> = []
  for (const s of [-1, 1]) for (const o of [-1, 1]) corners.push([pose.x + ax * s * (craft.length / 2) - ay * o * (craft.span / 2), pose.y + ay * s * (craft.length / 2) + ax * o * (craft.span / 2)])
  const bx0 = box.x - box.a - clear, bx1 = box.x + box.a + clear, by0 = box.y - box.b - clear, by1 = box.y + box.b + clear
  if (corners.every(([x]) => x <= bx0) || corners.every(([x]) => x >= bx1) || corners.every(([, y]) => y <= by0) || corners.every(([, y]) => y >= by1)) return true
  const boxCorners: Array<[number, number]> = [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]]
  for (const [ux, uy, half] of [[ax, ay, craft.length / 2], [-ay, ax, craft.span / 2]] as const) {
    const c = pose.x * ux + pose.y * uy
    const proj = boxCorners.map(([x, y]) => x * ux + y * uy - c)
    if (proj.every((p) => p >= half) || proj.every((p) => p <= -half)) return true
  }
  return false
}
