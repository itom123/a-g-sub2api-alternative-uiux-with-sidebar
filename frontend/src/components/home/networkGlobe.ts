import type { GlitchPhase } from '@/components/brand/glitchClock'
import type { Writer } from './earth/writer'
import { landMask, landRows } from './landDots'

/**
 * The turning earth of the landing page (owner, 24 December 2026: "rotating … glitching with ASCII complex effect …
 * real node connection … more dpi accuracy with dot micrographics design"). One canvas, drawn in device pixels:
 *   - the land as some twelve thousand dots, one a degree, larger where the light falls (micrographics);
 *   - a band of ASCII that reads the dots from pole to pole, and small windows of it that open and close;
 *   - six cities and the lines between them, with signs running along the lines; their names stand outside the ring, in
 *     one column on each side, and change the side when the city crosses the axis;
 *   - on the AG mark's own glitch clock the whole picture slips in bands, blinks and turns into signs.
 * The cities and lines of the landing page are planned by hand. They are a picture, not a status: nothing there is measured.
 * The answer of the IP check gives the same earth its own plan: the visitor's network and the measured ways to it.
 */
export interface City {
  code: string
  lat: number
  lon: number
  /** Its name in Japanese, written in EVA Matisse where that is there (earth/writer.ts); else the code stands. */
  name?: string
  /** Stands beside the code instead of the coordinates. */
  note?: string
  /** The one the picture is about: larger, always ringed, its name always on the right. */
  main?: boolean
  /** How it is there now: the mark, its line and its note take the colour of that signal; without news they fade. */
  tone?: 'warn' | 'crit' | 'off'
  /** How far the place may be from the point, in km. A wide one is drawn as the circle it is, with an open mark in its middle. */
  reach?: number
}
export interface GlobePlan {
  cities: City[]
  lines: Array<[string, string]>
  /** What stands exactly in the middle at the start, when no city is the main one. From there the earth turns. */
  front?: { lat: number; lon: number }
  /** The colours of the signals speak here (the live status): the earth itself keeps to ink, so an orange light is never read as a fault. */
  signals?: boolean
}
export const CITIES: City[] = [
  { code: 'LON', name: 'ロンドン', lat: 51.51, lon: -0.13 },
  { code: 'AMS', name: 'アムステルダム', lat: 52.37, lon: 4.9 },
  { code: 'LAX', name: 'ロサンゼルス', lat: 34.05, lon: -118.24 },
  { code: 'SHA', name: '上海', lat: 31.23, lon: 121.47 },
  { code: 'OSA', name: '大阪', lat: 34.69, lon: 135.5 },
  { code: 'SIN', name: 'シンガポール', lat: 1.35, lon: 103.82 },
]
/** Pairs of cities; no city is marked as more than another. */
export const LINES: GlobePlan['lines'] = [['LON', 'AMS'], ['LON', 'LAX'], ['LON', 'SIN'], ['LON', 'OSA'], ['SHA', 'LAX'], ['SHA', 'OSA'], ['SHA', 'SIN']]

export interface GlobeInk { ink: string; paper: string; line: string; warn?: string; crit?: string; ghostA: string; ghostB: string; font: string }
export interface GlobeFrame { /** Seconds since the start. */ time: number; phase: GlitchPhase; tick: number; /** One picture that stays: every name is written out. */ still?: boolean; /** Where it has turned to and how far it leans, in radians; without them it turns by itself. */ turn?: number; tilt?: number; /** The graphics card draws the ground (earth/): here come only the scale, the lines, the cities and their names. */ deep?: boolean; /** Shocks that the scale round the globe writes down like a seismograph: from which side, how far it has run, how strong. */ quakes?: Array<{ angle: number; front: number; power: number }>; /** Writes the names of the cities, when its signs have come. */ writer?: Writer }
/** A signal that has just reached a city: where, and how far its ring has opened, 0 to 1. */
export interface Arrival { at: Point; age: number; tone?: City['tone'] }

export type Point = [number, number, number]
const RAD = Math.PI / 180
const EARTH = 6371
/** Up to here the mark itself covers the distance; beyond it a full mark would promise too much. */
const POINT = 150
const TILT = 24 * RAD
const TURN = 48 // seconds for one turn
const START = 20 * RAD
const RAMP = ' .:-=+*#%@'
const SIGNS = '01<>/\\|{}[]$#%&*+=~^?!'
/** How far the earth turns in some seconds, in radians. */
export const turned = (seconds: number) => (seconds / TURN) * 2 * Math.PI
/** The turn of an earth nobody steers. */
export const spin = (time: number) => START - turned(time)
/** The turn and the lean that bring a place to the front, a little above the middle. */
export const facing = (lat: number, lon: number) => ({ turn: -lon * RAD, tilt: Math.min(40, Math.max(-30, lat - 12)) * RAD })

const ringed = (n: number) => n - Math.floor(n)
/** The same number for the same question: a frame can be drawn again and looks the same. */
const noise = (a: number, b = 0) => ringed(Math.sin(a * 127.1 + b * 311.7) * 43758.5453)

/** How far a band of the picture stands aside on a slip, in parts of its size. */
export const slipOf = (band: number, tick: number) => { const pull = noise(band, tick); return pull > 0.45 ? (pull - 0.72) * 0.16 : 0 }
export const slipFrom = (tick: number) => noise(tick) * 3
/** What is read as signs at a moment: the band that runs from pole to pole, in radii from the middle, and small windows, in pixels from it. */
export const sweepAt = (time: number) => ringed(time / 7) * 2.6 - 1.3
export function windowsAt(time: number, radius: number, cell: number, cellHeight: number) {
  const windows: Array<[number, number, number, number]> = []
  for (let i = 0; i < 4; i++) {
    const slot = Math.floor(time / 1.1 + i * 0.27)
    if (noise(slot, i) < 0.35) continue
    windows.push([
      Math.floor((noise(slot, i + 10) * 1.5 - 0.75) * radius / cell) * cell, Math.floor((noise(slot, i + 20) * 1.5 - 0.75) * radius / cellHeight) * cellHeight,
      cell * (5 + Math.floor(noise(slot, i + 30) * 9)), cellHeight * (2 + Math.floor(noise(slot, i + 40) * 3)),
    ])
  }
  return windows
}

function place(lat: number, lon: number): Point {
  return [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)]
}

/** The points of a line over the ground: the great circle between two cities, lifted in its middle by its own length. */
export function arc(from: Point, to: Point, steps: number): Point[] {
  const angle = Math.acos(Math.min(1, Math.max(-1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2])))
  const lift = 0.03 + 0.16 * (angle / Math.PI) ** 0.8
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const a = Math.sin((1 - t) * angle) / Math.sin(angle)
    const b = Math.sin(t * angle) / Math.sin(angle)
    const h = 1 + lift * Math.sin(Math.PI * t)
    return [(from[0] * a + to[0] * b) * h, (from[1] * a + to[1] * b) * h, (from[2] * a + to[2] * b) * h]
  })
}

/** The edge of all places within some km of a point. */
export function circle(lat: number, lon: number, reach: number, steps = 120): Point[] {
  const middle = place(lat, lon)
  const east: Point = [Math.cos(lon * RAD), 0, -Math.sin(lon * RAD)]
  const north: Point = [-Math.sin(lat * RAD) * Math.sin(lon * RAD), Math.cos(lat * RAD), -Math.sin(lat * RAD) * Math.cos(lon * RAD)]
  const [near, far] = [Math.cos(reach / EARTH), Math.sin(reach / EARTH)]
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI
    const [a, b] = [Math.cos(angle) * far, Math.sin(angle) * far]
    return [middle[0] * near + east[0] * a + north[0] * b, middle[1] * near + east[1] * a + north[1] * b, middle[2] * near + east[2] * a + north[2] * b]
  })
}

export function createGlobe(plan: GlobePlan = { cities: CITIES, lines: LINES }) {
  const land = landRows()
  const mask = landMask()
  const cities = plan.cities.map((city) => ({ ...city, at: place(city.lat, city.lon) }))
  const lines = plan.lines.flatMap(([a, b], index) => {
    const from = cities.findIndex((city) => city.code === a)
    const to = cities.findIndex((city) => city.code === b)
    const [p, q] = [cities[from]!.at, cities[to]!.at]
    const angle = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))
    // Two places in one city have no way between them to draw.
    if (angle < 0.01) return []
    const steps = Math.max(10, Math.round(angle / RAD / 1.6))
    const tone = cities[from]!.tone ?? cities[to]!.tone
    return [{ from, to, tone, points: arc(p, q, steps), period: 2.6 + angle * 1.7, offset: noise(index + 3) }]
  })

  const main = cities.find((city) => city.main)
  // A country instead of a city: its circle, and the land in it, take the colour of the lines.
  const wide = cities.find((city) => (city.reach ?? 0) > POINT)
  const edge = wide ? circle(wide.lat, wide.lon, wide.reach!) : []
  const within = wide ? Math.cos(wide.reach! / EARTH) : 2
  const [wideX, wideY, wideZ] = wide?.at ?? [0, 0, 0]
  const inside = (x: number, y: number, z: number) => x * wideX + y * wideY + z * wideZ > within

  /** The names in Matisse, on one line or two; undefined where the code stands instead. */
  let written: Array<string[] | undefined> = []
  let setFor = ''
  const setNames = (writer: Writer | undefined, space: number, tall: number) => cities.map(({ name }) => {
    if (!writer || !name) return undefined
    const signs = [...name]
    let fits = signs.length
    while (fits > 1 && writer.width(signs.slice(0, fits).join(''), tall) > space) fits--
    if (fits === signs.length) return [name]
    const first = Math.max(fits, Math.ceil(signs.length / 2))
    return first * 2 >= signs.length && writer.width(signs.slice(0, first).join(''), tall) <= space + 4 ? [signs.slice(0, first).join(''), signs.slice(first).join('')] : undefined
  })

  /** The side each name stands on, and since when. */
  const names = cities.map(() => ({ side: 0, since: -9, at: 0 }))

  return function draw(context: CanvasRenderingContext2D, across: number, size: number, ratio: number, ink: GlobeInk, frame: GlobeFrame): Arrival[] {
    const turn = frame.turn ?? spin(frame.time)
    const sinTilt = Math.sin(frame.tilt ?? TILT)
    const cosTilt = Math.cos(frame.tilt ?? TILT)
    const sinTurn = Math.sin(turn)
    const cosTurn = Math.cos(turn)
    const middle = size / 2
    const inset = (across - size) / 2
    const radius = size * 0.4
    const glitch = frame.phase !== 'rest'
    const signs = frame.phase === 'ascii' || frame.phase === 'invert'
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, across, size)
    // The globe stands on the axis of a wider picture; everything below is measured from its own square.
    context.translate(inset, 0)

    // On a slip each band of the picture stands a little to one side.
    const slip = (y: number) => {
      if (frame.phase !== 'slice' && frame.phase !== 'slice-back') return 0
      return slipOf(Math.floor((y / size) * 11 + slipFrom(frame.tick)), frame.tick) * size
    }
    const project = ([x, y, z]: Point): Point => {
      const east = x * cosTurn + z * sinTurn
      const depth = z * cosTurn - x * sinTurn
      const up = y * cosTilt - depth * sinTilt
      const top = middle - up * radius
      return [middle + east * radius + slip(top), top, y * sinTilt + depth * cosTilt]
    }

    // ---- the instrument round the globe: a scale that turns with it, and four marks that do not
    context.lineWidth = 1
    context.strokeStyle = ink.ink
    for (const long of [false, true]) {
      context.globalAlpha = long ? 0.9 : 0.4
      context.beginPath()
      for (let degree = 0; degree < 360; degree += 2) {
        if ((degree % 30 === 0) !== long) continue
        const angle = degree * RAD + turn
        let high = long ? 0.05 : degree % 10 ? 0.02 : 0.035
        // A shock runs round the scale as it runs through the earth, and each mark it passes jumps.
        for (const { angle: from, front, power } of frame.quakes ?? []) {
          const off = (Math.abs((((angle - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) / RAD - front) / 7
          high += power * 0.11 * Math.exp(-off * off) * (0.45 + 0.55 * noise(degree, 3))
        }
        const [inner, outer] = [radius * 1.115, radius * (1.115 + high)]
        context.moveTo(middle + Math.cos(angle) * inner, middle + Math.sin(angle) * inner)
        context.lineTo(middle + Math.cos(angle) * outer, middle + Math.sin(angle) * outer)
      }
      context.stroke()
    }
    context.globalAlpha = 1
    context.beginPath()
    for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      context.moveTo(middle + x * radius * 1.19, middle + y * radius * 1.19)
      context.lineTo(middle + x * radius * 1.245, middle + y * radius * 1.245)
    }
    context.stroke()
    context.beginPath()
    context.arc(middle, middle, radius * 1.02, 0, 2 * Math.PI)
    context.stroke()

    const dot = size / 640
    const beat = Math.floor(frame.time * 9)
    if (!frame.deep) {
    // ---- the parallels and meridians: fine dots, 15 degrees apart
    context.fillStyle = ink.ink
    context.globalAlpha = 0.28
    const grain = Math.max(0.5, size / 900)
    const speck = (point: Point) => {
      const [x, y, z] = project(point)
      if (z > 0.02) context.rect(x - grain / 2, y - grain / 2, grain, grain)
    }
    context.beginPath()
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 3) speck(place(lat, lon))
    for (let lon = -180; lon < 180; lon += 15) for (let lat = -75; lat <= 75; lat += 3) speck(place(lat, lon))
    context.fill()

    // ---- the signs: what the reading band and the small windows cover is drawn as letters, not dots
    const cell = Math.max(6, size / 62)
    const cellHeight = cell * 1.5
    const sweep = sweepAt(frame.time)
    // The place the picture is about, and the way to its name, stay free of signs: it is the one point to be read.
    const [mainX, mainY, mainZ] = main ? project(main.at) : [0, 0, -1]
    const clear = (x: number, y: number) => mainZ > 0 && (Math.hypot(x - mainX, y - mainY) < radius * 0.14 || (x > mainX && Math.abs(y - mainY) < cellHeight * 0.9))
    const reads = (x: number, y: number) => !clear(x, y) && (signs || Math.abs((y - middle) / radius - sweep) < 0.13 || windows.some(([left, top, width, height]) => x >= left && x < left + width && y >= top && y < top + height))
    const windows = windowsAt(frame.time, radius, cell, cellHeight).map(([left, top, width, height]) => [middle + left, middle + top, width, height] as const)

    // ---- the land: dots in five sizes, by how much light reaches them
    // Asked once for a picture: the ghosts of a glitch are the same dots, a little to one side.
    const groups = Array.from({ length: 5 }, () => new Path2D())
    const lit = Array.from({ length: 5 }, () => new Path2D())
    const gather = () => {
      for (const row of land) for (let i = 0; i < row.turns.length; i += 2) {
        const sin = row.turns[i]!
        const cos = row.turns[i + 1]!
        const depth = cos * cosTurn - sin * sinTurn
        const z = row.sin * sinTilt + row.cos * depth * cosTilt
        if (z < 0.03) continue
        const east = row.cos * (sin * cosTurn + cos * sinTurn)
        const up = row.sin * cosTilt - row.cos * depth * sinTilt
        const y = middle - up * radius
        const x = middle + east * radius + slip(y)
        if (reads(x, y)) continue
        const light = Math.min(1, Math.max(0, z * 0.62 + up * 0.34 - east * 0.3 + 0.12))
        const group = Math.min(4, Math.floor(light * 5))
        const own = inside(row.cos * sin, row.sin, row.cos * cos)
        const reach = (0.55 + group * 0.24) * dot * (own ? 1.25 : 1.05)
        const path = (own ? lit : groups)[group]!
        path.moveTo(x + reach, y)
        path.arc(x, y, reach, 0, 6.2832)
      }
    }
    const weigh = (paths: Path2D[], from: number, by: number) => paths.forEach((path, group) => { context.globalAlpha = from + group * by; context.fill(path) })
    const ghost = (colour: string, shift: number) => {
      context.save()
      context.translate(shift, 0)
      context.fillStyle = colour
      weigh(groups, 0.5, 0.125)
      if (wide) weigh(lit, 0.5, 0.125)
      context.restore()
    }
    if (!signs) {
      gather()
      if (glitch) {
        ghost(ink.ghostA, -size * 0.011)
        ghost(ink.ghostB, size * 0.011)
      }
      context.fillStyle = ink.ink
      weigh(groups, 0.5, 0.125)
      context.fillStyle = ink.line
      if (wide) weigh(lit, 0.7, 0.075)
    }

    // ---- the letters: each cell asks what lies under it; land answers with a sign as heavy as its light
    context.font = `600 ${(cell * 1.5).toFixed(1)}px ${ink.font}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    for (let y = middle - Math.floor(radius / cellHeight) * cellHeight; y <= middle + radius; y += cellHeight) {
      const up = (middle - y) / radius
      for (let x = middle - Math.floor(radius / cell) * cell; x <= middle + radius; x += cell) {
        const east = (x - middle) / radius
        const flat = east * east + up * up
        if (flat > 0.98 || !reads(x, y)) continue
        const z = Math.sqrt(1 - flat)
        const height = up * cosTilt + z * sinTilt
        const depth = z * cosTilt - up * sinTilt
        const lat = Math.asin(height)
        const lon = Math.atan2(east, depth) - turn
        const column = Math.floor(ringed(lon / (2 * Math.PI) + 0.5) * 360)
        const isLand = mask[Math.min(179, Math.floor(90 - lat / RAD)) * 360 + column]
        const seed = Math.round(x / cell) * 53 + Math.round(y / cellHeight)
        if (!isLand) {
          if (noise(seed) > 0.8) { context.globalAlpha = 0.35; context.fillStyle = ink.ink; context.fillText('·', x + slip(y), y) }
          continue
        }
        const light = Math.min(1, Math.max(0, z * 0.62 + up * 0.34 - east * 0.3 + 0.12))
        const front = !signs && Math.abs((y - middle) / radius - sweep) < 0.13 && (y - middle) / radius - sweep > 0.13 - (cellHeight / radius)
        const scrambled = noise(seed, beat) > (signs ? 0.45 : 0.72)
        const sign = scrambled ? SIGNS[Math.floor(noise(seed, beat + 1) * SIGNS.length)]! : RAMP[Math.max(2, Math.round(light * (RAMP.length - 1)))]!
        context.globalAlpha = 0.55 + light * 0.45
        if (frame.phase === 'invert') {
          context.fillStyle = ink.ink
          context.fillRect(x - cell / 2 + slip(y), y - cellHeight / 2, cell, cellHeight)
          context.fillStyle = ink.paper
        } else context.fillStyle = front || inside(Math.cos(lat) * Math.sin(lon), height, Math.cos(lat) * Math.cos(lon)) ? ink.line : ink.ink
        context.fillText(sign, x + slip(y), y)
      }
    }

    }

    // ---- the circle of a country: a broken line on the ground
    if (wide) {
      context.strokeStyle = ink.line
      context.globalAlpha = 0.9
      context.beginPath()
      const points = edge.map(project)
      points.forEach((point, i) => {
        const next = points[(i + 1) % points.length]!
        if (i % 2 || point[2] < 0 || next[2] < 0) return
        context.moveTo(point[0], point[1])
        context.lineTo(next[0], next[1])
      })
      context.stroke()
    }

    context.font = `600 ${(Math.max(6, size / 62) * 1.5).toFixed(1)}px ${ink.font}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    // ---- the lines: dots that rise over the ground, and signs that run along them both ways
    const seen = ([x, y, z]: Point) => z > 0 || Math.hypot(x - middle, y - middle) > radius * 1.02
    const arrivals = new Map<number, number>()
    const toned = (tone: City['tone']) => (tone === 'crit' && ink.crit) || (tone === 'warn' && ink.warn) || (tone === 'off' ? ink.ink : ink.line)
    for (const line of lines) {
      const points = line.points.map(project)
      context.fillStyle = toned(line.tone)
      context.globalAlpha = line.tone === 'off' ? 0.3 : 0.75
      context.beginPath()
      points.forEach((point, i) => {
        if (!i || i === points.length - 1 || !seen(point)) return
        const reach = dot * 1.15
        context.moveTo(point[0] + reach, point[1])
        context.arc(point[0], point[1], reach, 0, 6.2832)
      })
      context.fill()
      // Nothing runs along a line that fails or is not known.
      if (line.tone === 'crit' || line.tone === 'off') continue
      for (const back of [false, true]) {
        const way = ringed(frame.time / line.period + line.offset + (back ? 0.53 : 0)) * 1.3
        if (way > 1) { arrivals.set(back ? line.from : line.to, (way - 1) / 0.3); continue }
        for (let tail = 0; tail < 7; tail++) {
          const spot = way - tail * (0.9 / points.length)
          if (spot < 0) break
          const point = points[Math.round((back ? 1 - spot : spot) * (points.length - 1))]!
          if (!seen(point)) continue
          context.globalAlpha = 1 - tail * 0.13
          if (tail) context.fillText(noise(tail, beat + tail) > 0.5 ? '1' : '0', point[0], point[1])
          else context.fillRect(point[0] - dot * 3, point[1] - dot * 3, dot * 6, dot * 6)
        }
      }
    }

    // ---- the cities: one square each, a ring when something arrives, a name outside the ring
    const letter = 12
    // The names in Matisse: on one line where there is room outside the ring, else on two short ones.
    const { writer } = frame
    const rim = size > 300 ? 1.3 : 1.235
    const space = inset + middle - radius * rim - 6
    const tall = size > 300 ? 15 : 11.5
    // Thought over once for a size.
    const key = `${Boolean(writer)} ${across} ${size}`
    if (key !== setFor) { setFor = key; written = setNames(writer, space, tall) }
    const pitch = written.some((lines) => lines && lines.length > 1) ? tall * 2 + 8 : letter + 12
    context.font = `600 ${letter}px ${ink.font}`
    context.textBaseline = 'middle'
    const shown = cities.map((city, index) => ({ city, index, spot: project(city.at) })).filter(({ spot }) => spot[2] > 0.06)
    for (const { city, index, spot } of shown) {
      const name = names[index]!
      const side = city.main ? 1 : Math.abs(spot[0] - middle) < radius * 0.03 && name.side ? name.side : spot[0] < middle ? -1 : 1
      if (side !== name.side) Object.assign(name, { side, since: frame.still ? -9 : frame.time })
    }
    for (const side of [-1, 1]) {
      // One column: each name on the line of its city where that is free, else the next free line.
      const column = shown.filter(({ index }) => names[index]!.side === side).sort((a, b) => a.spot[1] - b.spot[1])
      column.forEach(({ index, spot }, place) => {
        const above = place ? names[column[place - 1]!.index]!.at + pitch : 0
        names[index]!.at = Math.max(above, spot[1])
      })
    }
    // The place the picture is about is drawn last, over the others. A mark that would touch it is left out: the name of that
    // city and its line stay.
    const markOf = (city: City) => Math.max(2.5, dot * 4) * (city.main ? 1.6 : 1)
    const star = shown.find(({ city }) => city.main)
    const touches = (city: City, [x, y]: Point) => {
      if (!star || city.main) return false
      const apart = markOf(city) + markOf(star.city) + 4 // with the paper round both
      return Math.abs(x - star.spot[0]) < apart && Math.abs(y - star.spot[1]) < apart
    }
    for (const { city, index, spot } of [...shown.filter((one) => one !== star), ...(star ? [star] : [])]) {
      const [x, y, z] = spot
      const near = Math.min(1, (z - 0.06) / 0.2)
      const half = markOf(city)
      const covered = touches(city, spot)
      const pulse = arrivals.get(index) ?? (city.main ? ringed(frame.time / 1.8) : undefined)
      const { side, since, at } = names[index]!
      const own = toned(city.tone)
      context.strokeStyle = own
      if (pulse !== undefined && city !== wide && !covered) {
        const reach = half + pulse * half * 4
        context.globalAlpha = (1 - pulse) * near
        context.strokeRect(x - reach, y - reach, reach * 2, reach * 2)
      }
      const outer = middle + side * radius * rim
      const coordinates = city.note ?? `${Math.abs(city.lat).toFixed(1)}${city.lat < 0 ? 'S' : 'N'} ${Math.abs(city.lon).toFixed(1).padStart(5, '0')}${city.lon < 0 ? 'W' : 'E'}`
      const room = inset + middle - radius * rim
      const lines = written[index]
      const named = lines ? Math.max(...lines.map((line) => writer!.width(line, tall))) : context.measureText(city.code).width
      const full = named + context.measureText(` ${coordinates}`).width + 8 <= room && (!lines || lines.length === 1)
      if (named + 4 <= room) {
        // The leader leaves at 45 degrees and arrives level.
        context.globalAlpha = near * 0.8
        context.beginPath()
        context.moveTo(x + side * half, y)
        const bend = Math.abs(at - y)
        context.lineTo(outer - side * (bend + 8), y)
        context.lineTo(outer - side * 8, at)
        context.lineTo(outer, at)
        context.stroke()
        const fresh = frame.time - since
        const other = (position: number, offset: number) => {
          const settled = fresh * 26 > position + offset
          const hit = glitch && !city.main && noise(position + index * 9 + offset, frame.tick) > 0.7
          return settled && !hit ? undefined : SIGNS[Math.floor(noise(position + offset, beat + index) * SIGNS.length)]!
        }
        const scramble = (text: string, offset: number) => text.replace(/[A-Z0-9]/g, (sign, position: number) => other(position, offset) ?? sign)
        context.globalAlpha = near
        context.fillStyle = ink.ink
        const from = outer + side * 5
        // ASCII first; what is understood stands there in Matisse.
        if (lines) lines.forEach((line, n) => {
          const long = writer!.width(line, tall)
          writer!.write(context, line, side > 0 ? from : from - long, at + (n - (lines.length - 1) / 2) * (tall + 2), tall, ratio, ink.ink, (position) => other(position + n * 4, 0))
        })
        context.textAlign = side > 0 ? 'left' : 'right'
        if (!lines) context.fillText(scramble(city.code, 0), from, at)
        if (full) {
          context.globalAlpha = near * (city.tone && city.tone !== 'off' ? 1 : 0.62)
          if (city.tone && city.tone !== 'off') context.fillStyle = own
          context.font = `400 ${letter}px ${ink.font}`
          context.fillText(scramble(coordinates, 3), from + side * (named + 8), at)
          context.font = `600 ${letter}px ${ink.font}`
        }
      }
      if (covered) continue
      context.globalAlpha = near
      context.fillStyle = ink.paper
      context.fillRect(x - half - 2, y - half - 2, half * 2 + 4, half * 2 + 4)
      context.fillStyle = own
      if (city === wide || city.tone === 'off') context.strokeRect(x - half + 0.5, y - half + 0.5, half * 2 - 1, half * 2 - 1)
      else context.fillRect(x - half, y - half, half * 2, half * 2)
    }
    context.globalAlpha = 1
    return [...arrivals].map(([index, age]) => ({ at: cities[index]!.at, age, tone: cities[index]!.tone }))
  }
}
