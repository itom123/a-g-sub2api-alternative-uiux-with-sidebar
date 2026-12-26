<template>
  <canvas ref="canvas" aria-hidden="true" data-testid="network-globe" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { useGlitchClock } from '@/components/brand/glitchClock'
import { createGlobe, facing, spin, turned, type GlobeInk, type GlobePlan } from './networkGlobe'

interface Lead { turn: number; tilt: number }
const props = defineProps<{
  /** What it shows instead of the six planned cities. Its main city comes to the front and stays in sight. */
  plan?: GlobePlan
  /** Somebody else leads it (the landing page): where it has turned to, in radians. */
  pose?: () => Lead
  /** Nobody sees it, or it was stopped: it keeps its last picture and costs nothing. */
  asleep?: boolean
}>()

// Sharp on a dense screen, and still under 8 MB.
const MOST_PIXELS = 2_000_000
const FRAME = 1000 / 30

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

function readInk() {
  const style = getComputedStyle(canvas.value!)
  const token = (name: string) => style.getPropertyValue(name).trim()
  ink = { ink: token('--ag-ink'), paper: token('--ag-paper'), line: token('--ag-good-ink'), warn: token('--ag-warn-ink'), crit: token('--ag-crit-ink'), ghostA: token('--ag-zone-money'), ghostB: token('--ag-zone-connect'), font: token('--ag-font-mono') || 'monospace' }
}

function paint() {
  if (!context || !draw || !ink || !size) return
  // Who asks for less motion sees one calm picture, without a glitch.
  draw(context, wide, size, ratio, ink, still() ? { time: 2.4, phase: 'rest', tick: 0, still: true, ...held } : { time, phase: clock.value.phase, tick: clock.value.tick, ...held })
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
  paint()
}

function step(now: number) {
  request = requestAnimationFrame(step)
  if (now - last < FRAME - 2) return
  const passed = last ? Math.min(0.1, (now - last) / 1000) : 0
  time += passed
  last = now
  steer(passed)
  paint()
}

/** Runs only while somebody can see it: on screen, in the open tab, and with motion allowed. */
function run() {
  cancelAnimationFrame(request)
  request = last = 0
  if (context && onScreen && !props.asleep && !still()) request = requestAnimationFrame(step)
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
  void document.fonts?.ready.then(paint)
})
watch(motion, run)
watch(() => props.asleep, run)
watch(() => props.plan, (plan) => {
  if (!context) return
  draw = createGlobe(plan)
  run()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(request)
  resize?.disconnect()
  sight?.disconnect()
  theme?.disconnect()
  if (canvas.value) canvas.value.width = canvas.value.height = 0
})
/** Draws it once more as it is led now, for who leads it while nothing moves. */
defineExpose({ refresh() { steer(0); paint() } })
</script>
