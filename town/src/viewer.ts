/**
 * The town in a customer's browser: Inkline's renderer and simulation, with none of the game's page
 * around it. Watch-only: the camera moves (drag, pinch, wheel, rotate), the town lives on (carts,
 * walkers, smoke, seasons), and nothing the visitor does reaches it. Nothing is saved; the next
 * town AG serves replaces it.
 *
 * AG's page imports this module (built to `frontend/public/town-viewer/viewer.js`) and calls `mountTown`.
 */
import "pixi.js/unsafe-eval"
import { uniformParsers } from "pixi.js"
import { uboParserFunctions, uniformParserFunctions } from "./noeval-tables.ts"
import { FixedLoop, Result } from "@typeonce/ritmo"
import { asciiWorld } from "./ascii.ts"

import type { BuildingView, FieldView, HouseView, RockView, RuinView, TreeView, WalkerView } from "../inkline/src/render/pixi3d/views.ts"
import { step } from "../inkline/src/game/content/index.ts"
import { editQueue } from "../inkline/src/game/edits.ts"
import { blankResources, simulate } from "../inkline/src/game/schedule.ts"
import { Edits, Game, Rules, saves } from "../inkline/src/game/schema.ts"
import { SAVE_FORMAT, SAVE_VERSION } from "../inkline/src/platform/save.ts"
import { MapInput } from "../inkline/src/render/pixi3d/input.ts"
import { GameScene } from "../inkline/src/render/pixi3d/scene.ts"
import { palette as modelPalette } from "../inkline/src/render/pixi3d/assets/primitives.ts"
import { applyMaterials, seasonHint, townHints, treeHints } from "../inkline/src/render/pixi3d/assets/period.ts"
import { draw } from "../inkline/src/render/pixi3d/schedule.ts"
import { BuildingNodes, FieldNodes, HouseNodes, RockNodes, RuinNodes, StageService, TreeNodes, WalkerNodes } from "../inkline/src/render/pixi3d/services.ts"
import { blankInteraction, blankShown } from "../inkline/src/view/contracts.ts"
import { project } from "../inkline/src/view/schedule.ts"
import { Clock, Interaction, Outbox, Shown, Words } from "../inkline/src/view/services.ts"
import { load as loadWords, type Locale, type Words as WordsValue } from "../inkline/src/i18n/index.ts"
import { fedRules } from "./rules.ts"
import { weatherPatches } from "./weather.ts"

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
  ink: 0xf5f5f2, land: 0x1f1f1f, landFrost: 0x23262a, sea: 0x000000, seaFrost: 0x05070a,
  plate: 0x333333, right: 0x555555, left: 0x6e6e6e, roof: 0x8f887b, glass: 0xf0b95c,
  // The period's materials at dusk, in the same order: walls and roofs lighter than the ground.
  tile: 0x8f887b, tileShade: 0x757064, brick: 0x6e6e6e, brickShade: 0x555555, brickTop: 0x7c7c7c,
  lime: 0x7c7a71, limeShade: 0x66645d, adobe: 0x7f6c49, adobeShade: 0x67583b,
  doorGreen: 0x86a37f, workBlue: 0x84a2c4, lacquer: 0xc9654f,
  soil: 0x34302a, paddy: 0x2b382a, wheat: 0x4b4431,
  poplar: 0x5d7a51, willow: 0x6b8156, bamboo: 0x557046, pine: 0x4e6650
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
 * Rain falls in fine strokes (a downpour, a gale and a typhoon harder, slanting with the wind),
 * snow drifts, frost and snow pale the view, cloud and a downpour grey it, heat warms it, and a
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
    context.strokeStyle = dark ? "rgba(225, 232, 240, 0.5)" : "rgba(70, 86, 100, 0.38)"
    context.fillStyle = dark ? "rgba(240, 244, 248, 0.85)" : "rgba(255, 255, 255, 0.95)"
    context.lineWidth = 1
    context.beginPath()
    for (const d of drops) {
      const y = (((d.y + time * fall * d.speed) % 1) + 1) % 1
      const sway = snow ? Math.sin(time * 1.3 + d.x * 40) * 0.01 : 0
      const x = ((((d.x + y * wind + sway) % 1) + 1) % 1) * width
      const py = y * height
      context.font = "10px monospace"
      context.fillStyle = dark ? "rgba(190,210,225,.55)" : "rgba(50,75,90,.48)"
      context.fillText(snow ? "*" : w.sky === "gale" ? "~" : "/", Math.round(x / 5) * 5, Math.round(py / 9) * 9)
    }
    if (snow) {
      context.fill()
      context.strokeStyle = dark ? "rgba(0, 0, 0, 0)" : "rgba(120, 140, 160, 0.35)"
      context.stroke()
    } else context.stroke()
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
const MAX_ZOOM = 4
/** No fit goes below this, however small the element. */
const FLOOR_ZOOM = 0.08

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
}

export interface TownViewer {
  /** Optional diagnostic data for rendered acceptance tests; not displayed in the customer UI. */
  stats?(): ReturnType<GameScene["stats"]>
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
  /** Camera steps for the page's own controls (Inkline's toolbar is not shown). Drag, wheel and pinch also work. */
  zoomIn(): void
  zoomOut(): void
  /** Zooms about the middle of the view by a factor (within the limits in `camera()`). */
  zoomBy(factor: number): void
  /** Turns the view a quarter: 1 clockwise, -1 the other way. */
  turn(direction: 1 | -1): void
  /** The camera now: zoom and its limits. */
  camera(): TownCamera
  /**
   * A picture of the town (for a private download, or the dashboard card). `frame`: "camera" (default)
   * as the visitor sees it now; "overview" as the whole-town framing, whatever the camera, which
   * is then put back where it was.
   */
  picture(width: number, height: number, type?: "image/jpeg" | "image/png", quality?: number, frame?: "camera" | "overview"): Promise<Blob>
  destroy(): void
}

interface SaveFile {
  readonly agDevelopment?: { readonly points: number; readonly waterworks: number; readonly power: number; readonly industry: number; readonly protection: number }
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
  return { corners: [...corners.values()], x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
}

/** How tall the town's tallest models stand, in the scene's height units, so the fit leaves their roofs in view. */
const ROOF_HEIGHT = 96
/** The share of the element the framed town may fill. */
const FILL = 0.86
/** The closest a fit comes: a small town is shown with its island around it, not blown up. */
const FIT_MAX_ZOOM = 1

/** Mounts a town into `mount` (an empty element the page sizes); resolves once it is running. */
export const mountTown = async (mount: HTMLElement, options: TownViewerOptions): Promise<TownViewer> => {
  checkNoEval()
  applyPalette({ ...(options.theme === "dark" ? darkPalette : {}), ...options.palette })
  const words: WordsValue = { current: await loadWords(options.locale ?? "zh") }
  let file = readSave(options.save)
  let shownWeather = options.weather ?? null
  // A mutable service shell keeps the browser's crop timing aligned with the saved engine rules.
  const simulationRules = structuredClone(fedRules(weatherPatches(shownWeather, file.agDevelopment?.protection ?? 0)))
  const updateWeatherRules = () => Object.assign(simulationRules, fedRules(weatherPatches(shownWeather, file.agDevelopment?.protection ?? 0)))
  waterHints(file)
  const interaction = blankInteraction()
  interaction.speed = Math.max(0, Math.min(4, Math.round(options.speed ?? (prefersLessMotion() ? 0 : 1))))
  const shown = blankShown()
  const edits = editQueue()
  // Keep the renderer's tested capability probe and WebGL fallback, including the glyph pass.
  const stage = await GameScene.create(mount)
  const ascii = asciiWorld(options.theme === "dark", mount.clientWidth < 500 ? 4 : 5, modelPalette.sea)
  stage.app.stage.filterArea = stage.app.screen
  stage.app.stage.filters = [ascii.filter]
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
      Game.Runtime.service(Outbox, edits),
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
  const show = (next: SaveFile) => {
    presentationDirty = true
    for (const registry of [buildingNodes, houseNodes, walkerNodes, treeNodes, rockNodes, fieldNodes, ruinNodes]) registry.clear()
    stage.resetPresentation()
    const restored = runtime.restore(next.world)
    if (!restored.ok) throw new Error(`The town could not be shown: ${restored.error._tag}`)
    interaction.founding = false
  }
  type View = ReturnType<typeof stage.view>
  /** The view of the last fit and the element's size then; whether the visitor has moved the camera since. */
  let framed: View | null = null
  let framedSize = { width: 0, height: 0 }
  let moved = false
  const sameView = (a: View, b: View) =>
    Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.zoom - b.zoom) < 1e-6 && Math.abs(a.heading - b.heading) < 1e-6 && Math.abs(a.elevation - b.elevation) < 1e-6
  /** The screen box around the town's outline, ground to roofs, as the camera sees it now. */
  const outlineBox = (corners: ReadonlyArray<readonly [number, number]>) => {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const [x, y] of corners)
      for (const p of [stage.project(x, y, 0), stage.project(x, y, ROOF_HEIGHT)]) {
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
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
  const overview = (): boolean => {
    const outline = outlineOf(file)
    const view = { x: outline.x, y: outline.y, heading: Math.PI / 4, elevation: Math.PI / 6 }
    const rect = stage.canvas.getBoundingClientRect()
    if (rect.width < 8 || rect.height < 8) return false
    // The scene takes the element's size now: its own observer may not have run yet, and a fit
    // measured through the old size would be one layout behind.
    stage.resize()
    stage.minZoom = FLOOR_ZOOM
    stage.setView({ ...view, zoom: 1 })
    const box = outlineBox(outline.corners)
    const zoom = Math.max(FLOOR_ZOOM, Math.min(FIT_MAX_ZOOM, (FILL * rect.width) / Math.max(1, box.right - box.left), (FILL * rect.height) / Math.max(1, box.bottom - box.top)))
    stage.minZoom = Math.min(MIN_ZOOM, zoom)
    stage.setView({ ...view, zoom })
    // The outline's own middle to the element's middle (an L-shaped town is not centred on its bounds).
    const fitted = outlineBox(outline.corners)
    stage.pan(rect.left + rect.width / 2 - (fitted.left + fitted.right) / 2, rect.top + rect.height / 2 - (fitted.top + fitted.bottom) / 2)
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
      stage.presentationPaused = interaction.speed === 0
      if (interaction.speed > 0 || presentationDirty) {
        clock.deltaSeconds = interaction.speed > 0 ? elapsedSeconds : 0
        clock.elapsed += clock.deltaSeconds
        stage.animationTime = clock.elapsed
        const viewed = runtime.tick(project)
        if (!viewed.ok) throw new Error(`The town view stopped: ${JSON.stringify(viewed.error)}`)
        const drawn = runtime.tick(draw)
        if (!drawn.ok) throw new Error(`The town view stopped: ${JSON.stringify(drawn.error)}`)
        presentationDirty = false
        stage.invalidate()
      }
      sky.pause(interaction.speed === 0)
      sky.frame(elapsedSeconds)
      ascii.sea(seasonHint.frost ? modelPalette.seaFrost : modelPalette.sea)
      ascii.frame(elapsedSeconds, interaction.speed > 0)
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
    stats: () => stage.stats(),
    setSave: (text) => {
      const next = readSave(text)
      const camera = stage.view()
      waterHints(next)
      file = next
      updateWeatherRules()
      show(next)
      ascii.reveal()
      // Not moved by the visitor: the newer town (grown or shrunk) is framed afresh; else their view stays.
      if (moved || !overview()) stage.setView(camera)
    },
    setSpeed: (speed) => {
      interaction.speed = Math.max(0, Math.min(4, Math.round(speed)))
    },
    setWeather: (weather) => { shownWeather = weather; updateWeatherRules(); sky.set(weather); presentationDirty = true },
    overview: () => {
      overview()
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
        const following = { framed, framedSize, moved }
        if (frame === "overview") overview()
        const canvas = stage.picture(width, height, 1)
        if (frame === "overview") {
          stage.setView(kept)
          ;({ framed, framedSize, moved } = following)
        }
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))), type, quality)
      }),
    destroy: () => {
      if (stopped) return
      stopped = true
      resized.disconnect()
      sky.destroy()
      loop.value.stop()
      input.dispose()
      stage.app.stage.filters = []
      ascii.destroy()
      stage.dispose()
      mount.replaceChildren()
    }
  }
}
