<template>
  <!-- The earth of the poster, and the slogans printed on it (owner, 26 December 2026). The canvas lies over the earth and behind
       the words of the IP check; nothing else on the page moves from its place. -->
  <canvas ref="stage" class="ag-journey-stage" :class="{ 'ag-journey-ready': ready }" aria-hidden="true" data-testid="journey-stage" />
  <NetworkGlobe ref="globe" class="ag-ipcheck-globe" :pose="alone ? undefined : pose" :led="ready" />
  <div v-if="ready" class="ag-journey-tools" data-testid="journey-tools">
    <button type="button" class="ag-journey-tool" :aria-label="t(paused ? 'home.journey.play' : 'home.journey.pause')" :title="t(paused ? 'home.journey.play' : 'home.journey.pause')" data-testid="journey-pause" @click="toggle"><Icon :name="paused ? 'play' : 'pause'" size="sm" /></button>
    <button type="button" class="ag-journey-tool" :aria-label="t('home.journey.faster')" :title="t('home.journey.faster')" data-testid="journey-faster" @click="hurry(5)"><Icon name="doubleRight" size="sm" /></button>
  </div>
  <!-- What the picture says, for who does not see it. -->
  <ul class="sr-only" data-testid="journey-words"><li v-for="word in WORDS" :key="word">{{ flat(word) }}</li></ul>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import NetworkGlobe from './NetworkGlobe.vue'
import { FACING, ROUND, stand, WORDS, type WordKey } from './journey/belt'
import { strikes } from './journey/strikes'
import type { Journey, Slogans } from './journey'

const { t, locale } = useI18n()
const motion = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined
const stage = ref<HTMLCanvasElement | null>(null)
const globe = ref<InstanceType<typeof NetworkGlobe> | null>(null)
const ready = ref(false)
/** Without a graphics card the page keeps its turning earth, which leads itself. */
const alone = ref(false)
const paused = ref(motion?.matches === true)
/** Nothing moves any more: not even the frames are asked for. */
const stopped = ref(false)

const cjk = computed(() => locale.value.startsWith('zh'))
const one = (text: string) => text.replace('\n', cjk.value ? '' : ' ')
const flat = (key: WordKey) => `${one(t(`home.journey.${key}.big`))}${cjk.value ? '：' : ': '}${one(t(`home.journey.${key}.small`))}`

// ---- the way: a place in the round, and how fast it goes. Scrolling down hurries it, scrolling up stops it.
const FASTEST = 7
// Who asks for less motion sees a slogan, not the way to one.
let at = paused.value ? FACING : 0
let clock = 0
let speed = paused.value ? 0 : 1
let extra = 0
let pull = 0
let pulled = 0

function hurry(by: number) {
  paused.value = false
  extra = Math.min(FASTEST, extra + by)
  wake()
}
function toggle() {
  paused.value = !paused.value
  extra = 0
  wake()
}
/**
 * Whether the page stood at its top when it last said so. The browser scrolls on its own and tells of it afterwards: asked in the moment
 * of a wheel event, `scrollY` is sometimes from before that scroll and sometimes from after it.
 */
let atTop = true
const placed = () => { atTop = window.scrollY <= 0 }
/** Down is positive, in pixels. */
function scrolled(by: number) {
  const now = performance.now()
  if (now - pulled > 400 || Math.sign(pull) !== Math.sign(by)) pull = 0
  pulled = now
  pull += by
  if (by > 0) { if (pull > 16) hurry(by / 90) }
  // Going back up a page that was scrolled is only that: the pull counts from its top.
  else if (!atTop) pull = 0
  else if (pull < -48 && !paused.value) { paused.value = true; extra = 0 }
}
const wheel = (event: WheelEvent) => { if (!event.ctrlKey) scrolled(event.deltaMode === 1 ? event.deltaY * 32 : event.deltaMode === 2 ? event.deltaY * 600 : event.deltaY) }
let finger: number | undefined
const touch = (event: TouchEvent) => { finger = event.touches.length === 1 ? event.touches[0]!.clientY : undefined }
const swipe = (event: TouchEvent) => {
  if (finger === undefined || event.touches.length !== 1) return
  const y = event.touches[0]!.clientY
  scrolled((finger - y) * 1.6)
  finger = y
}

/** What the drawn earth shows while the journey leads it, and what falls on it. */
const pose = () => {
  const { lon, lat } = stand(at)
  return { turn: (-lon * Math.PI) / 180, tilt: (lat * Math.PI) / 180, strikes: strikes(at) }
}

// ---- the picture
// Pictures of more than this many dots cost a phone its smoothness and show nothing more.
const MOST_DOTS = 3_200_000
/** Sharpness, step by step down, when the machine does not keep up. */
const STEPS = [2, 1.5, 1, 0.75]
let step = 0
let every = 0
let journey: Journey | undefined
let request = 0
let last = 0
let slow = 0
let looked = 0
let room = ''
let seen = true
let watchers: Array<{ disconnect(): void }> = []

function set() {
  const [canvas, ball] = [stage.value, globe.value?.$el as HTMLElement | undefined]
  const poster = canvas?.parentElement
  if (!journey || !canvas || !ball || !poster) return
  const frame = poster.getBoundingClientRect()
  const size = ball.offsetHeight
  const cx = ball.offsetLeft + ball.offsetWidth / 2
  if (!frame.width || !size) return
  // The room of the IP check: what stands under the earth, whatever it says at the moment.
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const child of poster.children) {
    if (child === ball || child === canvas || getComputedStyle(child).position === 'absolute') continue
    const { left: l, right: r, top: y, bottom: b, height } = child.getBoundingClientRect()
    if (!height) continue
    left = Math.min(left, l); right = Math.max(right, r); top = Math.min(top, y); bottom = Math.max(bottom, b)
  }
  // Twins on both sides of the axis, with one step of air.
  const half = Math.max(right - frame.left - cx, cx - left + frame.left) + 24
  const phone = half > frame.width / 2 - 40
  const view = {
    width: frame.width, height: frame.height, cx, cy: ball.offsetTop + size / 2, radius: size * 0.4,
    room: { left: phone ? -20 : cx - half, right: phone ? frame.width + 20 : cx + half, top: top - frame.top - 22, bottom: phone ? frame.height + 20 : bottom - frame.top + 16 },
  }
  const style = getComputedStyle(canvas)
  const token = (name: string) => style.getPropertyValue(name).trim()
  const slogans = Object.fromEntries(WORDS.map((key) => [key, { big: t(`home.journey.${key}.big`), small: t(`home.journey.${key}.small`) }])) as Slogans
  const sharpness = Math.min(window.devicePixelRatio || 1, STEPS[step]!, Math.sqrt(MOST_DOTS / (frame.width * frame.height)))
  const paint = { inks: [token('--ag-ink'), token('--ag-good-ink'), token('--ag-zone-money'), token('--ag-crit-ink')] as [string, string, string, string], paper: token('--ag-paper'), font: token('--ag-font-mono') || 'monospace' }
  const now = JSON.stringify([view, sharpness, paint, slogans])
  if (now === room) return
  room = now
  journey.set({ view, paint, slogans, cjk: cjk.value, sharpness })
  journey.draw(at, clock)
}

/** The earth and the words on it are drawn in one moment, so they never slip against each other. */
function show(now?: number) {
  globe.value?.refresh(now)
  journey?.draw(at, clock)
}

function frame(now: number) {
  request = requestAnimationFrame(frame)
  if (every && now - last < every - 3) return
  const gone = last ? now - last : 16
  last = now
  const passed = Math.min(0.1, gone / 1000)
  extra *= Math.exp(-passed * 1.5)
  if (extra < 0.02) extra = 0
  speed += ((paused.value ? 0 : 1 + extra) - speed) * (1 - Math.exp(-passed * 7))
  if (paused.value && speed < 0.004) { speed = 0; sleep(); stopped.value = true; return }
  at = (at + passed * speed) % ROUND
  clock += passed * Math.min(speed, 2)
  if (now - looked > 600) { looked = now; set() }
  show(now)
  keepUp(gone)
}

/** A machine that does not keep up gets a thinner sky, then a picture with fewer dots, and at last fewer pictures. */
function keepUp(gone: number) {
  // One long pause is a page that was away; many are a machine that cannot do it.
  const late = gone / (every || 16.7) - 1
  slow = Math.max(0, slow + (late > 0.5 ? Math.min(8, late) : -0.6))
  if (slow < 30) return
  slow = 0
  if (globe.value?.lighter()) return
  if (step < STEPS.length - 1) {
    const before = Math.min(window.devicePixelRatio || 1, STEPS[step]!)
    do step++; while (step < STEPS.length - 1 && STEPS[step]! >= before)
    set()
  } else every = 1000 / 30
}

function sleep() {
  cancelAnimationFrame(request)
  request = last = 0
}
function wake() {
  stopped.value = false
  if (!request && journey && seen) request = requestAnimationFrame(frame)
}

function lost(event: Event) {
  event.preventDefault()
  sleep()
  ready.value = false
  alone.value = true
  journey = undefined
}
let make: typeof import('./journey').createJourney | undefined
function start() {
  if (!stage.value || !make) return
  journey = make(stage.value, () => { if (stopped.value) show() })
  alone.value = !journey
  if (!journey) return
  room = ''
  if (journey.weak) { step = STEPS.length - 1; every = 1000 / 30 }
  ready.value = true
  set()
  show()
  if (paused.value) stopped.value = true
  else wake()
}

onMounted(async () => {
  // The earth is on the page at once; the rest of the way is fetched while the reader looks at it.
  try { make = (await import('./journey')).createJourney } catch { alone.value = true; return }
  const canvas = stage.value
  if (!canvas) return
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', start)
  start()
  placed()
  window.addEventListener('scroll', placed, { passive: true })
  window.addEventListener('wheel', wheel, { passive: true })
  window.addEventListener('touchstart', touch, { passive: true })
  window.addEventListener('touchmove', swipe, { passive: true })
  if (typeof ResizeObserver !== 'undefined') {
    const size = new ResizeObserver(set)
    size.observe(canvas)
    watchers.push(size)
  }
  if (typeof IntersectionObserver !== 'undefined') {
    const sight = new IntersectionObserver((entries) => {
      seen = entries[entries.length - 1]!.isIntersecting
      if (!seen) sleep()
      else if (!stopped.value) wake()
    })
    sight.observe(canvas)
    watchers.push(sight)
  }
  const theme = new MutationObserver(set)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  watchers.push(theme)
})
watch(locale, () => requestAnimationFrame(set))
const calm = () => { if (motion?.matches && !paused.value) toggle() }
motion?.addEventListener?.('change', calm)
onBeforeUnmount(() => {
  sleep()
  motion?.removeEventListener?.('change', calm)
  watchers.forEach((one) => one.disconnect())
  watchers = []
  window.removeEventListener('scroll', placed)
  window.removeEventListener('wheel', wheel)
  window.removeEventListener('touchstart', touch)
  window.removeEventListener('touchmove', swipe)
  stage.value?.removeEventListener('webglcontextlost', lost)
  stage.value?.removeEventListener('webglcontextrestored', start)
  journey?.end()
  journey = undefined
})

/** For the browser checks: goes to a place in the round and draws it. */
defineExpose({ seek(to: number) { at = ((to % ROUND) + ROUND) % ROUND; set(); show() } })
</script>

<style scoped>
/* Behind everything on the poster, and before the earth: the slogans lie on it. */
.ag-ipcheck-globe { z-index: -2; }
.ag-journey-stage { position: absolute; z-index: -1; inset: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none; }
.ag-journey-ready { opacity: 1; }
/* The two ways to lead it are twins in the lower corners, on the line of the page's own walls. */
.ag-journey-tools { position: absolute; inset: auto 0 0; display: flex; justify-content: space-between; height: 0; }
:root body .ag-journey-tool:not(#ag) { display: grid; place-items: center; width: var(--ag-band); height: var(--ag-band); transform: translateY(-100%); border: 0; background: var(--ag-paper); color: var(--ag-ink); cursor: pointer; }
:root body .ag-journey-tool:hover:not(#ag) { background: var(--ag-hover); }
:root body .ag-journey-tool:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-1 * var(--ag-space-02)); }
@media (max-width: 767px) { .ag-journey-tools { inset: 0 0 auto; } :root body .ag-journey-tool:not(#ag) { transform: none; background: transparent; } }
</style>
