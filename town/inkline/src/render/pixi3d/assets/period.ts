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
 * AG change: where a road user is drawn, given where the town has it. At a lifted leaf it waits at the leaf's end on
 * the side it came from; when the leaf is down it walks on from there, a little quicker than walking, until it has
 * caught up with the town (it never jumps). One for each walker.
 */
export const roadUser = () => {
  let shownAt: readonly [number, number] | null = null
  let waited = false
  return (x: number, y: number, hold: (x: number, y: number, from?: readonly [number, number] | null) => readonly [number, number] | null): readonly [number, number] => {
    let wx = x, wy = y
    // Catching up after a wait: a quick walk from where it stood towards where the town has it.
    if (waited && shownAt) {
      const dx = x - shownAt[0], dy = y - shownAt[1], d = Math.hypot(dx, dy)
      if (d <= 0.05) waited = false
      else {
        const step = Math.min(d, 0.12 + 0.04 * d)
        wx = shownAt[0] + (dx / d) * step
        wy = shownAt[1] + (dy / d) * step
      }
    }
    // Wherever that would put it, a closed way over a leaf holds it short.
    const held = hold(wx, wy, shownAt ?? [wx, wy])
    if (held) {
      ;[wx, wy] = held
      waited = true
    }
    shownAt = [wx, wy]
    return shownAt
  }
}

/** Whether the town is frosted: by the real day's weather when AG's viewer knows it, else the game's own season. */
export const seasonHint: { frost: boolean | null; month: number } = { frost: null, month: 6 }

/**
 * Where the page says water is, so willows grow by it, and (`cleared`) where a work the town's policy
 * planned stands, so the trees and stones there are cleared away (set by AG's viewer from the save).
 */
export const treeHints: { nearWater: (x: number, y: number) => boolean; cleared: (x: number, y: number) => boolean } = { nearWater: () => false, cleared: () => false }
