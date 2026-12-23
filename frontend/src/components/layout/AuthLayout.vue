<template>
  <div class="ag-auth" data-testid="auth-layout">
    <!-- Sign-in, sign-up and every other auth page (owner, 6 December 2026: "completely redesign log-in page … make it
       cooler and shift away from the original design"). Two fields on the golden section: a terminal panel (61.8%) that
       carries the glitching AG mark and a short session log over a field of ASCII noise, and the form on
       paper (38.2%) under a mono path. On phones the terminal is a band above the form. Patterns taken from the design
       references: the brand as its own ASCII art and bracket markers (opencode.ai), mono eyebrows (x.ai), one dark
       terminal surface as the page's only picture; the rest is AG's ink, paper, square and golden-section system. -->
    <section class="ag-auth-terminal" :aria-label="siteName">
      <canvas ref="noiseCanvas" class="ag-auth-noise" aria-hidden="true" />
      <!-- The host alone: the page's path already heads the form on the paper side (> login), so the terminal does not
           repeat it as an all-caps label. -->
      <header class="ag-auth-terminal-top">
        <span class="ag-auth-host">{{ host }}</span>
      </header>
      <div class="ag-auth-terminal-body">
        <!-- The mark alone: it is the letters AG, so no wordmark repeats it here (owner, 6 December 2026). -->
        <AgGlitchMark class="ag-auth-mark" size="100%" :label="siteName" />
        <ol class="ag-auth-log" aria-hidden="true">
          <li v-for="(line, index) in typedLines" :key="index"><span class="ag-auth-prompt">{{ line.prompt }}</span>{{ line.text }}<span v-if="index === typedLines.length - 1" class="ag-auth-caret">_</span></li>
        </ol>
        <p class="sr-only">{{ siteSubtitle }}</p>
      </div>
      <footer class="ag-auth-terminal-foot">© {{ currentYear }} {{ siteName }} · {{ t('auth.terminal.rights') }}</footer>
    </section>

    <main class="ag-auth-main">
      <div class="ag-auth-main-top">
        <span class="ag-auth-path">&gt; {{ path }}</span>
        <ThemeToggle />
      </div>
      <div class="ag-auth-form">
        <slot />
      </div>
      <div class="ag-auth-footer">
        <slot name="footer" />
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { GLITCH_SIGNS, useGlitchClock } from '@/components/brand/glitchClock'
import { useAppStore } from '@/stores'
import { DEFAULT_SITE_NAME } from '@/utils/branding'

const appStore = useAppStore()
const route = useRoute()
const { t } = useI18n()

const siteName = computed(() => appStore.siteName || DEFAULT_SITE_NAME)
const siteSubtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle || 'Subscription to API Conversion Platform')
const currentYear = computed(() => new Date().getFullYear())
const host = computed(() => (typeof window !== 'undefined' ? window.location.host : ''))
/** The page as a terminal path: /login reads "> login", /auth/oidc/callback "> auth/oidc/callback". */
const path = computed(() => (route?.path || '/').replace(/^\/+/, '') || 'home')

// The session log types itself once, line by line; reduced motion shows it whole.
const lines = computed(() => [
  { prompt: '$ ', text: `${t('auth.terminal.connect')} ${host.value}` },
  { prompt: '> ', text: siteSubtitle.value },
  { prompt: '> ', text: t('auth.terminal.awaiting') },
])
const typed = ref(Number.POSITIVE_INFINITY)
const typedLines = computed(() => {
  let left = typed.value
  const out: Array<{ prompt: string; text: string }> = []
  for (const line of lines.value) {
    if (left <= 0) break
    out.push({ prompt: line.prompt, text: line.text.slice(0, Math.max(0, left)) })
    left -= line.text.length
  }
  return out
})
let typer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  appStore.fetchPublicSettings()
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) return
  typed.value = 0
  const total = () => lines.value.reduce((sum, line) => sum + line.text.length, 0)
  typer = setInterval(() => {
    typed.value += 2
    if (typed.value >= total()) { typed.value = Number.POSITIVE_INFINITY; if (typer) clearInterval(typer) }
  }, 28)
})
onBeforeUnmount(() => { if (typer) clearInterval(typer) })

// A field of faint ASCII signs behind the terminal, drawn on a canvas (it is texture, not text); on the mark's glitch
// frames two of its rows re-scramble.
const frame = useGlitchClock()
const noiseCanvas = ref<HTMLCanvasElement | null>(null)
const NOISE = `${GLITCH_SIGNS}.:+=·`
const LINE = 19
// This texture is decorative. Keep a single backing store under 4 MiB (RGBA).
const MAX_NOISE_PIXELS = 1024 * 1024
let changedRows: number[] = []
let lastWidth = 0
let lastHeight = 0
function row(seed: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    const n = Math.abs(Math.sin(seed * 91.17 + i * 12.9898) * 43758.5453)
    const pick = n - Math.floor(n)
    out += pick < 0.55 ? ' ' : NOISE[Math.floor(pick * 97) % NOISE.length]
  }
  return out
}
function drawNoise(reset = false) {
  const canvas = noiseCanvas.value
  if (!canvas) return
  const context = canvas.getContext('2d')
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!context || !width || !height) return
  const ratio = Math.min(1, Math.sqrt(MAX_NOISE_PIXELS / (width * height)))
  const pixelWidth = Math.max(1, Math.floor(width * ratio))
  const pixelHeight = Math.max(1, Math.floor(height * ratio))
  const resized = canvas.width !== pixelWidth || canvas.height !== pixelHeight
  if (resized) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }

  const columns = Math.ceil(width / 7) + 2
  const rows = Math.ceil(height / LINE) + 1
  const tick = frame.value.phase === 'rest' ? 0 : frame.value.tick
  const next = tick ? [tick % rows, (tick * 7) % rows] : []
  const paint = (index: number) => {
    const top = index * LINE - 4
    context.clearRect(0, top, width, LINE)
    const seed = next.includes(index) ? index + tick * 1000 : index
    context.fillText(row(seed, columns), -4, top)
  }
  if (resized || reset || width !== lastWidth || height !== lastHeight) {
    lastWidth = width
    lastHeight = height
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)
    context.font = `12px ${getComputedStyle(canvas).getPropertyValue('--ag-font-mono') || 'monospace'}`
    context.fillStyle = 'rgba(242, 242, 242, 0.075)'
    context.textBaseline = 'top'
    for (let i = 0; i < rows; i++) paint(i)
  } else {
    // Restore the previous two rows and draw the next two.
    for (const index of new Set([...changedRows, ...next])) paint(index)
  }
  changedRows = next
}

let resize: ResizeObserver | undefined
onMounted(() => {
  drawNoise(true)
  if (typeof ResizeObserver !== 'undefined' && noiseCanvas.value) {
    resize = new ResizeObserver(() => drawNoise())
    resize.observe(noiseCanvas.value)
  }
  if (document.fonts?.status === 'loading') void document.fonts.ready.then(() => drawNoise(true))
})
onBeforeUnmount(() => resize?.disconnect())
watch(() => frame.value.tick, () => drawNoise())
</script>
