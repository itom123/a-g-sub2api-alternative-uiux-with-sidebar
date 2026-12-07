import { renewalTree, renewalRock, renewalField } from "./renewal.ts" // AG change
import { Drawing, mix, pale, palette, square, type Vertex } from "./primitives.ts" // AG change: mix, pale
import { U } from "../../../game/world/iso.ts"

export const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** AG change: a lit side, lighter than the shade, by day and at dusk alike (the page's land says which). */
const dusk = () => {
  const c = palette.land
  return 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255) < 128
}
const lit = (c: number, t: number) => pale(c, dusk() ? t * 0.38 : t)
/** AG change: the period's greens, from the palette (so the viewer's dusk recolours them). */
const leaves = () => {
  const { poplar, willow, pine, wheat } = palette
  return [poplar, mix(poplar, willow, 0.5), willow, mix(poplar, pine, 0.45), mix(poplar, wheat, 0.3)].map((shade) => ({ shade, light: lit(shade, 0.42) }))
}
/** AG change: willows (柳) and bamboo (竹) join Inkline's firs, broadleaves and poplars (白杨). */
export type TreeType = "fir" | "broadleaf" | "poplar" | "willow" | "bamboo"
export function makeTree(type: TreeType, grown: number, id: string, options?: { x: number; y: number; segments?: number }) {
  return renewalTree(type, grown, id, hash(options?.x ?? 0, options?.y ?? 0))
}
const stoneColors = { top: 0xeeefe8, left: 0xdcded4, right: 0xc1c7b9 }
const oreColors = { top: 0xa9aebb, left: 0x8d93a3, right: 0x737a8c }
const RUST = 0xc7825c
export function rockOutcrop(d: Drawing, u: number, v: number, radius: number, height: number, ore: boolean, variant = 0) {
  const start=d.asset.faces.length,n=7, turn=variant*0.29
  const colors=ore?oreColors:stoneColors
  const ring=(scale:number,z:number,layer:number)=>Array.from({length:n},(_,i):Vertex=>{
    const t=i*Math.PI*2/n+turn,rough=0.66+hash(i+variant*7,variant+3)*0.34
    const shift=layer===3?-radius*0.17:0
    return [u+Math.cos(t)*radius*scale*rough+shift,v+Math.sin(t)*radius*scale*rough,z===0?0:z*(0.7+hash(i+3,variant+2)*0.3)]
  })
  const rings=[ring(1,0,0),ring(0.95,height*0.32,1),ring(0.78,height*0.65,2),ring(0.51,height,3)]
  for(let j=0;j<3;j++)for(let i=0;i<n;i++){
    const a=rings[j]![i]!,b=rings[j]![(i+1)%n]!,c=rings[j+1]![(i+1)%n]!,e=rings[j+1]![i]!
    d.face([a,b,c,e],ore&&j===1&&(i+variant)%5===0?RUST:i<4?colors.right:colors.left,0)
  }
  const summit:Vertex=[u-radius*0.19,v+radius*0.09,height*1.06]
  for(let i=0;i<n;i++)d.face([rings[3]![i]!,rings[3]![(i+1)%n]!,summit],i%3===0?colors.left:colors.top,0)
  d.face([...rings[0]!].reverse(),colors.left,0)
  d.volume(start,0.8)
}

/** A crystal of ore: a leaning, five-sided spike with a rust-red face. */
export function oreShard(d: Drawing, u: number, v: number, radius: number, height: number, variant = 0) {
  const start=d.asset.faces.length,n=5,turn=hash(variant,11)*Math.PI*2
  const lean:[number,number]=[(hash(variant,5)-0.5)*radius*1.4,(hash(variant,7)-0.5)*radius*1.4]
  const base=Array.from({length:n},(_,i):Vertex=>{
    const t=i*Math.PI*2/n+turn,r=radius*(0.75+hash(i,variant+1)*0.25)
    return [u+Math.cos(t)*r,v+Math.sin(t)*r,0]
  })
  const neck=base.map(([x,y]):Vertex=>[x+(u+lean[0]-x)*0.35+lean[0]*0.5,y+(v+lean[1]-y)*0.35+lean[1]*0.5,height*0.62])
  const tip:Vertex=[u+lean[0]*1.3,v+lean[1]*1.3,height]
  for(let i=0;i<n;i++){
    const j=(i+1)%n,side=i===variant%n?RUST:i<2?oreColors.right:oreColors.left
    d.face([base[i]!,base[j]!,neck[j]!,neck[i]!],side,0)
    d.face([neck[i]!,neck[j]!,tip],i===(variant+2)%n?RUST:oreColors.top,0)
  }
  d.volume(start,0.8)
}

/**
 * A deposit of stone or ore, over `w` × `h` cells (a big outcrop is drawn
 * once over the cells it spans). Stone is a heap of rounded boulders; ore is
 * slate rubble with shards standing out of it.
 */
export function makeRock(ore: boolean, stage: boolean | "worked", variant = 0, w = 1, h = 1) {
  return renewalRock(ore, variant, w, h * (stage === false ? .6 : 1))
}
export function makeField(stage: 0 | 1 | 2 | 3) { return renewalField(stage) }
export function makeRoadPatch() {
  const d = new Drawing("roads", "Road junction", "Twelve-unit paving, kerbs, worn stones and dashed markings, with clean junctions.")
  d.asset.category = "land"
  d.asset.reference = { type: "roads" }
  d.asset.footprint = 3
  for (const [x, y] of [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ]) {
    d.face(square(x!, y!, 0.375, -0.1), 0xe6e8e2, 0)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const q = (a: number, c: number): Vertex => [x! + dx! * a - dy! * c, y! + dy! * a + dx! * c, 0]
      if (x! + dx! === 0 || y! + dy! === 0) {
        if (Math.abs(x! + dx!) + Math.abs(y! + dy!) <= 1) {
          d.face([q(0.375, -0.375), q(0.5, -0.375), q(0.5, 0.375), q(0.375, 0.375)], 0xe6e8e2, 0)
          d.line([q(0.375, -0.375), q(0.5, -0.375)], 1.5)
          d.line([q(0.375, 0.375), q(0.5, 0.375)], 1.5)
          d.line([q(0.0625, 0), q(0.1875, 0)], 1, 0xb4b9b1)
          continue
        }
      }
      d.line([q(0.375, -0.375), q(0.375, 0.375)], 1.5)
    }
  }
  return d.asset
}
export function makeWater() {
  const d = new Drawing("water", "Water & shore", "Flat pale water, ink waves, shore edges and white glints.")
  d.asset.category = "land"
  d.asset.reference = { type: "water" }
  d.asset.footprint = 3
  d.face(square(0, 0, 1.5, -0.2), 0xdfe8e6, 1)
  for (const [u, v] of [
    [-0.8, -0.7],
    [0.6, -0.2],
    [-0.4, 0.9]
  ])
    d.line(
      [
        [u! - 0.15, v!, 0],
        [u! - 0.05, v! - 0.04, 0],
        [u! + 0.05, v!, 0],
        [u! + 0.15, v! - 0.04, 0]
      ],
      1,
      0x9fb3b0
    )
  d.line(
    [
      [0.72, 0.9, 0],
      [0.88, 0.9, 0]
    ],
    1,
    0xffffff
  )
  d.line(
    [
      [0.8, 0.82, 0],
      [0.8, 0.98, 0]
    ],
    1,
    0xffffff
  )
  return d.asset
}
