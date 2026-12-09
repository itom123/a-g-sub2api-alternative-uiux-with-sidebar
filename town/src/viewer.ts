/**
 * The town in a customer's browser: Inkline's renderer and simulation, with none of the game's page
 * around it. Watch-only: the camera moves (drag, pinch, wheel, rotate), the town lives on (carts,
 * walkers, smoke, seasons), and nothing the visitor does reaches it. A tap picks a building or home
 * to read (`onInspect`); reading changes nothing. Nothing is saved; the next town AG serves replaces it.
 *
 * AG's page imports this module (built to `frontend/public/town-viewer/viewer.js`) and calls `mountTown`.
 */
import "pixi.js/unsafe-eval"
import { uniformParsers } from "pixi.js"
import { uboParserFunctions, uniformParserFunctions } from "./noeval-tables.ts"
import { FixedLoop, Result } from "@typeonce/ritmo"
import { revealGlitch } from "./reveal.ts"

import type { BuildingView, FieldView, HouseView, RockView, RuinView, TreeView, WalkerView } from "../inkline/src/render/pixi3d/views.ts"
import { kindOrder, kinds, step, type GoodId, type GroundId, type KindId, type PropId } from "../inkline/src/game/content/index.ts"
import { editQueue, type Edit } from "../inkline/src/game/edits.ts"
import { blankResources, simulate } from "../inkline/src/game/schedule.ts"
import { Edits, Game, Rules, saves } from "../inkline/src/game/schema.ts"
import { SAVE_FORMAT, SAVE_VERSION } from "../inkline/src/platform/save.ts"
import { MapInput } from "../inkline/src/render/pixi3d/input.ts"
import { GameScene } from "../inkline/src/render/pixi3d/scene.ts"
import { mix as mixColour, palette as modelPalette } from "../inkline/src/render/pixi3d/assets/primitives.ts"
import { applyMaterials, bridgeHints, seasonHint, townHints, treeHints } from "../inkline/src/render/pixi3d/assets/period.ts"
import { draw } from "../inkline/src/render/pixi3d/schedule.ts"
import { BuildingNodes, FieldNodes, HouseNodes, RockNodes, RuinNodes, StageService, TreeNodes, WalkerNodes } from "../inkline/src/render/pixi3d/services.ts"
import { blankInteraction, blankShown } from "../inkline/src/view/contracts.ts"
import { project } from "../inkline/src/view/schedule.ts"
import { Clock, Interaction, Outbox, Shown, Words } from "../inkline/src/view/services.ts"
import { load as loadWords, type Locale, type Words as WordsValue } from "../inkline/src/i18n/index.ts"
import { fedRules } from "./rules.ts"
import { landmarks as works, planOf, policies, policyOf, type LandmarkKind, type PolicyId, type Slot } from "./policy.ts"
import { geographyOf, geographyPatches, type Geography } from "./geography.ts"
import { landmarksAsset, type Landmark } from "../inkline/src/render/pixi3d/assets/landmarks.ts"
import { districtsAsset, slotRect, type DistrictPlace, type Rect } from "../inkline/src/render/pixi3d/assets/districts.ts"
import { KIND_TINT, landArtAssets, leafAsset, type LandArt, type TerrainLook } from "../inkline/src/render/pixi3d/assets/terrain.ts"
import { bridgeNetwork, type BridgeNetwork } from "../inkline/src/render/pixi3d/assets/bridges.ts"
import { featuresFor, riseAt, type LandPlan } from "./landplan.ts"
import { layoutLand, watersideOf, type LandLayout as Layout } from "./landlayout.ts"
import { airManoeuvre } from "./manoeuvre.ts"
import { Traffic, type TrafficAir, type TrafficJourney, type TrafficWater, type XY } from "../inkline/src/render/pixi3d/traffic.ts"
import { mixTone } from "../inkline/src/render/pixi3d/assets/commune-kit.ts"
import { lookKey, siteLooks, type SiteLook } from "../inkline/src/render/pixi3d/assets/site-look.ts"
import { Gatherings, type SceneBlock, type SceneColumn, type ScenePlan } from "../inkline/src/render/pixi3d/gatherings.ts"
import { barricadeAsset, columnAsset, crowdAsset, postersAsset, sequence, shedAsset, stageAsset, stagePeopleAsset, terraceAsset, type ColumnKind } from "../inkline/src/render/pixi3d/assets/gatherings.ts"
import { ideologyOf, withIdeology, type DayEvent, type Ideology } from "./events.ts"

export type { SiteLook, SiteState } from "../inkline/src/render/pixi3d/assets/site-look.ts"
import { GRID } from "../inkline/src/game/world/iso.ts"
import { weatherPatches } from "./weather.ts"
import { inspect, ledger, type Inspection, type TownLedger, type WorldData } from "./inspect.ts"

export type { Inspection, TownLedger } from "./inspect.ts"

/**
 * AG's CSP forbids eval, so Pixi runs its no-eval polyfill, which looks uniform functions up by
 * the parser's index. `@pixi/3d` adds parsers of its own; the patch in `town/patches` adds their
 * functions. If a Pixi or `@pixi/3d` update ever puts the two out of step, say so plainly here
 * rather than drawing nothing.
 */
const checkNoEval = () => {
  if (uniformParserFunctions.length < uniformParsers.length || uboParserFunctions.length < uniformParsers.length)
    throw new Error(`Town viewer: Pixi's no-eval tables (${uniformParserFunctions.length}/${uboParserFunctions.length}) do not cover its ${uniformParsers.length} uniform parsers; update town/patches.`)
}

/**
 * The town's base tones, as 0xRRGGBB numbers: `ink` the drawing's lines; `plate`, `roof`, `left`,
 * `right` and `glass` the plain surfaces of buildings (their coloured roofs and wares stay as
 * drawn); `land` the ground and `sea` the water around it (the page behind the town), each with a
 * winter `Frost` twin. The ground's other greys (`landLine`, `frostFleck`, `road`, `roadWorn`,
 * `stone`, `stoneWorn`, `sett`, `settDark`, `kerb`, `kerbLeft`, `kerbRight`, `kerbLine`,
 * `marking`, `water`, `waterDeep`) and a ruin's masonry (`ruinBase`, `ruin`, `ruinShade`) may be
 * set too; any not set follow `land` and `ink` (the lakes follow `sea`, the ruins `plate`), so a
 * dark land with light ink makes a dark ground drawn in light lines. Applied at mount; to switch
 * theme, destroy and mount again.
 */
export type TownPalette = Partial<Record<keyof typeof modelPalette, number>>

/** Inkline's own tones, kept so every mount starts from them. */
const defaultPalette = { ...modelPalette }

/**
 * The town at dusk, for dark pages: the island a dark grey card on a black page (the water stays
 * black); buildings stepping up from the ground (footprint, shaded wall, lit wall, roof), so they
 * read as solid shapes and not just outlines; lit windows; white ink. Against the ground: shaded
 * walls 2.2:1, lit walls 3.2:1, roofs 4.7:1, ink 15:1 (WCAG ratios). Black walls on black ground
 * (1:1, as a page's own paper tokens give) read like a photographic negative. Everything else (grid
 * lines, roads, kerbs, lakes, ruins) follows from these; coloured roofs and wares keep their own
 * colours.
 */
export const darkPalette = {
  // The town at night, in the same Showa colours lit low: dark sage grass and sand lanes, a deep teal sea,
  // walls and roofs in shadow, and every window warm with lamplight. Outlines stay dark, as night pixel art has them.
  ink: 0x0b0d14, land: 0x2e4433, landFrost: 0x3a4a52, sea: 0x0e2228, seaFrost: 0x15262c,
  plate: 0x433d32, right: 0x48423a, left: 0x5e574c, roof: 0x4a463e, glass: 0xffcf6b,
  landLine: 0x2c4131, frostFleck: 0xc8d6e6, road: 0x544835, roadWorn: 0x4e4231, stone: 0x4d4b46, stoneWorn: 0x474540,
  sett: 0x55524b, settDark: 0x44413c, kerb: 0x4c4944, kerbLeft: 0x3e3b37, kerbRight: 0x35322f, kerbLine: 0x1f1d1b, marking: 0x6f6a5e,
  water: 0x17414a, waterDeep: 0x13373f, ruinBase: 0x4a4236, ruin: 0x433b30, ruinShade: 0x352e26,
  tile: 0x2f4250, tileShade: 0x253541, brick: 0x57595a, brickShade: 0x454748, brickTop: 0x646565,
  lime: 0x8f8a78, limeShade: 0x736e5e, adobe: 0x7e6744, adobeShade: 0x645134,
  doorGreen: 0x1f6f66, workBlue: 0x2a4a63, lacquer: 0xb23b4b,
  soil: 0x4d3c29, paddy: 0x405f36, wheat: 0x7f6b3a,
  poplar: 0x2f5631, willow: 0x4a6a3e, bamboo: 0x3a5f34, pine: 0x22443a,
  redBrick: 0x6f2f34, redBrickShade: 0x58262a, redTile: 0x7a3431, redTileShade: 0x622a27,
  timber: 0x563b2a, timberShade: 0x43301f, thatch: 0x6f5c38, thatchShade: 0x594a2d,
  concrete: 0x5e5b55, concreteShade: 0x4b4944, cream: 0x857d63, creamShade: 0x6b644f,
  orange: 0xa86a2a, plum: 0x47345f
} as const satisfies TownPalette

type Tone = keyof typeof modelPalette

type Base = "land" | "landFrost" | "sea" | "plate"

/** The ground greys (and a ruin's masonry) that follow a base tone and `ink` unless the page sets them. */
const following: Partial<Record<Tone, Base>> = {
  landLine: "land", frostFleck: "landFrost", road: "land", roadWorn: "land", stone: "land", stoneWorn: "land", sett: "land", settDark: "land",
  kerb: "land", kerbLeft: "land", kerbRight: "land", kerbLine: "land", marking: "land", water: "sea", waterDeep: "sea",
  ruinBase: "plate", ruin: "plate", ruinShade: "plate"
}

const channel = (c: number, shift: number) => (c >> shift) & 255
const lightness = (c: number) => 0.2126 * channel(c, 16) + 0.7152 * channel(c, 8) + 0.0722 * channel(c, 0)

/**
 * A grey that sits between Inkline's `base` and `ink`, moved to sit as far between the page's
 * `base` and `ink`, keeping its own slight tint. With Inkline's own tones it is unchanged.
 */
const follow = (grey: number, base0: number, ink0: number, base: number, ink: number): number => {
  const span = lightness(ink0) - lightness(base0)
  const t = span === 0 ? 0 : (lightness(grey) - lightness(base0)) / span
  return [16, 8, 0].reduce((out, shift) => {
    const tint = channel(grey, shift) - (channel(base0, shift) + (channel(ink0, shift) - channel(base0, shift)) * t)
    const value = Math.round(channel(base, shift) + (channel(ink, shift) - channel(base, shift)) * t + tint)
    return out | (Math.max(0, Math.min(255, value)) << shift)
  }, 0)
}

const applyPalette = (overrides: TownPalette | undefined) => {
  Object.assign(modelPalette, defaultPalette)
  const tones = modelPalette as Record<string, number>
  for (const [key, value] of Object.entries(overrides ?? {})) {
    if (!(key in defaultPalette)) throw new Error(`Town viewer: unknown palette tone "${key}"`)
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 0xffffff) throw new Error(`Town viewer: palette tone "${key}" must be 0xRRGGBB`)
    tones[key] = value
  }
  for (const [key, base] of Object.entries(following) as Array<[Tone, Base]>) {
    if (overrides && key in overrides) continue
    tones[key] = follow(defaultPalette[key], defaultPalette[base], defaultPalette.ink, modelPalette[base], modelPalette.ink)
  }
  // The workshops' shared masonry is grey brick, in these tones.
  applyMaterials()
}

/** Willows grow by water: the cells within two of a lake or the shore, from the save. */
const waterHints = (file: SaveFile) => {
  const wet = new Set<number>()
  for (const e of file.world.entities) {
    if (e.components["Town/Water"] === undefined) continue
    const tile = e.components["Town/Tile"] as { x: number; y: number } | undefined
    if (!tile) continue
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) wet.add((tile.y + dy) * 4096 + tile.x + dx)
  }
  treeHints.nearWater = (x, y) => wet.has(y * 4096 + x)
  // A city's seat is the 市委 (the game's rank 3).
  const fate = (file.world as { resources?: Record<string, unknown> }).resources?.["Town/Fate"] as { rank?: number } | undefined
  townHints.city = (fate?.rank ?? 0) >= 3
  townHints.development = file.agDevelopment ? Math.floor(Math.log2(1 + file.agDevelopment.points / 1500)) : Math.max(0, (fate?.rank ?? 0) - 1)
  townHints.waterworks = file.agDevelopment?.waterworks ?? ((fate?.rank ?? 0) > 0 ? 1 : 0)
  townHints.power = file.agDevelopment?.power ?? ((fate?.rank ?? 0) > 1 ? 1 : 0)
  townHints.industry = file.agDevelopment?.industry ?? 0
  townHints.commitment = file.agDevelopment?.commitment ?? 0
}

/**
 * The town's policy line (`policy.ts`) and the works it has planned on open land for the development
 * the customer's use has earned: each placed on free land (no building, home, road, field, park, tree,
 * stone or water), as near the town's middle as it fits, the biggest first. Deterministic from the save.
 */
const planLand = (file: SaveFile) => {
  const resources = (file.world as { resources?: Record<string, unknown> }).resources ?? {}
  const seed = ((resources["Town/Charter"] as { seed?: number } | undefined)?.seed ?? 0) >>> 0
  const mask = (resources["Town/Land"] as { mask?: string } | undefined)?.mask ?? ""
  // The line the player chose (方针, `commands.ts`), or the founding official's.
  const chosen = file.agControl?.policy
  const policy = chosen && Object.hasOwn(policies, chosen) ? { ...policies[chosen], temperament: policyOf(seed).temperament } : policyOf(seed)
  // The plan keeps to the town's ratings (its 编制): no oil field at 工业 0 级; the rest wait, saying what they need.
  const entries = planOf(policy, { development: townHints.development, waterworks: townHints.waterworks, power: townHints.power, industry: townHints.industry })
  const planned = entries.filter((e) => e.built).map(({ kind, grand }) => ({ kind, grand }))
  // Hard: buildings, homes, roads, fields, parks, ruins and water. Soft: trees and stones, which a work clears.
  const taken = new Uint8Array(GRID * GRID), soft = new Uint8Array(GRID * GRID), solid = new Uint8Array(GRID * GRID)
  for (const e of file.world.entities) {
    const tile = e.components["Town/Tile"] as { x: number; y: number; size?: number } | undefined
    if (!tile) continue
    const size = Math.max(1, tile.size ?? 1), built = e.components["Town/Building"] !== undefined || e.components["Town/House"] !== undefined
    const clearable = e.components["Town/Tree"] !== undefined || e.components["Town/Rock"] !== undefined
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const x = tile.x + dx, y = tile.y + dy
      if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue
      if (clearable) soft[y * GRID + x] = 1
      else taken[y * GRID + x] = 1
      if (built) solid[y * GRID + x] = 1
    }
  }
  const outline = outlineOf(file)
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID && mask[y * GRID + x] === "1" && !taken[y * GRID + x]
  const placed: Array<Landmark> = []
  const cleared = new Set<number>()
  const order = planned.map((p, i) => ({ ...p, i })).sort((a, b) => works[b.kind].size[0] * works[b.kind].size[1] - works[a.kind].size[0] * works[a.kind].size[1] || a.i - b.i)
  for (const { kind, grand, i } of order) {
    const [W, H] = works[kind].size
    // Its full size if it fits, else a size smaller (never below two cells).
    for (const [w, h] of [[W, H], [Math.max(2, W - 1), Math.max(1, H - 1)], [Math.max(2, W - 2), Math.max(1, H - 2)]] as const) {
      let best: { x: number; y: number; score: number } | null = null
      for (let y = 1; y + h < GRID - 1; y++)
        for (let x = 1; x + w < GRID - 1; x++) {
          let ok = true, trees = 0
          for (let dy = -1; dy <= h && ok; dy++) for (let dx = -1; dx <= w && ok; dx++) {
            const inside = dx >= 0 && dy >= 0 && dx < w && dy < h, k = (y + dy) * GRID + x + dx
            if (inside ? !free(x + dx, y + dy) : solid[k] === 1) ok = false
            else if (inside && soft[k]) trees++
          }
          if (!ok) continue
          const jitter = ((Math.imul(seed ^ (x * 73856093) ^ (y * 19349663) ^ (i * 83492791), 2654435761) >>> 0) / 4294967296) * 3
          const score = Math.hypot(x + w / 2 - outline.x, y + h / 2 - outline.y) + jitter + trees * 0.4
          if (!best || score < best.score) best = { x, y, score }
        }
      if (!best) continue
      for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) {
        const x = best.x + dx, y = best.y + dy
        if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue
        taken[y * GRID + x] = 1
        solid[y * GRID + x] = 1
        if (dx >= 0 && dy >= 0 && dx < w && dy < h) cleared.add(y * GRID + x)
      }
      placed.push({ kind, x: best.x, y: best.y, w, h, grand: grand && w === W, variant: ((seed >>> 3) % 97) / 97 + i * 0.13 })
      break
    }
  }
  treeHints.cleared = (x, y) => cleared.has(y * GRID + x)
  const waiting = entries.filter((e) => !e.built).map(({ kind, needs }) => ({ kind, ...(needs ? { needs } : {}) }))
  return { policy, placed, waiting }
}

/** The day's weather where the town lies, as AG's API gives it (`weather.today`). */
export interface TownWeather {
  readonly month?: number
  readonly sky: "clear" | "cloudy" | "rain" | "downpour" | "gale" | "snow" | "frost" | "heat"
  readonly spell?: "drought" | "flood" | null
  readonly typhoon?: boolean
}

/**
 * The weather over the town: a layer above the scene (it takes no pointer), drawn each frame.
 * Drawn in pixel art on the town's own texel grid: rain falls in slanting streaks (a downpour, a gale
 * and a typhoon harder, slanting with the wind), gusts blow across, snow drifts in flakes, frost and snow pale the view, cloud and a downpour grey it, heat warms it, and a
 * drought gives it a dry haze. Under prefers-reduced-motion the layer holds still. Ink and veils
 * follow the theme.
 */
const weatherLayer = (mount: HTMLElement, dark: boolean) => {
  const canvas = document.createElement("canvas")
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" })
  canvas.setAttribute("aria-hidden", "true")
  if (getComputedStyle(mount).position === "static") mount.style.position = "relative"
  mount.appendChild(canvas)
  const context = canvas.getContext("2d")
  let weather: TownWeather | null = null
  let drops: Array<{ x: number; y: number; speed: number; length: number }> = []
  let time = 0
  let still = prefersLessMotion()
  const seed = (n: number) => {
    let h = 2166136261
    for (let i = 0; i < 4; i++) h = Math.imul(h ^ ((n >> (i * 8)) & 255), 16777619)
    return ((h >>> 0) % 10000) / 10000
  }
  const count = (w: TownWeather) =>
    w.sky === "rain" ? 42 : w.sky === "downpour" ? 88 : w.sky === "gale" ? (w.typhoon ? 80 : 38) : w.sky === "snow" ? 48 : 0
  const reset = () => {
    drops = []
    if (!weather) return
    for (let i = 0; i < count(weather); i++) drops.push({ x: seed(i * 3 + 1), y: seed(i * 7 + 2), speed: 0.6 + 0.8 * seed(i * 11 + 3), length: 0.6 + 0.8 * seed(i * 13 + 4) })
  }
  const veil = (w: TownWeather): string | null => {
    // By day the frost is on the ground and roofs only (the scene's own); no veil over ink and walls.
    if (w.sky === "snow" || w.sky === "frost") return dark ? "rgba(170, 190, 215, 0.10)" : null
    if (w.sky === "downpour" || (w.sky === "gale" && w.typhoon)) return dark ? "rgba(0, 0, 0, 0.22)" : "rgba(96, 104, 112, 0.16)"
    if (w.sky === "cloudy" || w.sky === "rain" || w.sky === "gale") return dark ? "rgba(0, 0, 0, 0.12)" : "rgba(120, 126, 132, 0.09)"
    if (w.sky === "heat") return dark ? "rgba(201, 101, 79, 0.08)" : "rgba(240, 185, 92, 0.10)"
    if (w.spell === "drought") return dark ? "rgba(127, 108, 73, 0.10)" : "rgba(222, 197, 151, 0.14)"
    return null
  }
  const draw = (seconds: number) => {
    if (!context) return
    const width = mount.clientWidth, height = mount.clientHeight
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, width, height)
    if (!weather) return
    if (!still) time += seconds
    const tint = veil(weather)
    if (tint) {
      context.fillStyle = tint
      context.globalAlpha = .35
      context.fillRect(0, 0, width, height)
      context.globalAlpha = 1
    }
    const w = weather
    if (drops.length === 0) return
    const snow = w.sky === "snow"
    const wind = w.sky === "gale" ? (w.typhoon ? 0.55 : 0.4) : w.sky === "downpour" ? 0.18 : snow ? 0.08 : 0.1
    const fall = snow ? 0.08 : w.sky === "downpour" || w.typhoon ? 1.5 : 1.1
    // Pixel art, like the town under it: every drop and flake is whole texels on the town's own grid.
    const px = PIXEL
    context.fillStyle = snow ? (dark ? "rgba(236, 242, 250, 0.9)" : "rgba(255, 255, 255, 0.95)") : dark ? "rgba(170, 196, 222, 0.55)" : "rgba(64, 98, 128, 0.42)"
    for (const d of drops) {
      const y = (((d.y + time * fall * d.speed) % 1) + 1) % 1
      const sway = snow ? Math.sin(time * 1.3 + d.x * 40) * 0.01 : 0
      const x = Math.round(((((d.x + y * wind + sway) % 1) + 1) % 1) * width / px) * px
      const py = Math.round((y * height) / px) * px
      if (snow) {
        const big = d.length > 1.1 ? 2 : 1
        context.fillRect(x, py, px * big, px * big)
      } else if (w.sky === "gale") {
        for (let k = 0; k < 4; k++) context.fillRect(x + k * px, py + (k > 1 ? px : 0), px, px)
      } else {
        // A streak slanting with the wind: three or four texels.
        const n = d.length > 1 ? 4 : 3
        for (let k = 0; k < n; k++) context.fillRect(x - Math.round(k * wind * 2) * px, py - k * px, px, px)
      }
    }
  }
  return {
    set(next: TownWeather | null) {
      weather = next
      // The town is frosted on a day of frost or snow, and not otherwise: AG's towns have no winters
      // of the game's own (see rules.ts), so without the day's weather there is no frost either.
      seasonHint.frost = next ? next.sky === "frost" || next.sky === "snow" : false
      seasonHint.month = next?.month && next.month >= 1 && next.month <= 12 ? next.month : 6
      reset()
      draw(0)
    },
    frame: draw,
    pause: (paused: boolean) => { still = paused },
    destroy: () => canvas.remove()
  }
}

/** Whether the visitor asked for less motion: the town then starts paused. */
const prefersLessMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The camera as the page's controls show it. Zoom is a factor: 1 is Inkline's own scale. */
export interface TownCamera {
  readonly zoom: number
  readonly minZoom: number
  readonly maxZoom: number
}

/** The scene's own zoom limits (see `GameScene.zoomAt` and `setView`); the least goes lower when a whole town needs it to fit. */
const MIN_ZOOM = 0.35
/** Close enough to see each commune member's tools and loads in the pixel art. */
const MAX_ZOOM = 6
/** CSS pixels a texel of the town's pixel art takes. */
const PIXEL = 2
/**
 * No fit goes below this, however small the element. Low enough for the largest town on a narrow phone: a tier-11
 * city with its whole ring of districts stands about 13,700 px across at zoom 1, so a 320 px element needs about 0.02.
 */
const FLOOR_ZOOM = 0.012

export interface TownViewerOptions {
  /** The town's save file (JSON text), as `/api/v1/town/save` serves it. */
  readonly save: string
  readonly locale?: Locale
  /** "dark" draws the town at night (`darkPalette`) for dark pages; `palette` still overrides any tone. Default "light". */
  readonly theme?: "light" | "dark"
  /** 0 pauses, 1 is life's own pace, 2 and 4 hurry it. Default 1, or 0 under prefers-reduced-motion. */
  readonly speed?: number
  /** Recolours the town's base tones (see `TownPalette`). */
  readonly palette?: TownPalette
  /** Called once the town has drawn its first frame. */
  readonly onReady?: () => void
  readonly onError?: (error: Error) => void
  /** Called when the zoom or its limits change: the page's controls, the visitor's gestures, or a refit to a new size (at most once a frame). */
  readonly onCamera?: (camera: TownCamera) => void
  /** Today's weather over the town (`weather.today` from AG's API); none drawn when absent. */
  readonly weather?: TownWeather | null
  /**
   * The town's shipments by water and air (AG's atlas, `land.journeys`): each played at its real times at the
   * quay or airfield, leaving or arriving on the other town's bearing (see `traffic.ts`).
   */
  readonly journeys?: ReadonlyArray<TrafficJourney>
  /**
   * Called when the visitor taps a building, home, ruin or park (its reading, see `inspect.ts`), taps
   * open ground (null), and every couple of seconds while one is picked and the town runs, so a page
   * can show what it is doing. Reading changes nothing.
   */
  readonly onInspect?: (inspection: Inspection | null) => void
  /**
   * 施工 (`setTool`): what the visitor's gestures make with a tool in hand, as the page's order (`commands.ts`).
   * The town on screen is the server's: an order shows as a ghost (`setPending`) until the server's next save.
   */
  readonly onEdit?: (edit: Edit) => void
}

/** A kind a player may build (`palette`). */
export interface TownPaletteKind {
  readonly kind: KindId
  readonly size: number
  readonly coins: number
  readonly materials: Partial<Record<GoodId, number>>
  readonly unlock: { readonly residents: number; readonly citizens: number }
  readonly locked: boolean
}
/** The town's trade line (`trade`). */
export interface TownTradeLine {
  readonly settlers: number
  readonly citizens: number
  readonly reserve: number
  readonly sells: ReadonlyArray<GoodId>
  readonly buys: ReadonlyArray<GoodId>
}

/** A tool for the map's gestures in 施工: place a kind, lay homes, roads, paving or park, set a furnishing, pull down. */
export type TownTool =
  | { readonly tool: "place"; readonly kind: KindId }
  | { readonly tool: "home" | "road" | "pave" | "bulldoze" }
  | { readonly tool: "ground"; readonly ground: GroundId }
  | { readonly tool: "prop"; readonly prop: PropId }

/** Edits that are a player's order (the rest a gesture may make, such as the guide's bookkeeping, stay local). */
const ORDERS: ReadonlySet<Edit["type"]> = new Set(["building", "homes", "roads", "pave", "ground", "prop", "remove", "upgrade", "pause", "trade", "reserve", "tax"])

/** The town's policy line and what it has planned, for a page that wants to name them. */
export interface TownPolicy {
  readonly id: PolicyId
  readonly zh: string
  readonly en: string
  readonly works: ReadonlyArray<{ readonly kind: LandmarkKind; readonly zh: string; readonly en: string; readonly sector: 1 | 2 | 3 }>
  /**
   * The line's works still to come, in its order, each with the rating and level it waits for
   * (`industry`, `power`, `waterworks`), or for more development (`farming`, `services`), or only for
   * the town's count of works (no `needs`).
   */
  readonly waiting?: ReadonlyArray<{ readonly kind: LandmarkKind; readonly zh: string; readonly en: string; readonly sector: 1 | 2 | 3; readonly needs?: { readonly slot: Slot; readonly level: number } }>
}

export interface TownViewer {
  /** Optional diagnostic data for rendered acceptance tests; not displayed in the customer UI. */
  stats?(): ReturnType<GameScene["stats"]> & { readonly policy: PolicyId; readonly works: number }
  /** The town's policy line (大方针) and the works it has planned on open land. */
  policy?(): TownPolicy
  /**
   * The state AG's server reports for its sites: buildings and homes by entity id, the planned works by
   * kind. Each is drawn as reported: wet, under snow, standing in water (a pit flooding bench by bench),
   * pumping, idle, stopped or under repair. The viewer never decides any of it; what is not reported is
   * drawn as always, and an empty report clears them all.
   */
  setSiteLooks?(report: { readonly sites?: ReadonlyArray<{ readonly entity: number; readonly look: SiteLook }>; readonly works?: Partial<Record<LandmarkKind, SiteLook>> }): void
  /** The whole town's figures as the town stands now (see `inspect.ts`). */
  ledger?(): TownLedger
  /** What is picked now, or null. */
  inspection?(): Inspection | null
  /** Picks a building or home by its id, or lets go (null), as a tap would. */
  select?(id: number | null): void
  /** Shows a newer save of the same town, keeping where the camera looks. */
  setSave(save: string): void
  setSpeed(speed: number): void
  /** Changes the weather drawn over the town (null for none). */
  setWeather(weather: TownWeather | null): void
  /**
   * Frames the whole town (its buildings, homes and ruins, with their height) in the element, from
   * the usual angle. Until the visitor moves the camera, the town is framed again whenever the
   * element changes size.
   */
  overview(): void
  /** The town's shipments by water and air, as in `TownViewerOptions.journeys`. */
  setJourneys(journeys: ReadonlyArray<TrafficJourney>): void
  /** Plays a shipment's departure or arrival from a few seconds from now; false when it is not known or has no craft here. */
  replayJourney(id: string, part: "departure" | "arrival"): boolean
  /** Camera steps for the page's own controls (Inkline's toolbar is not shown). Drag, wheel and pinch also work. */
  zoomIn(): void
  zoomOut(): void
  /** Zooms about the middle of the view by a factor (within the limits in `camera()`). */
  zoomBy(factor: number): void
  /** Turns the view a quarter: 1 clockwise, -1 the other way. */
  turn(direction: 1 | -1): void
  /** The camera now: zoom and its limits. */
  camera(): TownCamera
  /** Diagnostic, for rendered acceptance tests: centres the view on a cell at a zoom (the camera counts as moved). */
  look?(x: number, y: number, zoom?: number): void
  /** Diagnostic, for rendered acceptance tests: the traffic now (each bascule leaf's angle, the lorries and the craft). */
  traffic?(): ReturnType<Traffic["probe"]> | null
  /** The campaign's scenes drawn now (`events.ts`), for diagnostics. */
  gatherings?(): ReturnType<Gatherings["probe"]> | null
  /** 施工: a tool in hand for the map's gestures (null: back to looking); what they make goes to `onEdit`. */
  setTool?(tool: TownTool | null): void
  /** 施工: the kinds a player may build, with their size, cost and what unlocks them (locked: the town lacks the people yet). */
  palette?(): ReadonlyArray<TownPaletteKind>
  /** The town's trade line now (贸易): its tax rates, the reserve it keeps, what it sells and what it buys. */
  trade?(): TownTradeLine | null
  /** Orders sent and not yet answered: drawn as ghosts where they will stand. */
  setPending?(orders: ReadonlyArray<Edit>): void
  /**
   * A picture of the town (for a private download, or the dashboard card). `frame`: "camera" (default)
   * as the visitor sees it now; "overview" as the whole-town framing, whatever the camera, which
   * is then put back where it was.
   */
  picture(width: number, height: number, type?: "image/jpeg" | "image/png", quality?: number, frame?: "camera" | "overview"): Promise<Blob>
  destroy(): void
}

interface SaveFile {
  readonly agEnvironment?: import("./environment.ts").EnvironmentState
  readonly agDevelopment?: { readonly points: number; readonly waterworks: number; readonly power: number; readonly industry: number; readonly protection: number; readonly commitment?: number }
  /** The districts (片区) past the core, from AG's engine (`metro.ts`, ag-town-18 on). */
  readonly agMetro?: { readonly list?: ReadonlyArray<DistrictPlace> }
  /** The land the town stands on, from AG's engine (`geography.ts`, ag-town-19 on). */
  readonly agGeography?: Geography
  /** The land drawn into the town: its plan, cell by cell, and its terminals (`landplan.ts`, ag-town-19 on). */
  readonly agLand?: LandPlan
  /** Who runs what (`commands.ts`, ag-town-20 on): the policy line the player chose, and what they hold. */
  readonly agControl?: { readonly policy?: PolicyId; readonly marks?: ReadonlyArray<{ readonly x: number; readonly y: number; readonly what: "built" | "paused" }> }
  /** The campaign over the town (`events.ts`, ag-town-21 on): today's events, the 牛棚, what a campaign stopped. */
  readonly agIdeology?: unknown
  readonly format: string
  readonly version: number
  readonly world: { readonly entities: ReadonlyArray<{ readonly components: Record<string, unknown> }> }
}

const readSave = (text: string): SaveFile => {
  const file = JSON.parse(text) as SaveFile
  if (file.format !== SAVE_FORMAT || file.version !== SAVE_VERSION || !file.world) throw new Error(`Not a town this viewer can show (version ${String(file.version)})`)
  return file
}

/**
 * The town's outline: the corners of the cells its buildings, homes, ruins, parks, fields and roads
 * cover (at least the town hall's), and the middle of their bounds.
 */
const outlineOf = (file: SaveFile) => {
  const corners = new Map<string, readonly [number, number]>()
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const e of file.world.entities) {
    const c = e.components
    if (c["Town/Building"] === undefined && c["Town/House"] === undefined && c["Town/Ruin"] === undefined && c["Town/Park"] === undefined && c["Town/Field"] === undefined && c["Town/Road"] === undefined) continue
    const tile = c["Town/Tile"] as { x: number; y: number; size?: number } | undefined
    if (!tile) continue
    const size = Math.max(1, tile.size ?? 1)
    for (const [x, y] of [[tile.x, tile.y], [tile.x + size, tile.y], [tile.x, tile.y + size], [tile.x + size, tile.y + size]] as const) corners.set(`${x},${y}`, [x, y])
    minX = Math.min(minX, tile.x)
    minY = Math.min(minY, tile.y)
    maxX = Math.max(maxX, tile.x + size)
    maxY = Math.max(maxY, tile.y + size)
  }
  if (!Number.isFinite(minX)) return { corners: [[28, 28], [36, 28], [28, 36], [36, 36]] as ReadonlyArray<readonly [number, number]>, x: 32, y: 32 }
  // AG: the districts are part of the town: the whole-town view frames them too, where the land put them.
  for (const r of layoutOf(file).rects) {
    if (!r) continue
    for (const [x, y] of [[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1]] as const) corners.set(`${x},${y}`, [x, y])
    minX = Math.min(minX, r.x0)
    minY = Math.min(minY, r.y0)
    maxX = Math.max(maxX, r.x1)
    maxY = Math.max(maxY, r.y1)
  }
  return { corners: [...corners.values()], x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
}

/** The cells a town's outline reaches, and at least the island: where the camera's centre may go. */
const boundsOf = (corners: ReadonlyArray<readonly [number, number]>) => {
  let x0 = 0, y0 = 0, x1 = GRID, y1 = GRID
  for (const [x, y] of corners) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
    }
  }
  return { x0, y0, x1, y1 }
}

/** The land a save stands on, for the drawing: its kind and the sides its sea and river lie on. */
const landLook = (file: SaveFile): TerrainLook => {
  const seed = ((file.world as { resources?: Record<string, unknown> }).resources?.["Town/Charter"] as { seed?: number } | undefined)?.seed ?? 0
  const g = file.agGeography ?? geographyOf(null, seed)
  return { kind: g.kind, seaSides: g.facts.seaSides ?? 0, riverSides: g.facts.riverSides ?? 0, seed: seed >>> 0 }
}

interface ViewLayout {
  /** The land layer's input (`terrain.ts`). */
  readonly art: LandArt
  /** Each district's plot, where the land had room for it (null where none was found). */
  readonly rects: ReadonlyArray<Rect | null>
  readonly layout: Layout
  readonly plan: LandPlan | null
  /** The vessel's berth and its planned ways (`landlayout.ts`), when the town has a water terminal. */
  readonly side: ReturnType<typeof watersideOf>
  /** The bridges as one raised network, its opening spans where a low deck crosses the vessel's way (`bridges.ts`). */
  readonly bridges: BridgeNetwork
}

/** How high a craft stands above the water (height units, a margin added): what a bridge must clear or open for. */
const AIR_DRAFT = { jetty: 7.6, wharf: 23.8, port: 47 } as const

/** Every cell a hull covers on any of its planned poses. */
const wayOf = (side: NonNullable<ReturnType<typeof watersideOf>>) => {
  const way = new Set<number>()
  for (const m of side.manoeuvres) for (const p of [...m.departure, ...m.arrival]) {
    const ax = Math.cos(p.heading), ay = Math.sin(p.heading)
    for (let s = -side.hull.length / 2; s <= side.hull.length / 2 + 1e-9; s += 0.25)
      for (const o of [-side.hull.beam / 2, 0, side.hull.beam / 2]) way.add(Math.floor(p.y + ay * s + ax * o) * 4096 + Math.floor(p.x + ax * s - ay * o))
  }
  return (x: number, y: number) => way.has(y * 4096 + x)
}
const layouts = new WeakMap<SaveFile, ViewLayout>()

/** The town on its land (`landlayout.ts`): the plan's code at any cell, the districts on it, and the streets that join them. */
const layoutOf = (file: SaveFile): ViewLayout => {
  const known = layouts.get(file)
  if (known) return known
  const resources = (file.world as { resources?: Record<string, unknown> }).resources ?? {}
  const seed = ((resources["Town/Charter"] as { seed?: number } | undefined)?.seed ?? 0) >>> 0
  const mask = (resources["Town/Land"] as { mask?: string } | undefined)?.mask ?? ""
  const raw = file.agLand
  const plan = raw && raw.version === 1 && typeof raw.cells === "string" && raw.cells.length === GRID * GRID && typeof raw.base === "string" ? raw : null
  let hall: readonly [number, number] = [GRID / 2, GRID / 2]
  for (const e of file.world.entities) if (e.components["Town/TownHall"] !== undefined) {
    const t = e.components["Town/Tile"] as { x: number; y: number; size?: number } | undefined
    if (t) hall = [t.x + (t.size ?? 3) / 2, t.y + (t.size ?? 3) / 2]
  }
  const features = plan?.features ?? featuresFor(file.agGeography ?? geographyOf(null, seed), seed, hall)
  const layout = layoutLand({ plan, mask, features, entities: file.world.entities, quarters: districtsOf(file) })
  const water = plan?.terminals.water, air = plan?.terminals.air
  // A street the town's network reaches, with nothing built on it: where a bridge may ramp or land.
  const street = (x: number, y: number) => layout.road(x, y) && !(x >= 0 && y >= 0 && x < GRID && y < GRID && layout.built(x, y) && !layout.road(x, y))
  const side = watersideOf(plan, layout)
  const spans: Array<{ x: number; y: number }> = []
  for (let y = layout.extent.y0; y < layout.extent.y1; y++) for (let x = layout.extent.x0; x < layout.extent.x1; x++) if (layout.at(x, y) === "=") spans.push({ x, y })
  const bridges = bridgeNetwork(spans, street, side && side.manoeuvres.length ? wayOf(side) : () => false, water ? AIR_DRAFT[water.kind] : AIR_DRAFT.wharf)
  const view: ViewLayout = {
    rects: layout.rects, layout, plan, side, bridges,
    art: {
      at: layout.at, core: layout.core, built: layout.built, extent: layout.extent, seed, grain: features.grain,
      rise: (x, y) => riseAt(features, x, y),
      street, bridges,
      water: water ? { kind: water.kind, on: water.on, quay: water.quay, ...(water.breakwater ? { breakwater: water.breakwater } : {}) } : null,
      air: air ? { kind: air.kind, from: air.from, to: air.to, width: air.width, apron: air.apron, aircraft: air.aircraft } : null
    }
  }
  layouts.set(file, view)
  return view
}

/**
 * The bridges a save's land has, for the ground layer (their spans drawn as water under the deck) and the
 * walkers (who climb the approach and cross on the deck): set before the town is drawn.
 */
const setBridges = (view: ViewLayout) => {
  const net = view.bridges
  bridgeHints.cells = new Set(net.cells.filter((c) => c.kind === "span" && view.layout.core(c.x, c.y)).map((c) => c.y * GRID + c.x))
  bridgeHints.deck = (x, y) => net.height(x, y)
}

/** Kinds a crowd gathers before the hall for. */
const AT_HALL: ReadonlySet<DayEvent["kind"]> = new Set(["rally", "seizure", "fourOlds", "team"])
const COLUMN_OF: Partial<Record<DayEvent["kind"], ColumnKind>> = { parade: "march", exchange: "visitors", sentDown: "youth", team: "team" }
const hashOf = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0 }

/**
 * The campaign's scenes for a save (`events.ts`), where they happen: a crowd before the hall (a rally, a seizure, a
 * 破四旧 or a team come), a struggle session's stage with its crowd, a poster board, a barricade where factions
 * clashed, members at the terraces; columns marching along the town's roads; and the 牛棚 while anyone is held.
 */
const scenesOf = (file: SaveFile): ScenePlan => {
  const ideology: Ideology | null = ideologyOf(file.agIdeology)
  if (!ideology) return { blocks: [], columns: [] }
  const today = ideology.today
  const held = ideology.detained.reduce((n, x) => n + x.count, 0)
  if (!today.length && !held) return { blocks: [], columns: [] }
  const L = layoutOf(file).layout
  const [hx, hy] = L.hall
  const homes = file.world.entities.filter((e) => e.components["Town/House"] !== undefined).length
  const perBlock = Math.max(8, Math.min(14, 6 + Math.round(homes / 12)))
  const taken = new Set<number>()
  for (const e of file.world.entities) {
    const t = e.components["Town/Tile"] as { x: number; y: number; size?: number } | undefined
    if (t) for (let dy = 0; dy < (t.size ?? 1); dy++) for (let dx = 0; dx < (t.size ?? 1); dx++) taken.add((t.y + dy) * GRID + t.x + dx)
  }
  const used = new Set<number>()
  const distance = (x: number, y: number, to: readonly [number, number] = [hx, hy]) => Math.hypot(x + 0.5 - to[0], y + 0.5 - to[1])
  const facing = (x: number, y: number, to: readonly [number, number]) => Math.atan2(to[1] - (y + 0.5), to[0] - (x + 0.5))
  // Road cells near the hall, and open ground near it (nothing on it), nearest first.
  const ring: Array<[number, number]> = [], open: Array<[number, number]> = []
  for (let y = Math.floor(hy) - 9; y <= Math.floor(hy) + 9; y++) for (let x = Math.floor(hx) - 9; x <= Math.floor(hx) + 9; x++) {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue
    if (L.road(x, y) && distance(x, y) <= 6.5) ring.push([x, y])
    else if (L.core(x, y) && L.at(x, y) === "." && !taken.has(y * GRID + x) && !L.road(x, y) && distance(x, y) >= 2) open.push([x, y])
  }
  ring.sort((a, b) => distance(...a) - distance(...b) || a[1] - b[1] || a[0] - b[0])
  open.sort((a, b) => distance(...a) - distance(...b) || a[1] - b[1] || a[0] - b[0])
  const pick = (list: ReadonlyArray<[number, number]>, near: readonly [number, number], min = 0) => {
    const c = [...list].filter(([x, y]) => !used.has(y * GRID + x) && distance(x, y) >= min).sort((a, b) => distance(a[0], a[1], near) - distance(b[0], b[1], near))[0]
    if (c) used.add(c[1] * GRID + c[0])
    return c ?? null
  }
  const blocks: Array<SceneBlock> = [], columns: Array<SceneColumn> = []
  /** Crowd blocks on the road cells nearest a place, each turned to it. */
  const crowd = (count: number, to: readonly [number, number], seed: number, mood: "chant" | "watch" = "chant") => {
    for (let i = 0; i < count; i++) {
      const c = pick(ring, to)
      if (!c) return
      blocks.push({ asset: crowdAsset(perBlock, seed + i, mood), x: c[0] + 0.5, y: c[1] + 0.5, heading: facing(c[0], c[1], to) })
    }
  }
  const crowds = Math.max(2, Math.min(5, 1 + Math.round(homes / 30)))
  // The roads from the hall outward (a breadth-first walk), for the columns.
  const from = new Map<number, number>(), depth = new Map<number, number>()
  const queue: Array<number> = []
  for (const [x, y] of ring) if (distance(x, y) <= 4.5) { const k = y * GRID + x; from.set(k, -1); depth.set(k, 0); queue.push(k) }
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h]!, x = k % GRID, y = Math.floor(k / GRID)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy, n = ny * GRID + nx
      if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID || from.has(n) || !L.road(nx, ny)) continue
      from.set(n, k); depth.set(n, depth.get(k)! + 1); queue.push(n)
    }
  }
  /** A way along the roads from a cell some way out to the hall (cell centres), chosen by `seed`. */
  const wayIn = (lo: number, hi: number, seed: number): Array<readonly [number, number]> => {
    const far = queue.filter((k) => depth.get(k)! >= lo && depth.get(k)! <= hi)
    const choices = far.length ? far : queue.filter((k) => depth.get(k)! >= Math.min(lo, Math.max(...depth.values())))
    if (!choices.length) return []
    let k = choices[seed % choices.length]!
    const out: Array<readonly [number, number]> = []
    while (k !== -1 && k !== undefined) { out.push([(k % GRID) + 0.5, Math.floor(k / GRID) + 0.5]); k = from.get(k)! }
    return out
  }
  const march = (kind: ColumnKind, pairs: number, route: ReadonlyArray<readonly [number, number]>, seed: number) => {
    if (route.length < 3) return
    columns.push({ frames: [columnAsset(kind, pairs, 0, seed), columnAsset(kind, pairs, 1, seed)], route, speed: 0.12, offset: (seed % 97) * 1.7, rest: 25 })
  }

  for (const e of today) {
    const seed = hashOf(e.id)
    const column = COLUMN_OF[e.kind]
    if (column) {
      const route = wayIn(10, 24, seed)
      march(column, column === "march" ? 6 + (seed % 5) : 4 + (seed % 3), column === "youth" ? [...route].reverse() : route, seed)
    }
    if (e.pending) { crowd(2, [hx, hy], seed); continue }
    if (AT_HALL.has(e.kind)) crowd(e.kind === "seizure" ? crowds + 1 : e.kind === "team" ? 1 : crowds, [hx, hy], seed)
    if (e.kind === "struggle" && e.outcomes) {
      const spot = pick(open, [hx, hy])
      if (spot) {
        const at: readonly [number, number] = [spot[0] + 0.5, spot[1] + 0.5]
        const near = ring.filter(([x, y]) => !used.has(y * GRID + x)).sort((a, b) => distance(a[0], a[1], at) - distance(b[0], b[1], at))[0]
        const heading = near ? facing(spot[0], spot[1], [near[0] + 0.5, near[1] + 0.5]) : facing(spot[0], spot[1], [hx, hy])
        blocks.push({ asset: stageAsset(seed), x: at[0], y: at[1], heading })
        blocks.push({ asset: stagePeopleAsset(e.roles?.length ?? 1, seed), x: at[0], y: at[1], heading, z: 4 })
        crowd(crowds, at, seed)
      }
    }
    if (e.kind === "posters") {
      const spot = pick(open, [hx, hy])
      if (spot) {
        blocks.push({ asset: postersAsset(seed), x: spot[0] + 0.5, y: spot[1] + 0.5, heading: facing(spot[0], spot[1], [hx, hy]) + Math.PI })
        crowd(1, [spot[0] + 0.5, spot[1] + 0.5], seed, "watch")
      }
    }
    if (e.kind === "fighting") {
      const target: readonly [number, number] = e.at ? [e.at.x + 0.5, e.at.y + 0.5] : [hx, hy]
      const spot = pick([...open, ...ring], target)
      if (spot) blocks.push({ asset: barricadeAsset(seed), x: spot[0] + 0.5, y: spot[1] + 0.5, heading: facing(spot[0], spot[1], target) })
    }
    if (e.kind === "dazhai") {
      const fields = file.world.entities.map((x) => x.components).filter((c) => c["Town/Field"] !== undefined && c["Town/Tile"] !== undefined)
        .map((c) => c["Town/Tile"] as { x: number; y: number }).sort((a, b) => distance(a.x, a.y) - distance(b.x, b.y))
      const next = sequence(seed)
      for (const f of fields.slice(0, 12).filter(() => next() < 0.35).slice(0, 3)) blocks.push({ asset: terraceAsset(6, seed % 2, seed + f.x), x: f.x + 0.5, y: f.y + 0.5, heading: next() * Math.PI * 2 })
    }
  }
  // The 牛棚 while anyone is held: a little way from the hall.
  if (held > 0) {
    const spot = pick(open, [hx + 6, hy + 6], 4)
    if (spot) blocks.push({ asset: shedAsset(held, 7 + held), x: spot[0] + 0.5, y: spot[1] + 0.5, heading: facing(spot[0], spot[1], [hx, hy]) })
  }
  return { blocks: blocks.slice(0, 14), columns: columns.slice(0, 3) }
}

/** The traffic's water: the vessel bow-out at its berth, its planned manoeuvres (every pose afloat), and the lorries' road. */
const trafficWaterOf = (view: ViewLayout): TrafficWater | null => {
  const w = view.plan?.terminals.water
  const side = view.side
  if (!w || !side || !side.manoeuvres.length) return null
  const q = w.quay[Math.floor(w.quay.length / 2)]!
  const route = view.layout.routeToHall(q.x, q.y) ?? []
  const second = w.berths[1]
  // The opening spans over its way, lifted as it passes.
  const leaves = view.bridges.leaves.map((l) => ({ asset: leafAsset(view.bridges, l, w.kind === "port"), hinge: l.hinge, axis: l.axis, toward: l.toward, cells: l.cells, gates: l.gates }))
  return {
    kind: w.kind, on: w.on, berth: side.berth, vessel: side.hull, manoeuvres: side.manoeuvres, road: route.slice(0, 28),
    ...(second ? { second: { x: second.x, y: second.y, heading: side.berth.heading } } : {}),
    ...(leaves.length ? { leaves } : {})
  }
}

/** The traffic's air: its flights to and from any bearing (planned once a bearing), the stand, and the lorries' road. */
const trafficAirOf = (view: ViewLayout): TrafficAir | null => {
  const a = view.plan?.terminals.air
  if (!a) return null
  let road: Array<XY> = []
  for (let x = a.apron.x - 1; x <= a.apron.x + a.apron.w && !road.length; x++) for (const y of [a.apron.y - 1, a.apron.y + a.apron.h]) {
    const r = view.layout.routeToHall(x, y)
    if (r) { road = r.slice(0, 28); break }
  }
  for (let y = a.apron.y; y < a.apron.y + a.apron.h && !road.length; y++) for (const x of [a.apron.x - 1, a.apron.x + a.apron.w]) {
    const r = view.layout.routeToHall(x, y)
    if (r) { road = r.slice(0, 28); break }
  }
  const runway = { kind: a.kind, from: a.from, to: a.to, width: a.width, apron: a.apron, aircraft: a.aircraft }
  const flights = new Map<number, ReturnType<typeof airManoeuvre>>()
  const flight = (bearing: number) => {
    const k = Math.round(bearing * 100) / 100
    let f = flights.get(k)
    if (!f) { f = airManoeuvre(runway, k); flights.set(k, f) }
    return f
  }
  return { kind: a.kind, flight, stand: flight(0).stand, road }
}

/**
 * What a narrow (phone) frame shows first: the hall and the land's works by it, its bridges and its quay,
 * so the waterfront is legible; the whole town is still one tap away (`overview`).
 */
const focusOf = (file: SaveFile) => {
  const view = layoutOf(file)
  const plan = view.plan
  if (!plan) return null
  const [hx, hy] = view.layout.hall
  const corners: Array<readonly [number, number]> = [[hx - 7, hy - 7], [hx + 7, hy - 7], [hx - 7, hy + 7], [hx + 7, hy + 7]]
  let extra = 0
  // The town's quay, however far out it lies (an outer berth too), and the vessel moored there: its whole hull and a
  // little water round it, all four corners, so it stays in frame whichever way it lies.
  const w = plan.terminals.water
  for (const q of w?.quay ?? []) { corners.push([q.x, q.y], [q.x + 1, q.y + 1]); extra++ }
  for (const b of w?.berths ?? []) {
    const reach = w!.vessel.length / 2 + 1.2
    corners.push([b.x - reach, b.y - reach], [b.x + reach, b.y - reach], [b.x - reach, b.y + reach], [b.x + reach, b.y + reach])
  }
  for (let k = 0; k < GRID * GRID; k++) if (plan.cells[k] === "=" && plan.base[k] === "1") {
    const x = k % GRID, y = Math.floor(k / GRID)
    if (Math.hypot(x - hx, y - hy) < 26) { corners.push([x, y], [x + 1, y + 1]); extra++ }
  }
  if (!extra) return null
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1])
  return { corners, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}

/** The island's open plots: land with nothing on it (no building, home, road, field, park, tree, rock or water). */
const openCells = (file: SaveFile): Array<{ x: number; y: number }> => {
  const mask = ((file.world as { resources?: Record<string, unknown> }).resources?.["Town/Land"] as { mask?: string } | undefined)?.mask ?? ""
  const taken = new Uint8Array(GRID * GRID)
  for (const e of file.world.entities) {
    const tile = e.components["Town/Tile"] as { x: number; y: number; size?: number } | undefined
    if (!tile) continue
    const size = Math.max(1, tile.size ?? 1)
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const x = tile.x + dx, y = tile.y + dy
      if (x >= 0 && y >= 0 && x < GRID && y < GRID) taken[y * GRID + x] = 1
    }
  }
  const out: Array<{ x: number; y: number }> = []
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (mask[y * GRID + x] === "1" && !taken[y * GRID + x]) out.push({ x, y })
  return out
}

/** The districts a save carries, checked: only well-formed quarters are drawn. */
const districtsOf = (file: SaveFile): ReadonlyArray<DistrictPlace> =>
  (file.agMetro?.list ?? []).filter((q) => q && typeof q.kind === "string" && Number.isInteger(q.ring) && q.ring >= 1 && q.ring <= 12 &&
    Number.isInteger(q.slot) && q.slot >= 0 && q.slot < 8 * q.ring && Number.isFinite(q.storeys) && q.storeys >= 1 && q.storeys <= 400).slice(0, 400)

/**
 * How tall the core's own models stand, in the scene's height units, so the fit leaves their roofs in view. The
 * districts and the land's works are measured as drawn (`skylineOf`): a tower or an arcology stands far taller.
 */
const ROOF_HEIGHT = 96
/** The skyline's grain, in cells: each column of a drawn model is kept at its highest point on a quarter-cell grid. */
const SKYLINE_GRAIN = 4

/**
 * The tops of a model's columns: for each quarter cell it stands on, its highest point (cells, cells, height units).
 * A column's lower points lie on screen between its top and its foot, and its foot is inside the outline's ground or
 * is itself a top (a work on open land past the built outline is drawn from the ground up), so these and the
 * outline's corners bound everything the town draws, at any turn.
 */
const skylineOf = (asset: { readonly faces: ReadonlyArray<{ readonly points: ReadonlyArray<readonly [number, number, number]> }> }): ReadonlyArray<readonly [number, number, number]> => {
  const top = new Map<number, number>()
  for (const f of asset.faces) for (const [u, v, z] of f.points) {
    const k = Math.round(u * SKYLINE_GRAIN) * 65536 + Math.round(v * SKYLINE_GRAIN)
    const was = top.get(k)
    if (was === undefined || z > was) top.set(k, z)
  }
  return [...top].map(([k, z]) => {
    const iu = Math.round(k / 65536), iv = k - iu * 65536
    return [iu / SKYLINE_GRAIN, iv / SKYLINE_GRAIN, z] as const
  })
}
/** The share of the element the framed town may fill. */
const FILL = 0.86
/** A frame narrower than this (CSS px: a phone's column) opens on the waterfront rather than the whole town. */
const NARROW_WIDTH = 560
/** The closest a fit comes: a small town is shown with its island around it, not blown up. */
const FIT_MAX_ZOOM = 1

/** Mounts a town into `mount` (an empty element the page sizes); resolves once it is running. */
export const mountTown = async (mount: HTMLElement, options: TownViewerOptions): Promise<TownViewer> => {
  checkNoEval()
  applyPalette({ ...(options.theme === "dark" ? darkPalette : {}), ...options.palette })
  // AG: the land the town stands on tints its ground, and a town inland stands on land, not open sea.
  const night = options.theme === "dark"
  const tintLand = (look: TerrainLook) => {
    const tint = KIND_TINT[look.kind]
    const tones = modelPalette as Record<string, number>
    tones.land = mixColour(tones.land!, night ? mixTone(tint, 0.38) : tint, night ? 0.4 : 0.42)
    // Inland, the ground runs on past what is drawn: no edge where the land layer stops.
    if (look.kind !== "coast") tones.sea = tones.land!
  }
  const words: WordsValue = { current: await loadWords(options.locale ?? "zh") }
  let file = readSave(options.save)
  tintLand(landLook(file))
  let settledWorld = structuredClone(file.world) as unknown as WorldData
  let shownWeather = options.weather ?? null
  // A mutable service shell keeps the browser's crop timing aligned with the saved engine rules.
  // AG: the same land rules as the engine runs (`geography.ts`), so the town lives on screen as it does on the server.
  const landRules = () => {
    const seed = ((file.world as { resources?: Record<string, unknown> }).resources?.["Town/Charter"] as { seed?: number } | undefined)?.seed ?? 0
    // AG: and the same ideology (`events.ts`): a tense town is less content and less orderly, 大寨 land ripens sooner.
    const land = withIdeology(geographyPatches(file.agGeography ?? geographyOf(null, seed), file.agLand?.terminals?.water?.kind ?? "none"), ideologyOf(file.agIdeology))
    const pace = { field: land.find((p) => p.path === "grown.field")!.value as number, tree: land.find((p) => p.path === "grown.tree")!.value as number }
    return fedRules([...land, ...weatherPatches(shownWeather, file.agDevelopment?.protection ?? 0, pace)])
  }
  const simulationRules = structuredClone(landRules())
  const updateWeatherRules = () => Object.assign(simulationRules, landRules())
  waterHints(file)
  const interaction = blankInteraction()
  interaction.speed = Math.max(0, Math.min(4, Math.round(options.speed ?? (prefersLessMotion() ? 0 : 1))))
  const shown = blankShown()
  const edits = editQueue()
  // AG: the town on screen is the server's. With a tool in hand (施工) the gestures' edits are the player's orders, sent
  // to the page and never applied here; otherwise they are dropped before the town steps (watch-only).
  const outbox = {
    push: (...queued: ReadonlyArray<Edit>) => {
      if (interaction.tool === "select" || !options.onEdit) { edits.push(...queued); return }
      for (const e of queued) if (ORDERS.has(e.type)) options.onEdit(e)
    }
  }
  /** Orders waiting for the server, drawn as ghosts. */
  let pending: { ghosts: Array<{ what: KindId | "home"; cell: { x: number; y: number } }>; roads: Array<{ x: number; y: number }> } = { ghosts: [], roads: [] }
  let pointerWas = ""
  // Keep the renderer's tested capability probe and WebGL fallback, including the glyph pass.
  const stage = await GameScene.create(mount)
  // The town as pixel art (see the renderer's `pixel-art.ts`), and AG's glitch on a saved change, on the stage only while it tears.
  stage.maxZoom = MAX_ZOOM
  stage.setPixelSize(PIXEL)
  const glitch = revealGlitch()
  stage.app.stage.filterArea = stage.app.screen
  // The canvas fills the element whatever the page's stylesheet says, so the framing is the element's.
  Object.assign(stage.canvas.style, { display: "block", width: "100%", height: "100%" })
  const input: MapInput = new MapInput(stage, interaction, shown, {
    camera: words.current.page.camera,
    tapAgain: () => {},
    // The keyboard is the map's only while the pointer is over it and nothing editable has focus.
    blocked: () => {
      const active = document.activeElement
      const typing = active instanceof HTMLElement && (active.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName))
      return typing || !mount.matches(":hover")
    }
  })
  // Inkline's own camera toolbar is made for its page; AG's page draws its own (see zoomIn, zoomOut, turn, overview).
  input.controls.remove()
  const clock = { deltaSeconds: step.dt, elapsed: 0 }
  const buildingNodes = stage.registry<BuildingView>(),
    houseNodes = stage.registry<HouseView>(),
    walkerNodes = stage.registry<WalkerView>(),
    treeNodes = stage.registry<TreeView>(),
    rockNodes = stage.registry<RockView>(),
    fieldNodes = stage.registry<FieldView>(),
    ruinNodes = stage.registry<RuinView>()
  const made = Game.Runtime.make({
    services: Game.Runtime.services(
      Game.Runtime.service(Interaction, interaction),
      Game.Runtime.service(Shown, shown),
      Game.Runtime.service(Outbox, outbox),
      Game.Runtime.service(Words, words),
      Game.Runtime.service(Edits, edits),
      Game.Runtime.service(Rules, simulationRules),
      Game.Runtime.service(Clock, clock),
      Game.Runtime.service(StageService, stage),
      Game.Runtime.service(BuildingNodes, buildingNodes),
      Game.Runtime.service(HouseNodes, houseNodes),
      Game.Runtime.service(WalkerNodes, walkerNodes),
      Game.Runtime.service(TreeNodes, treeNodes),
      Game.Runtime.service(RockNodes, rockNodes),
      Game.Runtime.service(FieldNodes, fieldNodes),
      Game.Runtime.service(RuinNodes, ruinNodes)
    ),
    resources: blankResources(),
    saves
  })
  if (!made.ok) throw new Error(`The town could not start: ${JSON.stringify(made.error)}`)
  const runtime = made.value

  let presentationDirty = true
  let plan = planLand(file)
  /** The works' reported states, by kind (see `setSiteLooks`). */
  let workLooks: Partial<Record<LandmarkKind, SiteLook>> = {}
  /** The tops of the drawn districts and works (`skylineOf`), for the whole-town view. */
  let skyline: ReadonlyArray<readonly [number, number, number]> = []
  const drawWorks = () => {
    const placed = plan.placed.map((p) => ({ ...p, look: workLooks[p.kind as LandmarkKind] ?? null }))
    // AG: the districts past the core are drawn with the planned works, as one model.
    const quarters = districtsOf(file)
    const seed = ((file.world as { resources?: Record<string, unknown> }).resources?.["Town/Charter"] as { seed?: number } | undefined)?.seed ?? 0
    // AG: land is drawn into the town; retain the handed9bb skyline contract for works and districts.
    const look = landLook(file)
    const layout = layoutOf(file)
    setBridges(layout)
    const key = JSON.stringify([plan.placed, townHints.development, placed.map((p) => lookKey(p.look)), quarters, look, file.agLand?.cells ?? "", file.agLand?.terminals ?? null])
    let near: ReturnType<typeof landArtAssets>["near"] | null = null
    stage.setLandmarks(key, () => {
      const art = landArtAssets(layout.art)
      near = art.near
      const built = [landmarksAsset(placed), ...(quarters.length ? [districtsAsset(quarters, seed, layout.rects, layout.layout.hall)] : [])]
      skyline = skylineOf({ faces: built.flatMap((a) => a.faces) })
      const parts = [built[0]!, art.ground, ...built.slice(1)]
      return { ...parts[0]!, faces: parts.flatMap((a) => a.faces), strokes: parts.flatMap((a) => a.strokes) }
    })
    // AG: the land's close detail (trees, furrows, reeds), drawn only while near enough to read (`scene.ts`).
    stage.setCloseDetail(key, () => near ?? landArtAssets(layout.art).near)
  }
  /** An inspection with what the player holds of it (built or paused by them), from the save's control. */
  const held = (reading: Inspection | null): Inspection | null => {
    if (!reading || (reading.type !== "building" && reading.type !== "home")) return reading
    const mark = (file.agControl?.marks ?? []).filter((m) => m.x === reading.cell.x && m.y === reading.cell.y)
    const what: "built" | "paused" | undefined = mark.some((m) => m.what === "paused") ? "paused" : mark.some((m) => m.what === "built") ? "built" : undefined
    // AG: a site a campaign stopped (`events.ts`): why, and the day it reopens.
    const stop = reading.type === "building" ? ideologyOf(file.agIdeology)?.stopped.find((q) => q.x === reading.cell.x && q.y === reading.cell.y) : undefined
    const out: Inspection = what ? { ...reading, held: what } : reading
    return stop && out.type === "building" ? { ...out, campaign: { why: stop.why, until: stop.until } } : out
  }
  const show = (next: SaveFile) => {
    presentationDirty = true
    for (const registry of [buildingNodes, houseNodes, walkerNodes, treeNodes, rockNodes, fieldNodes, ruinNodes]) registry.clear()
    stage.resetPresentation()
    const restored = runtime.restore(next.world)
    if (!restored.ok) throw new Error(`The town could not be shown: ${restored.error._tag}`)
    interaction.founding = false
    // The policy line's works on open land, for this save's development.
    plan = planLand(next)
    siteLooks.clear()
    for (const s of next.agEnvironment?.sites ?? []) siteLooks.set(s.entity, {
      state: s.stopped ? "stopped" : "working", water: s.water / s.capacity,
      wet: s.wet, snow: s.snow, pumping: s.pumping
    })
    drawWorks()
    makeTraffic(next)
    makeGatherings(next)
  }
  // AG: the campaign's scenes, where today's events happen (`events.ts`).
  let gatherings: Gatherings | null = null
  function makeGatherings(next: SaveFile) {
    gatherings?.dispose()
    gatherings = null
    const plan = scenesOf(next)
    if (!plan.blocks.length && !plan.columns.length) return
    const view = layoutOf(next)
    gatherings = new Gatherings(plan, (x, y) => view.bridges.height(x, y))
    stage.world.root.addChild(gatherings.group)
    gatherings.update(Date.now(), false)
  }
  // AG: the town's 水陆空 in motion: craft at its quay and airfield, playing its shipments (`traffic.ts`).
  let traffic: Traffic | null = null
  let journeys: ReadonlyArray<TrafficJourney> = options.journeys ?? []
  function makeTraffic(next: SaveFile) {
    traffic?.dispose()
    traffic = null
    bridgeHints.hold = () => null
    const view = layoutOf(next)
    const water = trafficWaterOf(view), air = trafficAirOf(view)
    if (!water && !air) return
    traffic = new Traffic(water, air, (x, y) => view.bridges.height(x, y))
    // Road users keep off an opening span while it is lifted.
    traffic.bindHints(bridgeHints)
    traffic.setJourneys(journeys)
    stage.world.root.addChild(traffic.group)
    traffic.update(Date.now())
  }
  type View = ReturnType<typeof stage.view>
  /** The view of the last fit and the element's size then; whether the visitor has moved the camera since. */
  let framed: View | null = null
  let framedSize = { width: 0, height: 0 }
  let moved = false
  const sameView = (a: View, b: View) =>
    Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.zoom - b.zoom) < 1e-6 && Math.abs(a.heading - b.heading) < 1e-6 && Math.abs(a.elevation - b.elevation) < 1e-6
  /**
   * The screen box around the town as the camera sees it now: its outline, ground to the core's roofs, and the tops of
   * what stands taller (`skyline`). The camera is orthographic, so a point's place on screen is an affine map of its
   * cells and height: read from the scene's own projection at four points, then applied to the thousands of tops.
   */
  const outlineBox = (corners: ReadonlyArray<readonly [number, number]>, withSkyline = true) => {
    const o = stage.project(0, 0, 0), ex = stage.project(1, 0, 0), ey = stage.project(0, 1, 0), ez = stage.project(0, 0, 1)
    const ax = [ex.x - o.x, ey.x - o.x, ez.x - o.x], ay = [ex.y - o.y, ey.y - o.y, ez.y - o.y]
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    const at = (x: number, y: number, z: number) => {
      const sx = o.x + ax[0]! * x + ax[1]! * y + ax[2]! * z, sy = o.y + ay[0]! * x + ay[1]! * y + ay[2]! * z
      if (sx < left) left = sx
      if (sx > right) right = sx
      if (sy < top) top = sy
      if (sy > bottom) bottom = sy
    }
    for (const [x, y] of corners) { at(x, y, 0); at(x, y, ROOF_HEIGHT) }
    if (withSkyline) for (const [x, y, z] of skyline) at(x, y, z)
    return { left, right, top, bottom }
  }
  /**
   * Frames the town: its outline (the cells it covers, with their roofs) centred and zoomed to fill
   * the element in both directions (whichever binds), measured through the scene's own projection
   * at the element's laid-out size, so it holds for any size and turn; never closer than 1×, so a
   * small town keeps its island around it. The least zoom goes down to the fit when a small element
   * needs it, so zooming out always gets back to the whole town. Says whether it could (an element
   * without a size cannot be framed yet).
   */
  const overview = (whole = false): boolean => {
    const rect0 = stage.canvas.getBoundingClientRect()
    // A narrow (phone) or tall frame shows the hall and its waterfront first, so the bridges and the vessel read; the
    // whole town stays one tap away (`overview(true)`, the page's Overview).
    const narrow = rect0.width < NARROW_WIDTH || rect0.height > rect0.width * 1.25
    const focus = !whole && narrow ? focusOf(file) : null
    const town = outlineOf(file)
    const outline = focus ?? town
    // AG: the camera's centre may go wherever the town reaches (its districts can lie far past the core, all on one side
    // of a coast); the scene keeps it to these bounds, the island alone otherwise.
    stage.viewBounds = boundsOf(town.corners)
    const view = { x: outline.x, y: outline.y, heading: Math.PI / 4, elevation: Math.PI / 6 }
    const rect = stage.canvas.getBoundingClientRect()
    if (rect.width < 8 || rect.height < 8) return false
    // The scene takes the element's size now: its own observer may not have run yet, and a fit
    // measured through the old size would be one layout behind.
    stage.resize()
    stage.minZoom = FLOOR_ZOOM
    stage.setView({ ...view, zoom: 1 })
    // The whole town is measured to its drawn skyline; a phone's first view of the hall and its waterfront to its roofs.
    const box = outlineBox(outline.corners, !focus)
    // Framing the waterfront on a phone, the sides may crop a little so the bridges and quay read large.
    const across = focus ? 0.98 : FILL
    const zoom = Math.max(FLOOR_ZOOM, Math.min(FIT_MAX_ZOOM, (across * rect.width) / Math.max(1, box.right - box.left), (FILL * rect.height) / Math.max(1, box.bottom - box.top)))
    stage.setView({ ...view, zoom })
    // The outline's own middle to the element's middle (an L-shaped town is not centred on its bounds).
    const fitted = outlineBox(outline.corners, !focus)
    stage.pan(rect.left + rect.width / 2 - (fitted.left + fitted.right) / 2, rect.top + rect.height / 2 - (fitted.top + fitted.bottom) / 2)
    const framing = stage.view()
    // Zooming out reaches the whole town (all of it, whatever the first view framed) at any of the four turns: a turn
    // pivots on the framed middle, so each turn's reach is measured from that point (its farthest side).
    let least = zoom
    for (const turn of [0, 1, 2, 3]) {
      stage.setView({ ...framing, heading: framing.heading + (turn * Math.PI) / 2, zoom: 1 })
      const box = outlineBox(town.corners), pivot = stage.project(framing.x, framing.y, 0)
      least = Math.min(least, (FILL * rect.width) / 2 / Math.max(1, pivot.x - box.left, box.right - pivot.x), (FILL * rect.height) / 2 / Math.max(1, pivot.y - box.top, box.bottom - pivot.y))
    }
    stage.minZoom = Math.min(MIN_ZOOM, Math.max(FLOOR_ZOOM, least))
    stage.setView(framing)
    framed = stage.view()
    framedSize = { width: mount.clientWidth, height: mount.clientHeight }
    moved = false
    return true
  }
  /**
   * Keeps the town framed until the visitor moves the camera: framed as soon as the element has a
   * size (a page may size it only once its data arrives), and again whenever that size changes (the
   * layout settling, a column growing, a phone turning).
   */
  const follow = () => {
    if (moved) return
    if (framed && !sameView(stage.view(), framed)) {
      moved = true
      return
    }
    if (framed === null || mount.clientWidth !== framedSize.width || mount.clientHeight !== framedSize.height) overview()
  }
  show(file)
  overview()
  const resized = new ResizeObserver(follow)
  resized.observe(mount)
  const sky = weatherLayer(mount, options.theme === "dark")
  sky.set(options.weather ?? null)

  /** Quantities come from the server save; local walkers, weather and production are animation. */
  const world = (): WorldData => ({ ...settledWorld, ...(file.agEnvironment ? { environment: file.agEnvironment } : {}) })
  /** The pick the page was last told of, and when it was last read again. */
  let told: number | null = null
  let readAt = 0
  const INSPECT_EVERY = 2
  const tell = () => {
    const picked = interaction.selected
    const reading = picked === null ? null : held(inspect(world(), picked))
    told = picked
    readAt = clock.elapsed
    options.onInspect?.(reading)
  }

  let ready = false
  let stopped = false
  let reported = { zoom: Number.NaN, minZoom: Number.NaN }
  const camera = (): TownCamera => ({ zoom: stage.view().zoom, minZoom: stage.minZoom, maxZoom: MAX_ZOOM })
  const loop = FixedLoop.start({
    source: FixedLoop.source((onTick) => stage.subscribe(onTick)),
    step,
    maxFrameSeconds: 0.25,
    // Saved growth is authoritative. Cosmetic browser life must never replay a backlog at the
    // expense of camera/input responsiveness on a large town or a slower device.
    maxStepsPerFrame: 1,
    update: () => {
      // Watch-only: whatever the visitor's gestures queued is dropped before the town steps.
      edits.snapshot()
      // A term that runs out is stood again, as AG's engine does.
      if (shown.town.stats !== null && shown.town.stats.fate.state === "over") edits.push({ type: "nextTerm" })
      for (let i = 0; i < interaction.speed; i++) {
        const stepped = runtime.tick(simulate)
        if (!stepped.ok) return stepped
      }
      return Result.success(undefined)
    },
    render: ({ elapsedSeconds }) => {
      input.frame(elapsedSeconds)
      // A tap is read by the view even while the town is paused; in 施工 the ghost follows the pointer.
      if (interaction.gestures.length > 0) presentationDirty = true
      const pointerIs = interaction.tool === "select" ? "" : `${interaction.pointer?.x},${interaction.pointer?.y},${interaction.dragFrom?.x},${interaction.dragFrom?.y}`
      if (pointerIs !== pointerWas) { pointerWas = pointerIs; presentationDirty = true }
      stage.presentationPaused = interaction.speed === 0
      // The craft keep real time, whether the town runs or not.
      if (traffic?.update(Date.now())) stage.invalidate()
      // The campaign's columns march while the town runs.
      if (gatherings?.update(Date.now(), interaction.speed > 0)) stage.invalidate()
      if (interaction.speed > 0 || presentationDirty) {
        clock.deltaSeconds = interaction.speed > 0 ? elapsedSeconds : 0
        clock.elapsed += clock.deltaSeconds
        stage.animationTime = clock.elapsed
        const viewed = runtime.tick(project)
        if (!viewed.ok) throw new Error(`The town view stopped: ${JSON.stringify(viewed.error)}`)
        // AG: orders sent and not yet built stand as ghosts on their cells.
        if (pending.ghosts.length || pending.roads.length) {
          shown.scene.preview.ghosts.push(...pending.ghosts)
          shown.scene.preview.roads.push(...pending.roads)
        }
        const drawn = runtime.tick(draw)
        if (!drawn.ok) throw new Error(`The town view stopped: ${JSON.stringify(drawn.error)}`)
        presentationDirty = false
        stage.invalidate()
        if (options.onInspect && (interaction.selected !== told || (told !== null && clock.elapsed - readAt >= INSPECT_EVERY))) tell()
      }
      sky.pause(interaction.speed === 0)
      sky.frame(elapsedSeconds)
      const tearing = glitch.frame(elapsedSeconds, interaction.speed > 0)
      if (tearing !== (stage.app.stage.filters?.length === 1)) {
        stage.app.stage.filters = tearing ? [glitch.filter] : []
        stage.invalidate()
      }
      if (!ready) {
        ready = true
        // Framed again on the first frame, when the element has its laid-out size.
        if (!moved) overview()
        options.onReady?.()
      } else follow()
      if (options.onCamera) {
        const now = camera()
        if (now.zoom !== reported.zoom || now.minZoom !== reported.minZoom) {
          reported = { zoom: now.zoom, minZoom: now.minZoom }
          options.onCamera(now)
        }
      }
    },
    onFailure: (failure) => options.onError?.(new Error(`The town stopped (${failure.kind})`))
  })
  if (!loop.ok) throw new Error(`The town could not run (${loop.error.field})`)

  return {
    stats: () => ({ ...stage.stats(), policy: plan.policy.id, works: plan.placed.length }),
    setSiteLooks: (report) => {
      siteLooks.clear()
      for (const site of report.sites ?? []) if (Number.isInteger(site.entity)) siteLooks.set(site.entity, site.look)
      workLooks = { ...(report.works ?? {}) }
      drawWorks()
      presentationDirty = true
    },
    ledger: () => ledger(world()),
    inspection: () => (interaction.selected === null ? null : held(inspect(world(), interaction.selected))),
    select: (id) => {
      interaction.selected = id
      presentationDirty = true
    },
    policy: () => ({
      id: plan.policy.id, zh: plan.policy.zh, en: plan.policy.en,
      works: plan.placed.map((p) => ({ kind: p.kind as LandmarkKind, ...works[p.kind as LandmarkKind] })).map(({ kind, zh, en, sector }) => ({ kind, zh, en, sector })),
      waiting: plan.waiting.map(({ kind, needs }) => ({ kind, zh: works[kind].zh, en: works[kind].en, sector: works[kind].sector, ...(needs ? { needs } : {}) }))
    }),
    setSave: (text) => {
      const next = readSave(text)
      settledWorld = structuredClone(next.world) as unknown as WorldData
      const camera = stage.view()
      // Controls and pointer gestures change the scene immediately; follow() runs next frame.
      // A save arriving in between must preserve that view rather than refitting the town.
      if (framed && !sameView(camera, framed)) moved = true
      waterHints(next)
      file = next
      updateWeatherRules()
      show(next)
      if (interaction.selected !== null) tell()
      glitch.reveal()
      // Not moved by the visitor: the newer town (grown or shrunk) is framed afresh; else their view stays.
      if (moved || !overview()) stage.setView(camera)
    },
    setSpeed: (speed) => {
      interaction.speed = Math.max(0, Math.min(4, Math.round(speed)))
    },
    setWeather: (weather) => { shownWeather = weather; updateWeatherRules(); sky.set(weather); presentationDirty = true },
    overview: () => {
      overview(true)
    },
    setJourneys: (list) => {
      journeys = list
      traffic?.setJourneys(list)
      presentationDirty = true
    },
    replayJourney: (id, part) => {
      const ok = traffic?.replay(id, part, Date.now()) ?? false
      if (ok) stage.invalidate()
      return ok
    },
    traffic: () => traffic?.probe() ?? null,
    gatherings: () => gatherings?.probe() ?? null,
    setTool: (tool) => {
      interaction.dragFrom = null
      interaction.stroke = null
      if (!tool) { interaction.tool = "select"; interaction.placing = null }
      else {
        interaction.tool = tool.tool
        interaction.placing = tool.tool === "place" ? tool.kind : null
        if (tool.tool === "ground") interaction.ground = tool.ground
        if (tool.tool === "prop") interaction.prop = tool.prop
        interaction.selected = null
      }
      presentationDirty = true
    },
    palette: () => {
      const census = ((file.world as { resources?: Record<string, unknown> }).resources?.["Town/Census"] ?? {}) as { settlers?: number; citizens?: number }
      const citizens = census.citizens ?? 0, residents = (census.settlers ?? 0) + citizens
      return kindOrder.filter((k) => kinds[k].buildable && k !== "townhall").map((k) => {
        const kind = kinds[k]
        return { kind: k, size: kind.size, coins: kind.cost.coins, materials: kind.cost.materials, unlock: kind.unlock, locked: residents < kind.unlock.residents || citizens < kind.unlock.citizens }
      })
    },
    trade: () => {
      const p = (file.world as { resources?: Record<string, unknown> }).resources?.["Town/Policy"] as TownTradeLine | undefined
      return p ? { settlers: p.settlers, citizens: p.citizens, reserve: p.reserve, sells: [...p.sells], buys: [...p.buys] } : null
    },
    setPending: (orders) => {
      const ghosts: typeof pending.ghosts = [], roads: typeof pending.roads = []
      for (const e of orders.slice(0, 64)) {
        if (e.type === "building" && kinds[e.kind]) ghosts.push({ what: e.kind, cell: { x: e.cell.x, y: e.cell.y } })
        if (e.type === "homes") for (const c of e.cells.slice(0, 64)) ghosts.push({ what: "home", cell: { x: c.x, y: c.y } })
        if (e.type === "roads") for (const c of e.cells.slice(0, 64)) roads.push({ x: c.x, y: c.y })
      }
      pending = { ghosts, roads }
      presentationDirty = true
    },
    look: (x, y, zoom = 2) => {
      stage.setView({ ...stage.view(), x, y, zoom })
      moved = true
    },
    zoomIn: () => stage.zoomBy(1.25),
    zoomOut: () => stage.zoomBy(0.8),
    zoomBy: (factor) => {
      if (Number.isFinite(factor) && factor > 0) stage.zoomBy(factor)
    },
    turn: (direction) => stage.rotate((direction * Math.PI) / 2),
    camera,
    picture: (width, height, type = "image/jpeg", quality = 0.86, frame = "camera") =>
      new Promise<Blob>((resolve, reject) => {
        const kept = stage.view()
        const limits = { minZoom: stage.minZoom, viewBounds: stage.viewBounds }
        const following = { framed, framedSize, moved }
        try {
          if (frame === "overview" && overview(true)) {
            // The card's own shape, not the element's (a phone's portrait view into a landscape card), about the framed
            // middle: the picture's zoom is the scene's times its fit (`GameScene.picture`), so the camera is set to
            // the picture's fit over that.
            const middle = stage.view(), rect = stage.canvas.getBoundingClientRect()
            stage.setView({ ...middle, zoom: 1 })
            const box = outlineBox(outlineOf(file).corners), pivot = stage.project(middle.x, middle.y, 0)
            const want = Math.min(FIT_MAX_ZOOM, (FILL * width) / 2 / Math.max(1, pivot.x - box.left, box.right - pivot.x), (FILL * height) / 2 / Math.max(1, pivot.y - box.top, box.bottom - pivot.y))
            stage.setView({ ...middle, zoom: want / Math.min(width / Math.max(1, rect.width), height / Math.max(1, rect.height)) })
          }
          const canvas = stage.picture(width, height, 1)
          canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))), type, quality)
        } finally {
          if (frame === "overview") {
            stage.minZoom = limits.minZoom
            stage.viewBounds = limits.viewBounds
            stage.setView(kept)
            // Panning may legitimately leave the town's bounds; restoring an export must keep that view too.
            const restored = stage.view()
            stage.panGrid(kept.x - restored.x, kept.y - restored.y)
            ;({ framed, framedSize, moved } = following)
          }
        }
      }),
    destroy: () => {
      if (stopped) return
      stopped = true
      siteLooks.clear()
      resized.disconnect()
      sky.destroy()
      loop.value.stop()
      input.dispose()
      stage.app.stage.filters = []
      glitch.destroy()
      traffic?.dispose()
      bridgeHints.hold = () => null
      traffic = null
      gatherings?.dispose()
      gatherings = null
      stage.dispose()
      mount.replaceChildren()
    }
  }
}
