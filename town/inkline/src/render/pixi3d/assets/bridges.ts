/**
 * AG change: the town's bridges as one raised network (pure geometry; `terrain.ts` draws it, AG's viewer walks on it
 * and its traffic lifts the opening spans).
 *
 * The plan's bridge cells ("=") are spans over the water. Where a span ends at a real street, the street climbs to it:
 * a ramp straight out along the street, up to `RAMP_CELLS` cells for the full height (about a 17% grade), never over a
 * building, a span or another ramp. A street cell two spans both end at (a junction on a spit of land between them)
 * is a landing: raised into the deck, so the spans meet at one level there, and ramps leave it only down the land
 * streets beyond it. Heights follow the walk from the ground: each cell along the network rises at most one ramp step
 * above the one before it, up to `DECK`. Where the streets leave less room than a full ramp, the deck goes on rising
 * over its first cells past the bank (an approach span; over a stream with short streets both ends, a humpback
 * bridge) and is level beyond. A span over the vessels' way still lower than the craft need opens: its cells are a
 * bascule leaf, hinged at its lower end, which the traffic lifts while a craft passes.
 */
export interface Pt { readonly x: number; readonly y: number }

/** The deck's full height over the water, in height units (6.5 m: a river barge's mast passes under it). */
export const DECK = 26
/** Cells of ramp for the full height. */
export const RAMP_CELLS = 4
/** The most a walking surface rises from one cell to the next. */
export const RAMP_STEP = DECK / RAMP_CELLS
/** The deck's thickness under its surface. */
export const DECK_DEPTH = 1.4

export type BridgeCellKind = "span" | "landing" | "ramp"
export interface BridgeCell {
  readonly x: number
  readonly y: number
  readonly kind: BridgeCellKind
  /** The surface's height at the cell's centre. */
  readonly level: number
  /** A ramp's way down (towards its foot), as a unit step. */
  readonly down?: readonly [number, number]
}

/** An opening span: a run of span cells that lifts about a hinge at one of its edges. */
export interface Leaf {
  readonly cells: ReadonlyArray<Pt>
  /** The hinge line's middle (cells, height units) and its direction; the leaf reaches from it towards `toward`. */
  readonly hinge: { readonly x: number; readonly y: number; readonly z: number }
  readonly axis: "x" | "y"
  readonly toward: 1 | -1
  /** Where road users wait while it is up: just off each end where it meets the fixed surface. */
  readonly gates: ReadonlyArray<readonly [number, number]>
}

export interface BridgeNetwork {
  readonly cells: ReadonlyArray<BridgeCell>
  /** The walking surface's height at a point in cell coordinates (0 off the bridges). */
  readonly height: (fx: number, fy: number) => number
  /** The surface's height at the middle of a cell's edge toward (dx, dy). */
  readonly edge: (x: number, y: number, dx: number, dy: number) => number
  /** The surface's height at a cell's corner toward (sx, sy), each ±1. */
  readonly corner: (x: number, y: number, sx: number, sy: number) => number
  /** Whether a cell is raised (a span, a landing or a ramp). */
  readonly raised: (x: number, y: number) => boolean
  /** Whether two neighbouring raised cells are one surface (no wall between them). */
  readonly linked: (x: number, y: number, dx: number, dy: number) => boolean
  /** The ramp's way down at a cell, if it is a ramp. */
  readonly down: (x: number, y: number) => readonly [number, number] | undefined
  /** Opening spans, and whether a cell lies in one. */
  readonly leaves: ReadonlyArray<Leaf>
  readonly opens: (x: number, y: number) => boolean
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
type Dir = readonly [number, number]

/**
 * The network for a town's bridge cells. `street`: a real street with nothing built on it (a ramp or landing goes
 * only there). `fairway`: a cell vessels pass through, and `clear` the height of the surface they need over it.
 */
export const bridgeNetwork = (
  spans: ReadonlyArray<Pt>,
  street: (x: number, y: number) => boolean,
  fairway: (x: number, y: number) => boolean = () => false,
  clear = DECK
): BridgeNetwork => {
  const key = (x: number, y: number) => `${x},${y}`
  const span = new Set(spans.map((c) => key(c.x, c.y)))
  const isSpan = (x: number, y: number) => span.has(key(x, y))
  const links = new Map<string, Set<string>>()
  const link = (a: Pt, b: Pt) => {
    const ka = key(a.x, a.y), kb = key(b.x, b.y)
    if (!links.has(ka)) links.set(ka, new Set())
    if (!links.has(kb)) links.set(kb, new Set())
    links.get(ka)!.add(kb)
    links.get(kb)!.add(ka)
  }
  // Spans side by side are one deck.
  for (const c of spans) for (const [dx, dy] of [[1, 0], [0, 1]] as const) if (isSpan(c.x + dx, c.y + dy)) link(c, { x: c.x + dx, y: c.y + dy })
  // The axes a span cell carries traffic along: those it continues along, or, alone, the way a street meets it.
  const axes = (c: Pt): ReadonlyArray<Dir> => {
    const ax = isSpan(c.x - 1, c.y) || isSpan(c.x + 1, c.y), ay = isSpan(c.x, c.y - 1) || isSpan(c.x, c.y + 1)
    if (ax || ay) return [...(ax ? [[1, 0], [-1, 0]] as const : []), ...(ay ? [[0, 1], [0, -1]] as const : [])]
    if (street(c.x - 1, c.y) || street(c.x + 1, c.y)) return [[1, 0], [-1, 0]]
    return [[0, 1], [0, -1]]
  }
  // Heads: the street cell just past a span's (or a landing's) end, and the way out from it.
  const heads = new Map<string, Array<Dir>>()
  const headAt = new Map<string, Pt>()
  const addHead = (p: Pt, d: Dir) => {
    const k = key(p.x, p.y)
    const list = heads.get(k) ?? []
    if (!list.some(([a, b]) => a === d[0] && b === d[1])) list.push(d)
    heads.set(k, list)
    headAt.set(k, p)
  }
  for (const c of spans) for (const d of axes(c)) {
    const p = { x: c.x + d[0], y: c.y + d[1] }
    if (!isSpan(p.x, p.y) && street(p.x, p.y)) addHead(p, d)
  }
  // Landings, raised into the deck so the decks meet at one level: a street cell more than one span (or landing) ends
  // at, and the street between two approaches that run into each other before either has room to come down. Ramps
  // leave a landing only down the other streets.
  const landing = new Set<string>()
  const landAt = new Map<string, Pt>()
  const land = (p: Pt) => {
    const k = key(p.x, p.y)
    if (landing.has(k)) return false
    landing.add(k)
    landAt.set(k, p)
    return true
  }
  for (let round = 0; round < 12; round++) {
    const fresh: Array<Pt> = []
    for (const [k, list] of heads) if (list.length > 1 && !landing.has(k) && land(headAt.get(k)!)) fresh.push(headAt.get(k)!)
    // Each approach's straight way down, as far as a full ramp would go; where two meet (one running into the other's
    // head or across its way), both up to the meeting are raised: a junction on the level, the ramps beyond it.
    const paths = new Map<string, Array<Pt>>()
    const on = new Map<string, Array<[string, number]>>()
    for (const [k, list] of [...heads].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (landing.has(k)) continue
      const p = headAt.get(k)!, d = list[0]!, path: Array<Pt> = []
      for (let i = 0; i < RAMP_CELLS; i++) {
        const q = { x: p.x + d[0] * i, y: p.y + d[1] * i }
        if (!street(q.x, q.y) || isSpan(q.x, q.y) || (i > 0 && landing.has(key(q.x, q.y)))) {
          if (i > 0 && landing.has(key(q.x, q.y))) path.push(q)
          break
        }
        path.push(q)
      }
      paths.set(k, path)
      path.forEach((q, i) => on.set(key(q.x, q.y), [...(on.get(key(q.x, q.y)) ?? []), [k, i]]))
    }
    for (const [k, path] of paths) {
      if (landing.has(k)) continue
      for (let i = 1; i < path.length; i++) {
        const qk = key(path[i]!.x, path[i]!.y)
        const met = landing.has(qk) ? [] : (on.get(qk) ?? []).filter(([o]) => o !== k)
        if (!landing.has(qk) && !met.length) continue
        for (let j = 0; j <= i; j++) if (land(path[j]!)) fresh.push(path[j]!)
        for (const [o, at] of met) for (let j = 0; j <= at; j++) { const r = paths.get(o)![j]!; if (land(r)) fresh.push(r) }
        break
      }
    }
    if (!fresh.length) break
    for (const p of fresh) {
      const arrived = heads.get(key(p.x, p.y)) ?? []
      for (const d of DIRS) {
        const q = { x: p.x + d[0], y: p.y + d[1] }
        if (arrived.some(([a, b]) => a === -d[0] && b === -d[1])) continue
        if (isSpan(q.x, q.y) || landing.has(key(q.x, q.y)) || !street(q.x, q.y)) continue
        addHead(q, d)
      }
    }
  }
  for (const [k, p] of landAt) {
    // To the spans that end at it, and to the landings beside it.
    for (const [a, b] of heads.get(k) ?? []) {
      const from = { x: p.x - a, y: p.y - b }
      if (isSpan(from.x, from.y)) link(p, from)
    }
    for (const [dx, dy] of DIRS) if (landing.has(key(p.x + dx, p.y + dy))) link(p, { x: p.x + dx, y: p.y + dy })
  }
  // Ramps: from each head that is not a landing, straight out along its street, each cell claimed once.
  const claimed = new Set<string>([...span, ...landing])
  const ramps: Array<{ cells: Array<Pt>; d: Dir }> = []
  const downAt = new Map<string, Dir>()
  const order = [...heads.keys()].filter((k) => !landing.has(k)).sort()
  for (const k of order) {
    if (claimed.has(k)) continue
    const p = headAt.get(k)!, d = heads.get(k)![0]!
    const cells: Array<Pt> = []
    for (let i = 0; i < RAMP_CELLS; i++) {
      const q = { x: p.x + d[0] * i, y: p.y + d[1] * i }
      const qk = key(q.x, q.y)
      if (claimed.has(qk) || !street(q.x, q.y) || (i > 0 && heads.has(qk))) break
      cells.push(q)
    }
    if (!cells.length) continue
    for (const q of cells) { claimed.add(key(q.x, q.y)); downAt.set(key(q.x, q.y), d) }
    link(cells[0]!, { x: p.x - d[0], y: p.y - d[1] })
    for (let i = 1; i < cells.length; i++) link(cells[i - 1]!, cells[i]!)
    ramps.push({ cells, d })
  }
  const isRaised = (x: number, y: number) => claimed.has(key(x, y))
  const isLinked = (x: number, y: number, dx: number, dy: number) => links.get(key(x, y))?.has(key(x + dx, y + dy)) ?? false
  // Heights: how far along the network each raised cell's centre lies from the ground (a ramp's foot), in cells.
  const reach = new Map<string, number>()
  for (const r of ramps) r.cells.forEach((q, i) => reach.set(key(q.x, q.y), r.cells.length - i - 0.5))
  const queue: Array<[string, number]> = ramps.map((r) => [key(r.cells[0]!.x, r.cells[0]!.y), r.cells.length - 0.5])
  while (queue.length) {
    queue.sort((a, b) => a[1] - b[1])
    const [k, r] = queue.shift()!
    for (const n of links.get(k) ?? []) {
      if (downAt.has(n)) continue
      if ((reach.get(n) ?? Infinity) <= r + 1) continue
      reach.set(n, r + 1)
      queue.push([n, r + 1])
    }
  }
  const levelOf = (x: number, y: number) => {
    if (!isRaised(x, y)) return 0
    const r = reach.get(key(x, y))
    // A deck no street climbs to stands at its full height.
    return r === undefined ? DECK : Math.min(DECK, RAMP_STEP * r)
  }
  const down = (x: number, y: number) => downAt.get(key(x, y))
  // The surface at a cell's edge: halfway to the cell beyond when they are one surface, the ground at a ramp's foot,
  // else level.
  const edge = (x: number, y: number, dx: number, dy: number) => {
    if (!isRaised(x, y)) return 0
    const here = levelOf(x, y)
    if (isLinked(x, y, dx, dy)) return (here + levelOf(x + dx, y + dy)) / 2
    const d = down(x, y)
    if (d && d[0] === dx && d[1] === dy) return Math.max(0, here - RAMP_STEP / 2)
    return here
  }
  // Bilinear between the centre and the edges: a cell sloping one way is a plane; a junction blends both ways.
  const corner = (x: number, y: number, sx: number, sy: number) => Math.max(0, edge(x, y, sx, 0) + edge(x, y, 0, sy) - levelOf(x, y))
  const height = (fx: number, fy: number) => {
    const x = Math.floor(fx), y = Math.floor(fy)
    if (!isRaised(x, y)) return 0
    const here = levelOf(x, y), ox = fx - x - 0.5, oy = fy - y - 0.5
    const ex = edge(x, y, ox >= 0 ? 1 : -1, 0), ey = edge(x, y, 0, oy >= 0 ? 1 : -1)
    return Math.max(0, here + (ex - here) * Math.abs(ox) * 2 + (ey - here) * Math.abs(oy) * 2)
  }
  const cells: Array<BridgeCell> = []
  for (const c of spans) cells.push({ x: c.x, y: c.y, kind: "span", level: levelOf(c.x, c.y) })
  for (const k of [...landing].sort()) { const p = landAt.get(k)!; cells.push({ x: p.x, y: p.y, kind: "landing", level: levelOf(p.x, p.y) }) }
  for (const r of ramps) for (const q of r.cells) cells.push({ x: q.x, y: q.y, kind: "ramp", level: levelOf(q.x, q.y), down: r.d })
  // Opening spans: span cells over the vessels' way lower than the craft need, in runs; each lifts about its lowest
  // edge to the fixed deck (or the bank's ramp).
  const low = new Set(spans.filter((c) => fairway(c.x, c.y) && levelOf(c.x, c.y) - DECK_DEPTH < clear - 1e-9).map((c) => key(c.x, c.y)))
  const leaves: Array<Leaf> = []
  const left = new Set(low)
  for (const start of [...low].sort()) {
    if (!left.has(start)) continue
    const group: Array<Pt> = []
    const stack = [start]
    left.delete(start)
    while (stack.length) {
      const k = stack.pop()!
      const [x, y] = k.split(",").map(Number) as [number, number]
      group.push({ x, y })
      for (const n of links.get(k) ?? []) if (left.has(n)) { left.delete(n); stack.push(n) }
    }
    // Hinged across the way, on the lowest edge where the run meets the rest of the surface (a ramp or the fixed deck).
    let best: { c: Pt; d: Dir; z: number } | null = null
    for (const c of group) for (const d of DIRS) {
      if (low.has(key(c.x + d[0], c.y + d[1])) || !isLinked(c.x, c.y, d[0], d[1])) continue
      const z = edge(c.x, c.y, d[0], d[1])
      if (!best || z < best.z - 1e-9 || (Math.abs(z - best.z) < 1e-9 && key(c.x, c.y) < key(best.c.x, best.c.y))) best = { c, d, z }
    }
    if (!best) continue
    const [dx, dy] = best.d
    // The hinge line lies along the group's side at that edge.
    const across = group.filter((c) => (dx !== 0 ? c.x === best!.c.x : c.y === best!.c.y))
    const axis: "x" | "y" = dx !== 0 ? "y" : "x"
    const lo = Math.min(...across.map((c) => (axis === "x" ? c.x : c.y))), hi = Math.max(...across.map((c) => (axis === "x" ? c.x : c.y))) + 1
    const line = dx !== 0 ? best.c.x + (dx > 0 ? 1 : 0) : best.c.y + (dy > 0 ? 1 : 0)
    const hinge = axis === "x" ? { x: (lo + hi) / 2, y: line, z: best.z } : { x: line, y: (lo + hi) / 2, z: best.z }
    const gates: Array<readonly [number, number]> = []
    for (const c of group) for (const d of DIRS) {
      if (low.has(key(c.x + d[0], c.y + d[1])) || !isLinked(c.x, c.y, d[0], d[1])) continue
      gates.push([c.x + 0.5 + d[0] * 0.75, c.y + 0.5 + d[1] * 0.75])
    }
    leaves.push({ cells: group.sort((a, b) => a.y - b.y || a.x - b.x), hinge, axis, toward: (dx !== 0 ? -dx : -dy) as 1 | -1, gates })
  }
  const opening = new Set(leaves.flatMap((l) => l.cells.map((c) => key(c.x, c.y))))
  return { cells, height, edge, corner, raised: isRaised, linked: isLinked, down, leaves, opens: (x, y) => opening.has(key(x, y)) }
}
