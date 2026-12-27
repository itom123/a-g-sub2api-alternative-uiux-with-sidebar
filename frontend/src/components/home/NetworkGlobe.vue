<template>
  <!-- Two sheets, one over the other: the ground, the air and what happens there from the graphics card (earth/, put in when it is
       ready), and over it the scale, the lines, the cities and their names. Without such a card the second sheet draws all of it. -->
  <div ref="room" class="ag-earth" aria-hidden="true">
    <canvas ref="canvas" class="ag-earth-sheet" aria-hidden="true" data-testid="network-globe" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { glitchNow, useGlitchClock } from '@/components/brand/glitchClock'
import { circle, createGlobe, facing, slipFrom, slipOf, spin, sweepAt, turned, windowsAt, type Arrival, type GlobeInk, type GlobePlan, type Point } from './networkGlobe'
import type { Earth, EarthFrame, Strike, Wave } from './earth'
import { sunAt } from './earth/sun'
import { writer as askWriter, type Writer } from './earth/writer'

interface Lead { turn: number; tilt: number; strikes?: Strike[] }
const props = defineProps<{
  /** What it shows instead of the six planned cities. Its main city comes to the front and stays in sight. */
  plan?: GlobePlan
  /** Somebody else leads it (the landing page): where it has turned to, in radians, and what falls on it. */
  pose?: () => Lead
  /** It is drawn only when it is told to (`refresh`), in the same moment as what lies over it. */
  led?: boolean
}>()

// Sharp on a dense screen, and still under 8 MB.
const MOST_PIXELS = 2_000_000
const FRAME = 1000 / 30
/** How far the lower sheet reaches over the room, above and below: a plume or the aurora is not cut off. */
const OVER = 24
/** Seconds in which the plain earth comes to life. */
const WAKING = 1.6
/** The most a picture of the new earth may take, in milliseconds, or the plain earth stays. */
const SLOWEST = 45

const room = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const clock = useGlitchClock()
const motion = usePreferredReducedMotion()
let context: CanvasRenderingContext2D | null = null
let draw: ReturnType<typeof createGlobe> | undefined
let ink: GlobeInk | undefined
let wide = 0
let size = 0
let ratio = 1
let time = 0
let last = 0
let request = 0
let onScreen = true
let resize: ResizeObserver | undefined
let sight: IntersectionObserver | undefined
let theme: MutationObserver | undefined

let writer: Writer | undefined

const still = () => motion.value === 'reduce'

// Where the earth stands while a main city steers it. It looks about 55 degrees to each side, so the other end of a long
// way comes into sight and the main city never leaves it.
const LOOK = 0.95
const LOOK_SECONDS = 26
let held: Lead | undefined
let since = 0

function steer(passed: number) {
  if (props.pose) { held = props.pose(); return }
  const front = props.plan?.front
  if (front) {
    // It starts with everything in sight and turns from there.
    held ??= { turn: (-front.lon * Math.PI) / 180, tilt: (front.lat * Math.PI) / 180 }
    if (!still()) held = { ...held, turn: held.turn - turned(passed) }
    return
  }
  const main = props.plan?.cities.find((city) => city.main)
  if (!main) { held = undefined; return }
  const goal = facing(main.lat, main.lon)
  if (still()) { held = goal; return }
  if (!held) { held = { turn: spin(time), tilt: facing(36, 0).tilt }; since = time }
  const sway = Math.sin(((time - since) / LOOK_SECONDS) * 2 * Math.PI) * LOOK
  const ease = 1 - Math.exp(-passed * 2.4)
  const way = goal.turn + sway - held.turn
  held.turn += (way - 2 * Math.PI * Math.round(way / (2 * Math.PI))) * ease
  held.tilt += (goal.tilt - held.tilt) * ease
}

// ---- the earth from the graphics card
let deep: HTMLCanvasElement | undefined
let earth: Earth | undefined
/** It draws. Until then, and whenever it cannot, the plain earth is there. */
let lives = false
let alive = 0
/** 2 everything, 1 a thinner sky, 0 no sky. */
let much = 2
let left = false
/** The pointer, in the window; and the place it is read at, which follows it. */
let pointer: [number, number] | undefined
const lens: [number, number, number, number] = [0, 0, 0.26, 0]
/** Rings from a press on the earth. Read here and nowhere else: nothing about the pointer is kept or sent. */
let pressed: Array<{ at: Point; since: number }> = []
let struck: number | undefined

async function wakeEarth() {
  let create: typeof import('./earth').createEarth
  try { create = (await import('./earth')).createEarth } catch { return }
  if (left || !room.value) return
  deep = document.createElement('canvas')
  deep.dataset.testid = 'network-earth'
  Object.assign(deep.style, { position: 'absolute', left: '0', top: `${-OVER}px`, width: '100%', height: `calc(100% + ${2 * OVER}px)`, pointerEvents: 'none', visibility: 'hidden' })
  earth = create(deep)
  if (!earth) { deep = undefined; return }
  // The card can be taken away at any time (a sleeping phone, a new driver): the plain earth takes over at once.
  deep.addEventListener('webglcontextlost', drop)
  room.value.prepend(deep)
  readInk()
  measure()
  const wait = async () => {
    if (left || !earth) return
    if (earth.failed()) { drop(); return }
    if (!earth.ready()) { requestAnimationFrame(wait); return }
    // Some pictures out of sight first. The best of them counts: a page that is just loading is slow for a moment.
    let best = Infinity
    for (let i = 0; i < 4 && best > SLOWEST; i++) {
      best = Math.min(best, await earth.time(frameOf([], { time, phase: 'rest', tick: 0, turn: held?.turn ?? 0, tilt: held?.tilt ?? 0.4 }, 1)))
      if (left || !earth) return
    }
    if (best > SLOWEST) { earth.end(); drop(); return }
    deep!.style.visibility = ''
    lives = true
    alive = still() || (props.led && !moving) ? 1 : 0
    paint()
  }
  void wait()
}
function drop() {
  deep?.removeEventListener('webglcontextlost', drop)
  deep?.remove()
  deep = undefined
  earth = undefined
  lives = false
  if (!left) paint()
}

/** A window point in radii from the middle of the earth; up is positive. */
function onEarth([x, y]: [number, number]): [number, number] {
  const box = canvas.value!.getBoundingClientRect()
  const radius = size * 0.4
  return [(x - box.left - wide / 2) / radius, -(y - box.top - size / 2) / radius]
}
const point = (event: PointerEvent) => { if (event.pointerType === 'mouse') pointer = [event.clientX, event.clientY] }
const leave = () => { pointer = undefined }
function press(event: PointerEvent) {
  if (!lives || still() || !held || (event.target as Element | null)?.closest?.('a, button, input, summary')) return
  const [x, y] = onEarth([event.clientX, event.clientY])
  if (x * x + y * y > 0.96) return
  const z = Math.sqrt(1 - x * x - y * y)
  const [st, ct, s, c] = [Math.sin(held.tilt), Math.cos(held.tilt), Math.sin(held.turn), Math.cos(held.turn)]
  const down = z * ct - y * st
  pressed = [...pressed.slice(-2), { at: [x * c - down * s, y * ct + z * st, x * s + down * c], since: time }]
}
function follow(passed: number) {
  const spot = pointer && onEarth(pointer)
  const over = spot && Math.hypot(...spot) < 1.02
  if (spot && over) {
    const by = lens[3] < 0.05 ? 1 : 1 - Math.exp(-passed * 14)
    lens[0] += (spot[0] - lens[0]) * by
    lens[1] += (spot[1] - lens[1]) * by
  }
  lens[3] += ((over ? 1 : 0) - lens[3]) * (1 - Math.exp(-passed * 7))
}

const PHASES = { rest: 0, slice: 1, 'slice-back': 1, ascii: 2, invert: 3 } as const
function frameOf(arrivals: Arrival[], look: { time: number; phase: keyof typeof PHASES; tick: number; turn: number; tilt: number }, life = alive): EarthFrame {
  const { time: now, phase, tick, turn, tilt } = look
  const radius = size * 0.4
  const cell = Math.max(12, radius * 0.056)
  const main = props.plan?.cities.find((city) => city.main)
  const country = props.plan?.cities.find((city) => (city.reach ?? 0) > 150)
  const waves: Wave[] = [
    ...pressed.map(({ at, since: from }) => ({ at, front: (now - from) * 34, power: Math.max(0, 1 - (now - from) / 2.4), tone: 'line' as const })).filter(({ power }) => power > 0),
    ...arrivals.map(({ at, age, tone }) => ({ at, front: 2 + age * 13, power: (1 - age) * 0.85, tone: tone ? 'warm' as const : 'line' as const })),
  ]
  const slips = phase === 'slice' || phase === 'slice-back'
  return {
    time: now, turn, tilt, phase: PHASES[phase], alive: life, sun: sunAt(Date.now() / 1000), waves, strikes: held?.strikes ?? [],
    bands: slips ? Array.from({ length: 14 }, (_, band) => slipOf(band, tick) / 0.4) : [], shake: slipFrom(tick),
    sweep: sweepAt(now), panes: windowsAt(now, radius, cell * 0.75, cell).map((pane) => pane.map((n) => n / radius) as [number, number, number, number]),
    lens: lens[3] > 0.02 ? lens : undefined,
    free: main ? freeOf(main, turn, tilt, (cell * 0.7) / radius) : undefined,
    country: country && { at: circle(country.lat, country.lon, 0, 1)[0]!, cos: Math.cos(country.reach! / 6371) },
  }
}
function freeOf({ lat, lon }: { lat: number; lon: number }, turn: number, tilt: number, tall: number): [number, number, number] | undefined {
  const [x, y, z] = circle(lat, lon, 0, 1)[0]!
  const down = z * Math.cos(turn) - x * Math.sin(turn)
  if (y * Math.sin(tilt) + down * Math.cos(tilt) <= 0) return undefined
  return [x * Math.cos(turn) + z * Math.sin(turn), y * Math.cos(tilt) - down * Math.sin(tilt), tall]
}

function readInk() {
  const style = getComputedStyle(canvas.value!)
  const token = (name: string) => style.getPropertyValue(name).trim()
  ink = { ink: token('--ag-ink'), paper: token('--ag-paper'), line: token('--ag-good-ink'), warn: token('--ag-warn-ink'), crit: token('--ag-crit-ink'), ghostA: token('--ag-zone-money'), ghostB: token('--ag-zone-connect'), font: token('--ag-font-mono') || 'monospace' }
  const [signals, cool] = [props.plan?.signals, token('--ag-zone-observe')]
  earth?.paint({
    ink: ink.ink, paper: ink.paper, line: ink.line, cool, font: ink.font,
    warm: signals ? token('--ag-warn-ink') : token('--ag-zone-apps'), hot: signals ? cool : token('--ag-zone-money'), lamp: signals ? ink.ink : token('--ag-zone-apps'),
  })
}

/** The shocks as the scale round the globe feels them: from the side of the sky they came from. */
function quakes(turn: number, tilt: number) {
  return (held?.strikes ?? []).filter(({ age, life }) => age >= 0 && age < life).map(({ at: [x, y, z], age, life, stage }) => {
    const down = z * Math.cos(turn) - x * Math.sin(turn)
    const t = Math.min(1, age / (life * 0.6))
    return { angle: Math.atan2(-(y * Math.cos(tilt) - down * Math.sin(tilt)), x * Math.cos(turn) + z * Math.sin(turn)), front: 180 * (1 - (1 - t) ** 1.6), power: (1 - t) * (0.4 + stage * 0.2) }
  })
}

function paint() {
  if (!context || !draw || !ink || !size) return
  // Who asks for less motion sees one calm picture, without a glitch.
  const calm = still() && !props.led
  const look = calm ? { time: 2.4, phase: 'rest' as const, tick: 0 } : { time, phase: clock.value.phase, tick: clock.value.tick }
  const [turn, tilt] = [held?.turn ?? spin(look.time), held?.tilt ?? (24 * Math.PI) / 180]
  const arrivals = draw(context, wide, size, ratio, ink, { ...look, still: still(), turn, tilt, deep: lives, quakes: lives ? quakes(turn, tilt) : undefined, writer })
  if (lives) earth!.draw(frameOf(arrivals, { ...look, turn, tilt }), much)
}

function measure() {
  const element = canvas.value
  if (!element || !context) return
  wide = element.clientWidth
  size = element.clientHeight
  if (!wide || !size) return
  ratio = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(MOST_PIXELS / (wide * size)))
  const [across, down] = [Math.round(wide * ratio), Math.round(size * ratio)]
  if (element.width !== across || element.height !== down) { element.width = across; element.height = down }
  const fine = much ? ratio : Math.min(ratio, 1)
  earth?.resize(Math.round(wide * fine), Math.round((size + 2 * OVER) * fine), size * fine, fine)
  paint()
}

/** A machine that does not keep up gets a thinner sky, then none, then the plain earth. Answers whether there was anything to take away. */
function lighter() {
  if (!lives) return false
  if (!much) { earth?.end(); drop(); return true }
  much--
  if (!much) measure()
  return true
}
let slow = 0
let moving = false
/** One picture further. What lies over the earth may ask for it in its own moment (`refresh`). */
function advance(now: number) {
  // Without the card twelve thousand dots are painted one by one: thirty pictures a second are enough.
  if (!lives && now - last < FRAME - 2) return
  const gone = last ? now - last : 0
  const passed = Math.min(0.1, gone / 1000)
  last = now
  time += passed
  moving = true
  if (lives) {
    alive = Math.min(1, alive + passed / WAKING)
    follow(passed)
    pressed = pressed.filter(({ since: from }) => time - from < 2.4)
  }
  steer(passed)
  // The heaviest strike shakes the clock of the mark: the page glitches once with the earth.
  const heavy = held?.strikes?.find(({ stage, age }) => stage === 3 && age >= 0 && age < 0.3)
  if (heavy && struck !== heavy.seed) glitchNow()
  struck = heavy?.seed
  paint()
  return gone
}
function step(now: number) {
  request = requestAnimationFrame(step)
  const gone = advance(now)
  // One long pause is a page that was away; many are a machine that cannot do it.
  if (!lives || !gone) return
  slow = Math.max(0, slow + (gone > 26 ? Math.min(8, gone / 16.7 - 1) : -0.6))
  if (slow > 30) { slow = 0; lighter() }
}

/** Runs only while somebody can see it: on screen, in the open tab, and with motion allowed. */
function run() {
  cancelAnimationFrame(request)
  request = last = 0
  if (props.led) return
  if (context && onScreen && !still()) request = requestAnimationFrame(step)
  else { steer(0); paint() }
}

onMounted(() => {
  context = canvas.value?.getContext('2d') ?? null
  if (!context) return
  draw = createGlobe(props.plan)
  readInk()
  measure()
  run()
  if (typeof ResizeObserver !== 'undefined') { resize = new ResizeObserver(measure); resize.observe(canvas.value!) }
  if (typeof IntersectionObserver !== 'undefined') {
    sight = new IntersectionObserver((entries) => { onScreen = entries[entries.length - 1]!.isIntersecting; run() })
    sight.observe(canvas.value!)
  }
  theme = new MutationObserver(() => { readInk(); paint() })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  window.addEventListener('pointermove', point, { passive: true })
  window.addEventListener('pointerdown', press, { passive: true })
  document.documentElement.addEventListener('pointerleave', leave)
  void document.fonts?.ready.then(() => { readInk(); paint() })
  // The names of a plan of its own are codes that stand in the rooms below as well: they stay as they are.
  if (!props.plan) void askWriter().then((one) => { writer = one; if (!left) paint() })
  void wakeEarth()
})
watch(motion, run)
watch(() => props.led, run)
watch(() => props.plan, (plan) => {
  if (!context) return
  draw = createGlobe(plan)
  run()
})
onBeforeUnmount(() => {
  left = true
  cancelAnimationFrame(request)
  resize?.disconnect()
  sight?.disconnect()
  theme?.disconnect()
  window.removeEventListener('pointermove', point)
  window.removeEventListener('pointerdown', press)
  document.documentElement.removeEventListener('pointerleave', leave)
  deep?.removeEventListener('webglcontextlost', drop)
  earth?.end()
  earth = undefined
  if (canvas.value) canvas.value.width = canvas.value.height = 0
})
/** For who leads it: draws it as it is led now. With a time it goes on, without one the same moment is drawn again. */
defineExpose({
  refresh(now?: number) {
    if (now !== undefined) { advance(now); return }
    last = 0
    moving = false
    if (lives) alive = 1
    steer(0)
    paint()
  },
  lighter,
})
</script>

<style scoped>
.ag-earth { position: relative; }
.ag-earth-sheet { position: absolute; inset: 0; width: 100%; height: 100%; }
</style>
