/**
 * AG change (not upstream): the period look of AG's towns (六七十年代的中国村镇), as the design session
 * drew it (docs-local/redesign-review/town-period-look.html in the design worktree). Grey brick,
 * grey tile, lime-washed walls and earth carry the town; door green and work blue are the only
 * accents, and lacquer red stays on doors.
 *
 * Every building and home is built in a material: its walls (lit and shaded) and its flat tops take
 * the material's tones while its model is made (`dressedIn`), so Inkline's models need no other
 * change for it. The workshops' shared masonry (`stone` in workshops.ts) is grey brick. Tones come
 * from the palette, so a page's theme (the viewer's dusk) recolours them all.
 */
import type { KindId } from "../../../game/content/index.ts"
import { palette, type InkAsset } from "./primitives.ts"
import { stone } from "./workshops.ts"

export type Material = "brick" | "lime" | "adobe"

/** What each building is built of (grey brick unless named here). */
const materials: Partial<Record<KindId, Material>> = {
  // 供销社, 卫生室, 卫生院 and the round granaries are lime-washed.
  market: "lime",
  healer: "lime",
  hospital: "lime",
  granary: "lime",
  // Pens, huts and the farmstead are earth.
  sheep: "adobe",
  farm: "adobe",
  fishery: "adobe",
  smokehouse: "adobe",
  lumberjack: "adobe",
  forester: "adobe"
}

export const materialOf = (id: KindId): Material => materials[id] ?? "brick"

/** Homes go from earth (土坯房) to brick (砖瓦房, then a two-storey brick house). */
export const homeMaterial = (tier: number): Material => (tier <= 1 ? "adobe" : "brick")

const shadeOf = (m: Material) => (m === "brick" ? palette.brickShade : m === "lime" ? palette.limeShade : palette.adobeShade)

const hsl = (c: number): readonly [number, number, number] => {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
const rgb = (h: number, s: number, l: number): number => {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))))
  return (f(0) << 16) | (f(8) << 8) | f(4)
}

/**
 * Paints Inkline's own bright accents in the period's two: blues, teals and slates in work blue,
 * violets, purples, magentas and greens in door green, each at the lightness it had (a pale violet
 * becomes a pale green); pale pinks and salmons (painted caps and canopies) in grey tile's tone.
 * Wood, hay, earth, stone, deep reds and the materials are left as they are.
 */
const repaint = (c: number): number => {
  const [h, s, l] = hsl(c)
  if (s < 0.18) return c
  if (l > 0.72 && (h >= 345 || h < 30)) {
    const [th, ts] = hsl(palette.tile)
    return rgb(th, ts, l)
  }
  const target = h >= 170 && h < 250 ? palette.workBlue : (h >= 250 && h < 345) || (h >= 75 && h < 170) ? palette.doorGreen : null
  if (target === null) return c
  const [th, ts] = hsl(target)
  return rgb(th, Math.min(ts, s), l)
}

/** A model's faces and strokes with Inkline's accents in the period's (see `repaint`). */
const repainted = <T>(made: T): T => {
  const asset = made as unknown as Partial<InkAsset>
  if (Array.isArray(asset.faces)) for (const face of asset.faces) face.color = repaint(face.color)
  if (Array.isArray(asset.strokes)) for (const stroke of asset.strokes) stroke.color = repaint(stroke.color)
  return made
}

/** Makes a model with its walls and flat tops in a material, and puts the palette back after. */
export const dressedIn = <T>(material: Material, make: () => T): T => {
  const kept = { left: palette.left, right: palette.right, roof: palette.roof }
  palette.left = palette[material]
  palette.right = shadeOf(material)
  palette.roof = palette.brickTop
  try {
    return repainted(make())
  } finally {
    Object.assign(palette, kept)
  }
}

/** The workshops' shared masonry, grey brick in the palette's tones (call after the palette changes). */
export const applyMaterials = () => {
  const masonry = stone as unknown as Array<number>
  masonry[0] = palette.brickTop
  masonry[1] = palette.brick
  masonry[2] = palette.brickShade
}

/** What AG's viewer knows of the town: a city (its seat is the 市委, not the 镇委). */
export const townHints: { city: boolean; development: number; waterworks: number; power: number; industry: number; commitment: number } = { city: false, development: 0, waterworks: 0, power: 0, industry: 0, commitment: 0 }

/**
 * AG change: the town's bridges (set by AG's viewer from the land plan): the cells of water a bridge spans, drawn as
 * water under its raised deck (the engine keeps them road), and the deck's height under a walker anywhere (on a
 * span, its full height; on an approach, rising to it; elsewhere nothing), in height units.
 */
export const bridgeHints: {
  cells: ReadonlySet<number>
  deck: (x: number, y: number) => number
  /**
   * Where a road user at (x, y) waits instead, while an opening span there is lifted (at its end on the side of
   * `from`, where the user was last drawn); null to go on.
   */
  hold: (x: number, y: number, from?: readonly [number, number] | null) => readonly [number, number] | null
} = { cells: new Set(), deck: () => 0, hold: () => null }

/**
 * AG change: where a road user is drawn, given where the town has it. Its front (`reach` ahead of it the way it goes:
 * a cart's or a tractor's nose) decides: at a closed leaf it stops with its front short of the leaf, on the side it
 * came from. While it waits the town's walker goes on, and the way it went is kept; when the leaf is down the figure
 * walks on from where it stood along that same way, a little quicker than the town's walker, until it has caught up
 * (it never jumps and never cuts a corner). One for each walker.
 */
export const roadUser = (reach = 0.3) => {
  let shownAt: readonly [number, number] | null = null
  let dir: readonly [number, number] = [0, 0]
  // The town's walker's way since the figure stopped, still to be walked.
  let trail: Array<readonly [number, number]> = []
  let waiting = false
  // Where the town's walker was a frame ago: its own pace.
  let simWas: readonly [number, number] | null = null
  const ahead = (p: readonly [number, number]): readonly [number, number] => [p[0] + dir[0] * reach, p[1] + dir[1] * reach]
  const place = (x: number, y: number, hold: (x: number, y: number, from?: readonly [number, number] | null) => readonly [number, number] | null): readonly [number, number] => {
    const last = trail.at(-1)
    if ((waiting || trail.length) && (!last || Math.hypot(x - last[0], y - last[1]) > 0.02)) trail.push([x, y])
    let wx = x, wy = y
    if (trail.length && shownAt) {
      // Catching up: along the kept way, its own pace and a twentieth of a cell a frame more.
      const sim = simWas ? Math.hypot(x - simWas[0], y - simWas[1]) : 0
      let budget = 0.05 + Math.min(0.2, sim), at: readonly [number, number] = shownAt
      while (trail.length && budget > 1e-9) {
        const [tx, ty] = trail[0]!, d = Math.hypot(tx - at[0], ty - at[1])
        if (d <= budget) { at = [tx, ty]; budget -= d; trail.shift() }
        else { at = [at[0] + ((tx - at[0]) / d) * budget, at[1] + ((ty - at[1]) / d) * budget]; budget = 0 }
      }
      ;[wx, wy] = at
    }
    // The way it goes, for its front.
    if (shownAt) {
      const mx = wx - shownAt[0], my = wy - shownAt[1], m = Math.hypot(mx, my)
      if (m > 1e-6) dir = [mx / m, my / m]
    }
    // Wherever that would put its front, a closed way over a leaf holds it short.
    const held = hold(...ahead([wx, wy]), shownAt ? ahead(shownAt) : null)
    waiting = held !== null
    if (held) {
      // Short of the leaf: where it stood. Caught on it as it rose: its front back onto the end it came from.
      const was = shownAt ? ahead(shownAt) : null
      ;[wx, wy] = shownAt && was && was[0] === held[0] && was[1] === held[1] ? shownAt : [held[0] - dir[0] * reach, held[1] - dir[1] * reach]
      if (!trail.length) trail.push([x, y])
    }
    shownAt = [wx, wy]
    simWas = [x, y]
    return shownAt
  }
  // Live readings (getters on the function itself: Object.assign would copy their values once).
  return Object.defineProperties(place as typeof place & { readonly behind: boolean; readonly facing: readonly [number, number] }, {
    /** It is drawn behind the town's walker: waiting at a leaf, or walking on along the kept way. */
    behind: { get: () => waiting || trail.length > 0 },
    /** The way it is drawn going (kept while it waits): what it faces while behind. */
    facing: { get: () => dir }
  })
}

/** Whether the town is frosted: by the real day's weather when AG's viewer knows it, else the game's own season. */
export const seasonHint: { frost: boolean | null; month: number } = { frost: null, month: 6 }

/**
 * Where the page says water is, so willows grow by it, and (`cleared`) where a work the town's policy
 * planned stands, so the trees and stones there are cleared away (set by AG's viewer from the save).
 */
export const treeHints: { nearWater: (x: number, y: number) => boolean; cleared: (x: number, y: number) => boolean } = { nearWater: () => false, cleared: () => false }
