<template>
  <canvas ref="canvas" class="ag-snow" aria-hidden="true" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { glitchSign, useGlitchClock } from '@/components/brand/glitchClock'

/** `sparse`: fewer flakes, for the sign-in pages, which have a field of signs of their own. */
const props = defineProps<{ sparse?: boolean }>()

interface Flake { x: number; y: number; speed: number; phase: number; sign: string }

const SIGNS = ['*', '*', '*', '+']
const SIZE = 16
// Stepped like the mark's GIF, which also keeps the cost of a full-screen canvas low.
const FRAME_MS = 80
const SLIP = [14, -20, 9]

const canvas = ref<HTMLCanvasElement | null>(null)
const clock = useGlitchClock()
let flakes: Flake[] = []
let width = 0
let height = 0
let timer: ReturnType<typeof setInterval> | undefined
let motion: MediaQueryList | undefined
let time = 0

function flake(y: number): Flake {
  return {
    x: Math.random() * width,
    y,
    speed: 2 + Math.random() * 2,
    phase: Math.random() * Math.PI * 2,
    sign: SIGNS[Math.floor(Math.random() * SIGNS.length)]!,
  }
}

function resize() {
  const element = canvas.value
  if (!element) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  width = window.innerWidth
  height = window.innerHeight
  element.width = Math.round(width * ratio)
  element.height = Math.round(height * ratio)
  element.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0)
  const count = Math.min(90, Math.round((width * height) / (props.sparse ? 48000 : 16000)))
  flakes = Array.from({ length: count }, () => flake(Math.random() * height))
}

function draw() {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return
  time += FRAME_MS / 1000
  const style = getComputedStyle(element)
  const { phase, tick } = clock.value
  const sliced = phase === 'slice' || phase === 'slice-back'
  // A slow gust: the whole sky leans one way, then the other.
  const wind = Math.sin(time / 7) * 1.4
  context.clearRect(0, 0, width, height)
  context.font = `700 ${SIZE}px ${style.fontFamily}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  flakes.forEach((item, index) => {
    item.y += item.speed
    item.x += wind + Math.sin(time + item.phase) * 0.6
    if (item.y > height + 24) Object.assign(item, flake(-24))
    if (item.x < -24) item.x = width + 24
    if (item.x > width + 24) item.x = -24
    const sign = phase === 'ascii' ? glitchSign(tick, index) : item.sign
    const band = Math.min(SLIP.length - 1, Math.max(0, Math.floor((item.y / height) * SLIP.length)))
    const x = item.x + (sliced ? SLIP[band]! * (phase === 'slice' ? 1 : -1) : 0)
    if (sliced) {
      context.globalAlpha = 0.4
      context.fillStyle = style.getPropertyValue('--ag-zone-money')
      context.fillText(sign, x - 3, item.y)
      context.fillStyle = style.getPropertyValue('--ag-zone-connect')
      context.fillText(sign, x + 3, item.y)
      context.globalAlpha = 1
    }
    context.fillStyle = style.color
    context.fillText(sign, x, item.y)
  })
}

function sync() {
  clearInterval(timer)
  timer = undefined
  if (motion?.matches) canvas.value?.getContext('2d')?.clearRect(0, 0, width, height)
  else if (!document.hidden) timer = setInterval(draw, FRAME_MS)
}

watch(() => props.sparse, resize)

onMounted(() => {
  motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  motion?.addEventListener?.('change', sync)
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('resize', resize)
  document.documentElement.classList.add('ag-snowing')
  resize()
  sync()
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('ag-snowing')
  clearInterval(timer)
  motion?.removeEventListener?.('change', sync)
  document.removeEventListener('visibilitychange', sync)
  window.removeEventListener('resize', resize)
})
</script>

<style>
/* The snow lies on the paper, behind the page: frames are filled with paper, so no figure is read through a flake.
   The body and the wrappers as large as the window paint the paper of html again; they let the snow through.
   A class on html, never body:has(.ag-snow): with that, each menu that opened restyled the whole page. */
.ag-snow { position: fixed; inset: 0; z-index: -1; width: 100%; height: 100%; font-family: var(--ag-font-mono); pointer-events: none; }
:root.ag-snowing body:not(#ag), :root.ag-snowing body :is(.ag-shell, .ag-app-main, .ag-landing, .ag-ipcheck, .ag-auth, .ag-auth-terminal, .lookup):not(#ag) { background: transparent !important; }
:root body .ag-snow:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), var(--ag-paper)) !important; }
html.dark body .ag-snow:not(#ag) { color: color-mix(in srgb, var(--ag-ink) 24%, var(--ag-paper)) !important; }
@media print { .ag-snow { display: none; } }
</style>
