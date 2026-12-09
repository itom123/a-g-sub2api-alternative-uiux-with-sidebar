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

/**
 * A settlement's sign by its level, twelve of them: the four of old (聚落 an open square, 村庄 a filled square, 城镇 a
 * square in a square, 城市 a double frame), then the city's frame with a mark inside for each level above it (see
 * `settlementMark`). Shapes only, never a star.
 */
export type SettlementSymbol = 'hamlet' | 'village' | 'town' | 'city' | 'large' | 'mega' | 'super' | 'metropolis' | 'conurbation' | 'megastructure' | 'arcology' | 'ultimate'
export const SETTLEMENT_SYMBOLS: ReadonlyArray<SettlementSymbol> = ['hamlet', 'village', 'town', 'city', 'large', 'mega', 'super', 'metropolis', 'conurbation', 'megastructure', 'arcology', 'ultimate']
const level = (tier: number) => Math.max(0, Math.min(11, Math.round(Number.isFinite(tier) ? tier : 0)))
export function settlementSymbol(tier: number): SettlementSymbol {
  return SETTLEMENT_SYMBOLS[level(tier)]!
}
/** The symbol's side in cells: a city reads larger than a hamlet at any zoom, and the top levels larger still. */
export function symbolSize(tier: number): number {
  return [1.1, 1.35, 1.6, 1.9, 2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7][level(tier)]!
}
/**
 * The mark inside a city's frame for the levels above 城市, as one ink path about the sign's middle (cx, cy) on a side
 * of s: a dot (大城市), a bar (特大城市), a cross (超大城市), four corner ticks (大都会), a cluster of three (城市群), a tower
 * (巨构都市), a dome (穹顶城), a stepped crown (终极城景). Empty below 大城市.
 */
export function settlementMark(tier: number, cx: number, cy: number, s: number): string {
  const q = s / 4, u = s / 14
  const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`
  switch (level(tier)) {
    case 4: return `M${cx - 1.6 * u} ${cy}a${1.6 * u} ${1.6 * u} 0 1 0 ${3.2 * u} 0a${1.6 * u} ${1.6 * u} 0 1 0 ${-3.2 * u} 0z`
    case 5: return box(cx - 1.7 * u, cy - 0.7 * u, 3.4 * u, 1.4 * u)
    case 6: return box(cx - 1.8 * u, cy - 0.6 * u, 3.6 * u, 1.2 * u) + box(cx - 0.6 * u, cy - 1.8 * u, 1.2 * u, 3.6 * u)
    case 7: return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dy]) => box(cx + dx! * q * 0.55 - 0.6 * u, cy + dy! * q * 0.55 - 0.6 * u, 1.2 * u, 1.2 * u)).join('')
    case 8: return box(cx - 0.6 * u, cy - 1.7 * u, 1.2 * u, 1.2 * u) + box(cx - 1.7 * u, cy + 0.3 * u, 1.2 * u, 1.2 * u) + box(cx + 0.5 * u, cy + 0.3 * u, 1.2 * u, 1.2 * u)
    case 9: return box(cx - 0.7 * u, cy - 2 * u, 1.4 * u, 3.6 * u) + box(cx - 1.6 * u, cy + 1.1 * u, 3.2 * u, 0.6 * u)
    case 10: return `M${cx - 1.9 * u} ${cy + 1.3 * u}a${1.9 * u} ${1.9 * u} 0 0 1 ${3.8 * u} 0z`
    case 11: return box(cx - 1.9 * u, cy + 0.8 * u, 3.8 * u, 1 * u) + box(cx - 1.3 * u, cy - 0.3 * u, 2.6 * u, 1.1 * u) + box(cx - 0.6 * u, cy - 1.8 * u, 1.2 * u, 1.5 * u)
    default: return ''
  }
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
