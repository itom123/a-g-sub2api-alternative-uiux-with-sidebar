/**
 * AG change (not upstream): the campaign's scenes in the town (运动, AG's `town/src/events.ts`). What the day brought is
 * set where it happens: crowds before the hall, the stage, the 牛棚, the poster board, a barricade's smoke, members at
 * the terraces (`blocks`, each a model placed on a cell and turned to what it faces); and columns on the march along
 * the town's roads (`columns`: a parade toward the hall, visitors coming in, 知青 leaving, a team arriving), in two
 * strides, at a walk. The columns walk while the town runs and stand still while it is paused.
 */
import { Container3D } from "@pixi/3d"
import { buildAsset, type BuiltAsset } from "./assets/renderer.ts"
import { vertex3 } from "./assets/space.ts"
import type { InkAsset } from "./assets/primitives.ts"

export type XY = readonly [number, number]
/** A model set on the ground (`z` metres-in-units up, a stage's people), turned to `heading` (radians, 0 along +x). */
export interface SceneBlock { readonly asset: InkAsset; readonly x: number; readonly y: number; readonly heading: number; readonly z?: number }
/**
 * A column marching along `route` (cell centres) at `speed` cells a second, in its two strides; it starts `offset`
 * seconds into its walk, and rests out of sight `rest` seconds at the end before walking again.
 */
export interface SceneColumn { readonly frames: readonly [InkAsset, InkAsset]; readonly route: ReadonlyArray<XY>; readonly speed: number; readonly offset: number; readonly rest: number }
export interface ScenePlan { readonly blocks: ReadonlyArray<SceneBlock>; readonly columns: ReadonlyArray<SceneColumn> }

/** Seconds a stride lasts. */
const STRIDE = 0.45

const lengthOf = (path: ReadonlyArray<XY>) => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - path[i - 1]![0], p[1] - path[i - 1]![1]) : 0), 0)
const along = (path: ReadonlyArray<XY>, s: number) => {
  let left = Math.max(0, s)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (left <= l || i === path.length - 1) {
      const t = l > 0 ? Math.min(1, left / l) : 0
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
    }
    left -= l
  }
  const p = path[0] ?? [0, 0]
  return { x: p[0], y: p[1], heading: 0 }
}

export class Gatherings {
  readonly group = new Container3D({ label: "gatherings" })
  private readonly still: Array<BuiltAsset> = []
  /** Where each block stands (cells) and what it is, for diagnostics. */
  private readonly placed: Array<{ readonly id: string; readonly x: number; readonly y: number }> = []
  private readonly marching: Array<{ readonly column: SceneColumn; readonly frames: readonly [BuiltAsset, BuiltAsset]; readonly length: number }> = []
  /** Seconds the columns have walked (they stand still while the town is paused). */
  private walked = 0
  private last: number | null = null
  private readonly deck: (x: number, y: number) => number
  /** A block with smoke over it (a barricade): it redraws while the town runs. */
  private readonly smoky: boolean

  constructor(plan: ScenePlan, deck: (x: number, y: number) => number = () => 0) {
    this.deck = deck
    this.smoky = plan.blocks.some((b) => b.asset.smokeEffect !== undefined)
    for (const b of plan.blocks) {
      const built = buildAsset(b.asset, { batchFaces: true })
      built.group.position.set(...vertex3([b.x, b.y, (b.z ?? 0) + deck(Math.floor(b.x), Math.floor(b.y))]))
      built.group.rotation.y = -b.heading
      this.group.addChild(built.group)
      this.still.push(built)
      this.placed.push({ id: b.asset.id, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10 })
    }
    for (const column of plan.columns) {
      if (column.route.length < 2) continue
      const frames = [buildAsset(column.frames[0], { batchFaces: true }), buildAsset(column.frames[1], { batchFaces: true })] as const
      for (const f of frames) { f.group.visible = false; this.group.addChild(f.group) }
      this.marching.push({ column, frames, length: lengthOf(column.route) })
    }
  }

  /** Whether anything is on the march (the stage redraws while it is). */
  get moving() { return this.marching.length > 0 }
  get empty() { return this.still.length === 0 && this.marching.length === 0 }

  /** Places the columns at `now` (milliseconds); `walking` false holds them where they are. Returns whether anything moved. */
  update(now: number, walking: boolean): boolean {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(1, (now - this.last) / 1000))
    this.last = now
    if (walking) this.walked += dt
    for (const b of this.still) b.updateEffects(now / 1000)
    let moved = this.smoky && walking && dt > 0
    for (const m of this.marching) {
      const cycle = m.length / m.column.speed + m.column.rest
      const t = (((this.walked + m.column.offset) % cycle) + cycle) % cycle
      const s = t * m.column.speed
      const shown = s <= m.length
      const stride = Math.floor(this.walked / STRIDE) % 2
      for (const [i, f] of m.frames.entries()) {
        const on = shown && i === stride
        if (f.group.visible !== on) moved = true
        f.group.visible = on
        if (!on) continue
        const p = along(m.column.route, s)
        f.group.position.set(...vertex3([p.x, p.y, this.deck(Math.floor(p.x), Math.floor(p.y))]))
        f.group.rotation.y = -p.heading
        if (walking && dt > 0) moved = true
      }
    }
    return moved
  }

  /** What is drawn, for diagnostics: the blocks' places and the columns' poses now. */
  probe() {
    return {
      blocks: this.placed,
      columns: this.marching.map((m) => {
        const f = m.frames.find((x) => x.group.visible)
        return { length: Math.round(m.length * 10) / 10, shown: !!f, ...(f ? { x: Math.round(f.group.position.x), z: Math.round(f.group.position.z) } : {}) }
      })
    }
  }

  dispose() {
    for (const b of this.still) b.dispose()
    for (const m of this.marching) for (const f of m.frames) f.dispose()
    this.group.destroy({ children: true })
  }
}
