import { renewalParkProp, renewalRuin } from "./renewal.ts" // AG change
/**
 * Town models for what the town gained with desirability, services,
 * and decay: parks (ground and furnishings, laid cell by cell) and ruins.
 * They are built from the same primitives as everything else so they
 * have complete rotatable geometry in the same pale ink palette.
 */
import type { ParkCell } from "../../../game/world/appeal.ts"
import { props, type GroundId, type PropId } from "../../../game/content/index.ts"
import { cellOf, DIRS, key } from "../../../game/world/grid.ts"
import { U } from "../../../game/world/iso.ts"
import { hash } from "./land.ts"
import { founderStatue, parkBench, parkFountain, parkLamp, plantedBorder } from "./park-furnishings.ts"
import { flowerPlot, gravelWalk, parkPaving, turf } from "./park-ground.ts"
import { Drawing, palette, square, type Vertex } from "./primitives.ts" // AG change: the palette, for the setts
import { blackboard, lampPole, stoneTable, wellPump } from "./period-pieces.ts" // AG change
import { en } from "../../../i18n/index.ts"

/** Shared seating and planted borders also serve the healer and hospital. */
export const flowerBed = plantedBorder
// AG change: stone tables and stools (石桌石凳) where Inkline has benches.
export const bench = stoneTable
void parkBench
/** Raised staggered setts share a pitch across neighbouring road cells. */
export function setts(d: Drawing, x: number, y: number, half: number, z: number) {
  const pitch = 0.125
  for (let row = Math.floor((y - half) / pitch); row < Math.ceil((y + half) / pitch); row++) {
    const shift = Math.abs(row % 2) * pitch / 2
    for (let col = Math.floor((x - half - shift) / pitch); col < Math.ceil((x + half - shift) / pitch); col++) {
      const l = Math.max(x - half, col * pitch + shift), r = Math.min(x + half, (col + 1) * pitch + shift),
        b = Math.max(y - half, row * pitch), t = Math.min(y + half, (row + 1) * pitch)
      if (r - l < 0.02 || t - b < 0.02) continue
      // AG change: sett tones from the shared palette.
      const shade = (row * 7 + col * 3) % 4 === 0 ? palette.settDark : palette.sett
      d.box((l + r) / 2, (b + t) / 2, (r - l) / 2 - 0.005, (t - b) / 2 - 0.005, z, 0.22, shade, palette.kerbLeft, palette.kerbRight, 0.5, palette.kerbLine)
    }
  }
}

/** A park furnishing occupies its original single cell. */
export function parkProp(d: Drawing, prop: PropId, u: number, v: number) {
  renewalParkProp(d, prop, u, v)
}

const lawn = 0xdce8cd
const lawnDark = 0xd3e1c2

/**
 * Parks laid on the ground, cell by cell (by `key`): lawn with its blades,
 * flower beds, gravel walks that join their neighbours (and the roads they
 * meet), paved squares, a stone kerb where the park ends, and each cell's
 * furnishing. `roads` lets a walk run out to the street.
 */
export function parkAsset(cells: ReadonlyMap<number, ParkCell>, roads: ReadonlySet<number> = new Set(), preview = false) {
  const d = new Drawing("parks", "Parks", "")
  const z = preview ? 0.17 : -0.12
  const isPark = (x: number, y: number) => cells.has(key(x, y))
  const walk = (x: number, y: number) => {
    const c = cells.get(key(x, y))
    return c !== undefined && (c.ground === "path" || c.ground === "square")
  }
  for (const [k, c] of cells) {
    const { x, y } = cellOf(k), u = x + 0.5, v = y + 0.5
    const h = hash(x, y)
    if (c.ground === "square") parkPaving(d, u, v, z)
    else d.face(square(u, v, 0.5, z), h < 0.5 ? lawn : lawnDark, 0)
    if (c.ground === "lawn" || c.ground === "flowers") turf(d,u,v,z,x,y)
    if (c.ground === "flowers") flowerPlot(d,u,v,z,x,y)
    if (c.ground === "path") {
      const joins=DIRS.map(({x:dx,y:dy})=>({dx,dy,end:walk(x+dx,y+dy)?0.5:roads.has(key(x+dx,y+dy))?0.625:0}))
      gravelWalk(d,u,v,z,joins,x,y)
    }
    if (c.ground === "lawn" && c.prop === "none" && h < .42) {
      const front=DIRS.find(({x:dx,y:dy})=>walk(x+dx,y+dy)||roads.has(key(x+dx,y+dy)))
      if(front){
        const faces=d.asset.faces.length,strokes=d.asset.strokes.length
        bench(d,0,0)
        const turn=([a,b,H]:Vertex):Vertex=>[u+front.y*a+front.x*b,v-front.x*a+front.y*b,H]
        for(const f of d.asset.faces.slice(faces))f.points=f.points.map(turn)
        for(const s of d.asset.strokes.slice(strokes))s.points=s.points.map(turn)
      }
    }
    // A low stone kerb where the park ends.
    for (const { x: dx, y: dy } of DIRS) {
      if (isPark(x + dx, y + dy)) continue
      if ((c.ground==="path"||c.ground==="square")&&roads.has(key(x+dx,y+dy))) continue
      const q = (along: number, across: number): Vertex => [u + dx * along - dy * across, v + dy * along + dx * across, z]
      const centre = q(0.47, 0)
      d.box(centre[0], centre[1], dx ? 0.03 : 0.5, dy ? 0.03 : 0.5, z, 1.2, 0xeceee8, 0xd7dbd2, 0xc9cec4, 0.75)
    }
    if (c.prop !== "none") parkProp(d, c.prop, u, v)
  }
  return d.asset
}

/** One furnishing on a cell of lawn (or square), for the catalogue and the build menu. */
export function makeParkProp(prop: PropId) {
  const ground: GroundId = prop === "statue" || prop === "fountain" ? "square" : "lawn"
  const asset = parkAsset(new Map([[key(0, 0), { x: 0, y: 0, ground, prop }]]))
  const shift = ([u, v, z]: Vertex): Vertex => [u - 0.5, v - 0.5, z]
  asset.faces.forEach((f) => { f.points = f.points.map(shift) })
  asset.strokes.forEach((s) => { s.points = s.points.map(shift) })
  asset.fountains?.forEach(f=>{f.origin=shift(f.origin)})
  asset.id = `park-${prop}`
  asset.title = `Park · ${en.prop.name(prop)}`
  asset.note = prop==="statue"?"A public chalk notice board.":prop==="fountain"?"A hand pump, raised concrete pad and drainage channel.":en.prop.blurb(prop)
  asset.category = "land"
  asset.reference = { type: "none" }
  asset.footprint = 1
  return asset
}

/** A small park laid out the way a player would: lawn, walks, flower beds, lamps, a fountain, and a statue. */
export const samplePark: ReadonlyArray<ParkCell> = (() => {
  const plan = [
    "FLPLF",
    "LAPAL",
    "PPWPP",
    "LAPSL",
    "FLPLF"
  ]
  const out: Array<ParkCell> = []
  plan.forEach((row, y) => [...row].forEach((ch, x) => {
    const ground: GroundId = ch === "P" || ch === "A" ? "path" : ch === "S" || ch === "W" ? "square" : ch === "F" ? "flowers" : "lawn"
    const prop: PropId | "none" = ch === "A" ? "lamp" : ch === "S" ? "statue" : ch === "W" ? "fountain" : "none"
    out.push({ x, y, ground, prop })
  }))
  return out
})()

export function makeSamplePark() {
  const asset = parkAsset(new Map(samplePark.map((c) => [key(c.x, c.y), c])))
  const shift = ([u, v, z]: Vertex): Vertex => [u - 2.5, v - 2.5, z]
  asset.faces.forEach((f) => { f.points = f.points.map(shift) })
  asset.strokes.forEach((s) => { s.points = s.points.map(shift) })
  asset.fountains?.forEach(f=>{f.origin=shift(f.origin)})
  asset.id = "park-sample"
  asset.title = "Park · laid out"
  asset.note = "A five-by-five park built piece by piece: lawn, a cross of walks, flower beds in the corners, lamps, a fountain, and a statue on paved squares."
  asset.category = "land"
  asset.reference = { type: "none" }
  asset.footprint = 5
  return asset
}

/** What is left of a home or building: charred, tumbled down, or boarded up. */
export function makeRuin(size: number, cause: "burnt" | "collapsed" | "derelict") {
  return renewalRuin(size, cause)
}
