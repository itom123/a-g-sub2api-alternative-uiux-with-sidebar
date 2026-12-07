/**
 * The county map's cartography (县域地图; owner, 7 December 2026: the map was monotonous and unclear, and should carry
 * the usual signs of a map, true to the facts). Everything drawn here comes from the region the server sends: the towns'
 * cells, tiers and conditions, the neighbour links and how the officials get on, and the recent dealings. The map's unit
 * is the region's own cell (格); it is not a kilometre, and no travel time is shown until the server defines one
 * (docs/fork/HAMLET-WORLD-ATLAS.md).
 */
import type { Region, RegionNews, RegionTown } from '@/api/town'

/** The reference grid: the 48-cell county in eight squares a side, lettered across (A–H) and numbered down (1–8). */
export const GRID_SQUARES = 8

export function gridStep(size: number): number {
  return size / GRID_SQUARES
}

/** A cell's grid reference, e.g. "C4" (letters across, numbers down, like a printed county map). */
export function gridRef(x: number, y: number, size: number): string {
  const step = gridStep(size)
  const column = Math.min(GRID_SQUARES - 1, Math.max(0, Math.floor(x / step)))
  const row = Math.min(GRID_SQUARES - 1, Math.max(0, Math.floor(y / step)))
  return `${String.fromCharCode(65 + column)}${row + 1}`
}

/** Straight-line distance in cells between two towns' cells (the server finds neighbours by this distance). */
export function cellDistance(a: Pick<RegionTown, 'x' | 'y'>, b: Pick<RegionTown, 'x' | 'y'>): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** "9.4" cells, one decimal below 10, whole above. */
export function distanceText(cells: number): string {
  if (!Number.isFinite(cells)) return '—'
  return cells < 10 ? cells.toFixed(1) : String(Math.round(cells))
}

/** A settlement's symbol by tier (聚落, 村庄, 城镇, 城市): open square, filled square, square in square, double frame. */
export type SettlementSymbol = 'hamlet' | 'village' | 'town' | 'city'
export function settlementSymbol(tier: number): SettlementSymbol {
  return tier <= 0 ? 'hamlet' : tier === 1 ? 'village' : tier === 2 ? 'town' : 'city'
}
/** The symbol's side in cells: a city reads larger than a hamlet at any zoom. */
export function symbolSize(tier: number): number {
  return [1.1, 1.35, 1.6, 1.9][Math.max(0, Math.min(3, tier))]!
}

/** The part of the county in view: a square window (x, y, side) inside the field, in cells. */
export interface View { x: number; y: number; side: number }

export const ZOOMS = [1, 1.5, 2.25, 3.375] as const

/** The window for a zoom level centred on a point, kept inside the field (or `rim` cells past it). */
export function viewAt(size: number, zoom: number, cx: number, cy: number, rim = 0): View {
  const side = size / Math.max(1, zoom)
  // `|| 0` folds a -0 into 0, so equal windows compare equal.
  return {
    side,
    x: Math.min(size - side + rim, Math.max(-rim, cx - side / 2)) || 0,
    y: Math.min(size - side + rim, Math.max(-rim, cy - side / 2)) || 0,
  }
}

/** The window moved by a drag of (dx, dy) cells, kept inside the field (or `rim` cells past it). */
export function panView(view: View, size: number, dx: number, dy: number, rim = 0): View {
  return { side: view.side, x: Math.min(size - view.side + rim, Math.max(-rim, view.x - dx)) || 0, y: Math.min(size - view.side + rim, Math.max(-rim, view.y - dy)) || 0 }
}

/** Where a cell lands in the window, in percent of the board (labels and markers are HTML over the SVG). */
export function project(view: View, x: number, y: number): { left: number; top: number; inside: boolean } {
  const left = ((x - view.x) / view.side) * 100
  const top = ((y - view.y) / view.side) * 100
  return { left, top, inside: left >= 0 && left <= 100 && top >= 0 && top <= 100 }
}

/** A recent dealing drawn on the map: from one town toward another, by kind. */
export interface Dealing { key: string; from: string; to: string; kind: 'aid' | 'goods' | 'barter' }

/** Dealings whose both towns are on the map, newest first, one per pair and kind (names are unique in a region). */
export function dealingsOf(region: Pick<Region, 'news' | 'towns'>, limit = 12): Dealing[] {
  const byName = new Map(region.towns.map((town) => [town.name, town.id]))
  const seen = new Set<string>()
  const out: Dealing[] = []
  for (const news of region.news as RegionNews[]) {
    const from = byName.get(news.from)
    const to = byName.get(news.to)
    if (!from || !to || from === to) continue
    const kind: Dealing['kind'] = news.kind === 'barter' ? 'barter' : news.kind === 'aidSent' ? 'aid' : 'goods'
    const key = `${from}>${to}:${kind}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ key, from, to, kind })
    if (out.length >= limit) break
  }
  return out
}

/** A point a share of the way along a segment, nudged sideways (so two dealings on one link do not overlap). */
export function along(ax: number, ay: number, bx: number, by: number, share: number, side = 0): [number, number] {
  const dx = bx - ax
  const dy = by - ay
  const length = Math.hypot(dx, dy) || 1
  return [ax + dx * share + (-dy / length) * side, ay + dy * share + (dx / length) * side]
}

/** The angle of a segment in degrees, for an arrowhead. */
export function angleOf(ax: number, ay: number, bx: number, by: number): number {
  return (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
}
