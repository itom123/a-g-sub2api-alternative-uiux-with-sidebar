import { landMask, landRows } from '../landDots'
import { lights } from './lights'
import { place } from './sun'
import { LANDS, readable, SEAS } from './lands'
import { CELL, COLUMNS, NUMERALS, ROWS, SIGNS } from './matisse'
import signFile from './matisse.webp'
import * as S from './shaders'
import skyFile from './sky.webp'
import windFile from './wind.webp'

/**
 * The earth of the landing page, drawn by the graphics card (owner, 26 December 2026: "fully upgrade the globe … full incognito …
 * fully blown animations and effects", after the globe of the owner's own monitor wallpaper). In the points and signs it always had:
 * the real sun with day, dusk and the cities of the world by night; a recorded sky whose clouds and winds move at their real speed,
 * one second for an hour; the air, the aurora; waves that run through land and sea; and strikes in the open sea.
 *
 * Incognito. Nothing here is measured from us or from anybody: no customer, request, server or count, no address of the reader. It asks
 * for three files of this site and for nothing else, keeps nothing, and reads nothing back from the graphics card. The sky is one recorded
 * day (22 September 2025, NOAA GMGSI and GFS, public domain), the lights are the census of the world, and the strikes fall by a fixed
 * plan. `__tests__/earth.spec.ts` watches over it.
 */
export type Point = [number, number, number]
/** A wave through land and sea: from where, how far it has run in degrees, how strong, and whether it wears the ink of a strike. */
export interface Wave { at: Point; front: number; power: number; tone?: 'line' | 'hot' | 'warm' }
/** Something that falls into the open sea. */
export interface Strike { at: Point; /** 1 to 3. */ stage: number; /** Seconds since it hit; before that it falls. */ age: number; /** Of its cloud; its number stays a little longer (STAY). */ life: number; seed: number }
/** Seconds the number of a strike lies on the water after the cloud has gone. */
export const STAY = 0.8
export interface EarthInks { ink: string; paper: string; line: string; warm: string; hot: string; cool: string; /** The cities by night, and dusk. */ lamp: string; font: string }
export interface EarthFrame {
  time: number; turn: number; tilt: number
  /** 0 the points, 1 a slip, 2 all signs, 3 signs on ink. */
  phase: 0 | 1 | 2 | 3
  /** How far each band of a slip stands aside, in radii, and where the first one begins. */
  bands: number[]; shake: number
  /** The band and the windows that are read as signs, in radii from the middle; down is positive. */
  sweep: number; panes: Array<[number, number, number, number]>
  /** Round the pointer: where, how wide, how much. Up is positive. */
  lens?: [number, number, number, number]
  /** The place that stays free of signs, and the half height of the way to its name. */
  free?: [number, number, number]
  country?: { at: Point; cos: number }
  sun: Point; waves: Wave[]; strikes: Strike[]
  /** How much of the new earth is there, 0 to 1. */
  alive: number
}

const EYE = place(19.375, 121.625) // of the typhoon in the recorded sky
const POLE = place(80.9, -72.7) // the geomagnetic pole of these years
const NOTHING = [0, 0, 0, 0]
const STEPS = [30, 48]
/** The height of a plume in radii, by its stage. */
export const tallness = (stage: number) => [0.2, 0.28, 0.38][Math.min(3, Math.max(1, stage)) - 1]!
/** How far the front of a strike has run, in degrees, and how strong it still is. */
export const reachOf = ({ stage, age, life }: Pick<Strike, 'stage' | 'age' | 'life'>) => {
  const t = Math.min(1, Math.max(0, age / (life * 0.72)))
  return { front: [38, 62, 104][stage - 1]! * (1 - (1 - t) ** 1.8), power: age < 0 ? 0 : (1 - t) * Math.min(1, 0.45 + stage * 0.2) }
}

const seen = ([x, y, z]: Point, turn: number, tilt: number): Point => {
  const deep = z * Math.cos(turn) - x * Math.sin(turn)
  return [x * Math.cos(turn) + z * Math.sin(turn), y * Math.cos(tilt) - deep * Math.sin(tilt), y * Math.sin(tilt) + deep * Math.cos(tilt)]
}

function ground() {
  const points: number[] = []
  const put = (row: number, col: number, count: number, kind: number) => points.push(...place(89.5 - row, -180 + ((col + 0.5) * 360) / count), kind)
  const mask = landMask()
  for (let row = 0; row < 180; row++) {
    const count = Math.max(1, Math.round(360 * Math.cos(((89.5 - row) * Math.PI) / 180)))
    for (let col = 0; col < count; col++) if (!mask[row * 360 + Math.floor(((col + 0.5) * 360) / count)]) put(row, col, count, 0.25)
  }
  // The dots of the land are the very same as in the plain globe, so one takes over from the other without a jump.
  for (const { sin, cos, turns } of landRows()) for (let i = 0; i < turns.length; i += 2) points.push(cos * turns[i]!, sin, cos * turns[i + 1]!, 1)
  for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 3) points.push(...place(lat, lon), 0)
  for (let lon = -180; lon < 180; lon += 15) for (let lat = -75; lat <= 75; lat += 3) points.push(...place(lat, lon), 0)
  return { points: Float32Array.from(points), mask }
}
/** Rows like those of the land for the clouds, and to which half of the screen each point belongs, like the fields of a chess board. */
function grid(step: number) {
  const list: number[] = []
  for (let lat = -66 + step / 2; lat < 68; lat += step) {
    const count = Math.round((360 / step) * Math.cos((lat * Math.PI) / 180))
    const row = Math.round((lat + 66) / step - 0.5)
    for (let i = 0; i < count; i++) list.push(...place(lat, ((i + 0.5) / count) * 360 - 180), (row + i) % 2)
  }
  return Float32Array.from(list)
}

function rgb(value: string): Point {
  // The names of the inks are hex or rgb(), as the page has them; no picture is painted to find out.
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim())?.[1]
  if (hex) return [0, 1, 2].map((i) => parseInt(hex.length === 3 ? hex[i]! + hex[i]! : hex.slice(i * 2, i * 2 + 2), 16) / 255) as Point
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? []
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0].map((n) => n / 255) as Point
}

interface Program { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null; shape: WebGLVertexArrayObject; count: number }

export function createEarth(canvas: HTMLCanvasElement, options: { /** Also where no graphics card helps: for the browser checks. */ anyway?: boolean } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !options.anyway })
  if (!gl) return undefined
  const later = gl.getExtension('KHR_parallel_shader_compile')

  // ---- the programs: asked for all at once, and used when all are ready, so the page never waits for one
  const sources = {
    land: [S.LAND_V, S.POINT_F], lights: [S.LIGHTS_V, S.POINT_F], clouds: [S.CLOUD_V, S.POINT_F], thin: [S.CLOUD_V, S.POINT_F], wind: [S.WIND_V, S.POINT_F], air: [S.AIR_V, S.POINT_F],
    aurora: [S.AURORA_V, S.POINT_F], signs: [S.SHEET_V, S.SIGNS_F], fall: [S.FALL_V, S.POINT_F], debris: [S.DEBRIS_V, S.POINT_F], wall: [S.WALL_V, S.POINT_F],
    body: [S.BODY_V, S.BODY_F], plume: [S.PLUME_V, S.PLUME_F], brand: [S.BRAND_V, S.BRAND_F],
  } as const
  type Name = keyof typeof sources
  const names = Object.keys(sources) as Name[]
  const asked = new Map(names.map((name) => {
    const program = gl.createProgram()!
    sources[name].forEach((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    })
    gl.linkProgram(program)
    return [name, program]
  }))
  const programs = {} as Record<Name, Program>

  const shape = (program: WebGLProgram, fields: Record<string, [Float32Array, number]>) => {
    const array = gl.createVertexArray()!
    gl.bindVertexArray(array)
    for (const [name, [data, size]] of Object.entries(fields)) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      const slot = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(slot)
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0)
    }
    gl.bindVertexArray(null)
    return array
  }
  const texture = (unit: number, filter: number, wrap: number = gl.CLAMP_TO_EDGE) => {
    const made = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, made)
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, key, value)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.of(0, 128, 128, 255))
    return made
  }
  // One place for each picture: 0 land and sea and what they are called, 1 all signs, 2 the clouds, 3 the wind, 4 the sheet of a plume, 5 the names.
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  texture(0, gl.NEAREST)
  texture(1, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.generateMipmap(gl.TEXTURE_2D)
  texture(2, gl.LINEAR, gl.REPEAT)
  texture(3, gl.LINEAR, gl.REPEAT)
  const field = texture(4, gl.LINEAR)
  texture(5, gl.NEAREST)
  const sheet = gl.createFramebuffer()
  let sheetSize = ''

  let gone = false
  let skies = 0
  const fetchSky = (file: string, unit: number) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      if (gone) return
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      skies++
    }
    image.src = file
  }
  fetchSky(skyFile, 2)
  fetchSky(windFile, 3)
  const pictures = new Image()
  pictures.decoding = 'async'
  pictures.onload = () => { skies++ }
  pictures.src = signFile

  let known: Point[] = []
  let white = 0
  let font = 'monospace'
  let radius = 100
  /** A square of the earth, and the smallest one of a plume, in dots of the screen. */
  let cell = 12
  let small = 5
  let written = ''
  /** One sheet with all signs: the pictures of EVA Matisse, and under them our ASCII in the face of the page, half a square each. */
  const letters = () => {
    if (font === written) return
    written = font
    const paper = document.createElement('canvas')
    paper.width = COLUMNS * CELL
    paper.height = S.SHEET_ROWS * CELL
    const pen = paper.getContext('2d')!
    pen.drawImage(pictures, 0, 0)
    pen.fillStyle = '#fff'
    pen.font = `700 ${CELL * 0.83}px ${font}`
    pen.textAlign = 'center'
    pen.textBaseline = 'alphabetic'
    ;[...S.GRAIN].forEach((sign, i) => pen.fillText(sign, (i % COLUMNS + 0.5) * CELL, (ROWS + NUMERALS + Math.floor(i / COLUMNS) + 0.79) * CELL))
    gl.activeTexture(gl.TEXTURE1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  let made: 'no' | 'yes' | 'never' = 'no'
  let warmed = 0
  function make() {
    const { points, mask } = ground()
    const called = readable(mask)
    const places = new Uint8Array(360 * 180 * 4)
    for (let i = 0; i < mask.length; i++) places.set([mask[i]!, called[i * 2]!, called[i * 2 + 1]!, 255], i * 4)
    gl!.activeTexture(gl!.TEXTURE0)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 360, 180, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, places)
    // A name is a row of places in the sheet of signs; the last place holds its length.
    const words = new Uint8Array(24 * 256)
    for (const [id, name] of [...LANDS.map((one, i) => [i, one] as const), ...Object.entries(SEAS).map(([i, one]) => [Number(i), one] as const)]) {
      const signs = [...name].map((sign) => SIGNS.indexOf(sign))
      words.set(signs, id * 24)
      words[id * 24 + 23] = signs.length
    }
    gl!.activeTexture(gl!.TEXTURE5)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.R8, 24, 256, 0, gl!.RED, gl!.UNSIGNED_BYTE, words)
    const every = lights()
    const night = new Float32Array((every.length / 3) * 4)
    for (let i = 0; i < every.length / 3; i++) night.set([...place(every[i * 3]!, every[i * 3 + 1]!), every[i * 3 + 2]!], i * 4)
    const [clouds, thin] = [grid(0.92), grid(1.3)]
    const square = Float32Array.of(-1, -1, 1, -1, -1, 1, 1, 1)
    const parts: Record<Name, [Record<string, [Float32Array, number]>, number]> = {
      land: [{ p: [points, 4] }, points.length / 4], lights: [{ p: [night, 4] }, night.length / 4], clouds: [{ p: [clouds, 4] }, clouds.length / 4], thin: [{ p: [thin, 4] }, thin.length / 4],
      wind: [{}, S.WIND[0] * S.WIND[1]], air: [{}, S.AIR[0] * S.AIR[1]], aurora: [{}, S.AURORA[0] * S.AURORA[1] * 2], signs: [{ q: [square, 2] }, 4],
      fall: [{}, S.TRAIL], debris: [{}, 1500], wall: [{}, S.WALL[0] * S.WALL[1]], body: [{ q: [square, 2] }, 4], plume: [{ q: [square, 2] }, 4], brand: [{ q: [square, 2] }, 4],
    }
    for (const name of names) {
      const program = asked.get(name)!
      const places = new Map<string, WebGLUniformLocation | null>()
      programs[name] = {
        program, shape: shape(program, parts[name][0]), count: parts[name][1],
        at: (key) => { if (!places.has(key)) places.set(key, gl!.getUniformLocation(program, key)); return places.get(key)! },
      }
    }
  }

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  const earth = {
    /** True when all of it can be drawn. Asked once a frame: each time it does a little of what is left to do. */
    ready() {
      if (gone || made === 'never') return false
      if (made === 'no') {
        if (later && names.some((name) => !gl.getProgramParameter(asked.get(name)!, later.COMPLETION_STATUS_KHR))) return false
        if (names.some((name) => !gl.getProgramParameter(asked.get(name)!, gl.LINK_STATUS))) { made = 'never'; return false }
        make()
        made = 'yes'
        return false
      }
      if (skies < 3) return false
      // A card finishes a program only when it first draws with it: one a frame, on one dot nobody sees, and not in the frame of a strike.
      if (warmed < names.length) {
        const { program, shape: array } = programs[names[warmed++]!]
        gl.useProgram(program)
        gl.bindVertexArray(array)
        gl.viewport(0, 0, 1, 1)
        gl.drawArrays(gl.POINTS, 0, 1)
        return false
      }
      return true
    },
    /** It will never be ready: this card cannot do it. */
    failed: () => made === 'never',
    paint(inks: EarthInks) {
      known = [inks.ink, inks.paper, inks.line, inks.warm, inks.hot, inks.cool, inks.lamp].map(rgb)
      white = known[1]![0] > 0.5 ? 1 : 0
      font = inks.font
      written = ''
    },
    /** The canvas in dots of the screen, and the size of the plain globe's square in the same dots. */
    resize(width: number, height: number, size: number, ratio: number) {
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
      radius = size * 0.4
      // Under twelve pixels a kanji is only a spot.
      cell = Math.max(8, Math.round(Math.max(12 * ratio, radius * 0.056)))
      small = Math.max(4, Math.round(Math.max(4.6 * ratio, radius / 32)))
    },
    /** `much`: 2 everything, 1 a thinner sky and shorter rays, 0 no sky. */
    draw(frame: EarthFrame, much = 2) {
      if (gone || made !== 'yes' || !known.length) return
      letters()
      const { turn, tilt, waves, strikes } = frame
      const [width, height] = [canvas.width, canvas.height]
      const half: [number, number] = [width / 2 / radius, height / 2 / radius]
      const sun = seen(frame.sun, turn, tilt)
      const live = strikes.filter(({ age, life }) => age > -1.2 && age < life + STAY).slice(0, S.STRIKES)
      const rings: Wave[] = [...live.filter(({ age }) => age >= 0).map((one) => ({ at: one.at, tone: 'line' as const, ...reachOf(one) })), ...waves].slice(0, S.WAVES)
      const list = (count: number, size: number, from: (i: number) => number[] | undefined) => { const out = new Float32Array(count * size); for (let i = 0; i < count; i++) out.set(from(i) ?? NOTHING.slice(0, size), i * size); return out }
      const [ink, paper, line, warm, hot, cool, lamp] = known as [Point, Point, Point, Point, Point, Point, Point]
      const tones = { line, hot, warm }
      const places = list(S.WAVES, 4, (i) => rings[i] && [...rings[i]!.at, rings[i]!.front])
      const waveInks = list(S.WAVES, 4, (i) => rings[i] && [...tones[rings[i]!.tone ?? 'line'], rings[i]!.power * frame.alive])
      const holes = list(S.STRIKES, 4, (i) => {
        const one = live[i]
        if (!one || one.age < 0) return undefined
        const t = Math.min(1, one.age / one.life)
        return [...one.at, tallness(one.stage) * 0.85 * Math.min(1, one.age / 0.8) * (1 - t) ** 0.7]
      })
      const jolts = list(S.STRIKES, 2, (i) => { const one = live[i]; if (!one || one.age < 0) return undefined; const { front, power } = reachOf(one); return [(front * Math.PI) / 180, power] })
      const panes = list(4, 4, (i) => frame.panes[i])
      const bands = Float32Array.from({ length: 14 }, (_, i) => frame.bands[i] ?? 0)

      const single = [['R', radius], ['time', frame.time], ['alive', frame.alive], ['white', white], ['shake', frame.shake], ['phase', frame.phase], ['sweep', frame.sweep]] as const
      const triple = [['sun', sun], ['ink', ink], ['paper', paper], ['line', line], ['warm', warm], ['hot', hot], ['cool', cool], ['lamp', lamp], ['eye', EYE]] as const
      const fours = [
        ['panes', panes], ['waves', places], ['waveInk', waveInks], ['holes', holes], ['lens', Float32Array.from(frame.lens ?? NOTHING)],
        ['free', Float32Array.from(frame.free ? [...frame.free, 1] : NOTHING)], ['country', Float32Array.from(frame.country ? [...frame.country.at, frame.country.cos] : [0, 0, 0, 2])],
      ] as const
      const units = [['mask', 0], ['signs', 1], ['tops', 2], ['winds', 3], ['field', 4], ['words', 5]] as const
      const use = (name: Name) => {
        const one = programs[name]
        gl.useProgram(one.program)
        gl.bindVertexArray(one.shape)
        const { at } = one
        // Only what this program really reads is sent to it.
        const set = (key: string, send: (to: WebGLUniformLocation) => void) => { const to = at(key); if (to) send(to) }
        set('turn', (to) => gl.uniform2f(to, Math.sin(turn), Math.cos(turn)))
        set('tilt', (to) => gl.uniform2f(to, Math.sin(tilt), Math.cos(tilt)))
        set('half_', (to) => gl.uniform2f(to, ...half))
        for (const [key, value] of single) set(key, (to) => gl.uniform1f(to, value))
        for (const [key, value] of triple) set(key, (to) => gl.uniform3f(to, value[0], value[1], value[2]))
        for (const [key, value] of fours) set(key, (to) => gl.uniform4fv(to, value))
        set('bands', (to) => gl.uniform1fv(to, bands))
        set('jolts', (to) => gl.uniform2fv(to, jolts))
        for (const [key, unit] of units) set(key, (to) => gl.uniform1i(to, unit))
        return one
      }
      const points = (name: Name, share = 1) => { const { count } = use(name); gl.drawArrays(gl.POINTS, 0, Math.round(count * share)) }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, width, height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (frame.alive > 0) points('air')
      const land = use('land')
      for (const [shift, tone] of frame.phase === 1 ? [[-0.0275, hot], [0.0275, line], [0, ink]] as const : [[0, ink]] as const) {
        gl.uniform1f(land.at('ghost'), shift)
        gl.uniform3f(land.at('ghostInk'), ...tone)
        gl.drawArrays(gl.POINTS, 0, land.count)
      }
      if (frame.alive > 0) points('lights')
      if (frame.alive > 0) {
        if (much > 0) { points('wind', much > 1 ? 1 : 0.5); points(much > 1 ? 'clouds' : 'thin') }
        const aurora = use('aurora')
        gl.uniform3f(aurora.at('pole'), ...POLE)
        gl.drawArrays(gl.POINTS, 0, aurora.count)
      }
      const signs = use('signs')
      gl.uniform2f(signs.at('size'), width, height)
      gl.uniform1f(signs.at('cell'), cell)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      for (const one of live) {
        const city = seen(one.at, turn, tilt)
        if (city[2] < -0.75) continue
        const up = seen([0, 1, 0], turn, tilt)
        const rise = up[0] * city[0] + up[1] * city[1] + up[2] * city[2]
        const flat = up.map((n, i) => n - rise * city[i]!) as Point
        const long = Math.hypot(...flat) || 1
        const tall = tallness(one.stage)
        const about = (name: Name) => {
          const made = use(name)
          gl.uniform3f(made.at('city'), ...city)
          gl.uniform3f(made.at('north'), flat[0] / long, flat[1] / long, flat[2] / long)
          for (const [key, value] of [['tall', tall], ['age', one.age], ['life', one.life], ['stage', one.stage], ['seed', one.seed]] as const) gl.uniform1f(made.at(key), value)
          return made
        }
        if (one.age < 0.12) { const { count } = about('fall'); gl.drawArrays(gl.POINTS, 0, count) }
        if (one.age < 0) continue
        if (city[2] > 0) {
          const brand = about('brand')
          gl.uniform1f(brand.at('stay'), STAY)
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        }
        if (one.age >= one.life) continue
        const wall = about('wall')
        gl.uniform1f(wall.at('front'), reachOf(one).front)
        gl.drawArrays(gl.POINTS, 0, wall.count)
        // The box of the plume stands on the largest squares, so the signs keep their places while it moves.
        const side = small / radius
        const [cx, cy, reach] = [city[0] * (1 + 0.4 * tall), city[1] * (1 + 0.4 * tall), 2.5 * tall]
        const [left, bottom] = [Math.floor((cx - reach) / side / 4) * 4, Math.floor((cy - reach) / side / 4) * 4]
        const cells: [number, number] = [Math.ceil(((cx + reach) / side - left) / 4) * 4, Math.ceil(((cy + reach) / side - bottom) / 4) * 4]
        const box = [left * side, bottom * side, cells[0] * side, cells[1] * side] as const
        const now = cells.join()
        gl.activeTexture(gl.TEXTURE4)
        if (now !== sheetSize) { sheetSize = now; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cells[0], cells[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, null) }
        const body = about('body')
        gl.bindFramebuffer(gl.FRAMEBUFFER, sheet)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field, 0)
        gl.viewport(0, 0, ...cells)
        gl.disable(gl.BLEND)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.uniform4f(body.at('box'), ...box)
        gl.uniform1f(body.at('steps'), STEPS[much > 1 ? 1 : 0]!)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        gl.enable(gl.BLEND)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, width, height)
        const plume = about('plume')
        gl.uniform4f(plume.at('box'), ...box)
        gl.uniform2f(plume.at('cells'), ...cells)
        gl.uniform1f(plume.at('px'), small)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        const { count } = about('debris')
        gl.drawArrays(gl.POINTS, 0, Math.round((count * one.stage) / 3))
      }
      gl.bindVertexArray(null)
    },
    /**
     * How long the card needs for this picture, in milliseconds. A browser without a card may say that it has one, so the time decides.
     * The page is not held up: a fence is laid behind the picture and looked at now and then.
     */
    async time(frame: EarthFrame) {
      earth.draw(frame)
      const from = performance.now()
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      gl.flush()
      if (!fence) return Infinity
      do await new Promise((done) => setTimeout(done, 4))
      while (!gone && !gl.isContextLost() && performance.now() - from < 1500 && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED)
      gl.deleteSync(fence)
      return performance.now() - from
    },
    end() {
      gone = true
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
  return earth
}
export type Earth = NonNullable<ReturnType<typeof createEarth>>
