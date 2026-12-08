/**
 * Short service lanes for an established city's remaining land. The original street grid
 * leaves inner plots and small wooded pockets inaccessible. Use the ordinary paid edits to
 * open those pockets before considering new land; never move an existing home or resource.
 */
import { DIRS, doors, key, reach, useAt } from "../inkline/src/game/world/grid.ts"
import { GRID, type Point } from "../inkline/src/game/world/iso.ts"
import type { World } from "./mayor.ts"

const neighbours = (c: Point) => DIRS.map(d => ({ x: c.x + d.x, y: c.y + d.y }))
const free = (w: World, c: Point) => c.x > 0 && c.y > 0 && c.x < GRID - 1 && c.y < GRID - 1 &&
  (useAt(w.grid, c.x, c.y) === "empty" || useAt(w.grid, c.x, c.y) === "tree")

/** Only the road network attached to the seat can support new neighbourhoods. */
export const connectedStreets = (w: World): ReadonlySet<number> => {
  const hall = w.buildings.find(b => b.kind === "townhall")
  if (!hall) return new Set()
  const found = reach(w.grid, doors(w.grid, hall.tile))
  const out = new Set<number>()
  for (let k = 0; k < GRID * GRID; k++) if (found.distance[k]! >= 0 && w.grid.use[k] === "road") out.add(k)
  return out
}

export const infillPlots = (w: World): Array<Point> => {
  const streets = connectedStreets(w), plots: Array<Point> = []
  for (let y = 1; y < GRID - 1; y++) for (let x = 1; x < GRID - 1; x++) {
    const c = { x, y }
    if (free(w, c) && neighbours(c).some(n => streets.has(key(n.x, n.y)))) plots.push(c)
  }
  return plots
}

/**
 * Choose the most plots opened per new lane cell, with stable traversal as the tie break.
 * The eight-cell bound prevents a long speculative road consuming the construction budget.
 * Count cardinal frontage, not diagonal empty cells that cannot actually have a door.
 */
export const infillRoad = (w: World): Array<Point> => {
  const streets = connectedStreets(w), previous = new Map<number, number>(), depth = new Map<number, number>()
  const queue: Array<Point> = []
  for (const k of streets) { queue.push({ x: k % GRID, y: Math.floor(k / GRID) }); depth.set(k, 0) }
  let best: { path: Array<Point>; value: number } | undefined
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head]!, ck = key(c.x, c.y), d = depth.get(ck)!
    if (d > 0) {
      const path: Array<Point> = [], used = new Set<number>()
      for (let k = ck; previous.has(k); k = previous.get(k)!) {
        path.push({ x: k % GRID, y: Math.floor(k / GRID) }); used.add(k)
      }
      const plots = new Set<number>()
      for (const p of path) for (const n of neighbours(p)) if (free(w, n) && !used.has(key(n.x, n.y))) plots.add(key(n.x, n.y))
      const value = plots.size / path.length
      if (plots.size >= 2 && (!best || value > best.value)) best = { path, value }
    }
    if (d >= 8) continue
    for (const n of neighbours(c)) {
      const k = key(n.x, n.y)
      if (depth.has(k) || !free(w, n)) continue
      depth.set(k, d + 1); previous.set(k, ck); queue.push(n)
    }
  }
  return best?.path.reverse() ?? []
}
