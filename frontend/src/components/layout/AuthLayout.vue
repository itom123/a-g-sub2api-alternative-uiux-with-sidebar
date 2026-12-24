<template>
  <!-- One sheet, one axis: the mark, its log, one frame and the foot. The frame is the same size at the same place for
       every step (sign in, code, agreement, external account, expired link, waiting), so only the words in it change. -->
  <div class="ag-auth" data-testid="auth-layout">
    <section class="ag-auth-terminal" :aria-label="siteName">
      <canvas ref="noiseCanvas" class="ag-auth-noise" aria-hidden="true" />
      <!-- The mark alone: it is the letters AG, so no wordmark repeats it here (owner, 6 December 2026). -->
      <AgGlitchMark class="ag-auth-mark" size="100%" :label="siteName" />
      <ol v-if="log" class="ag-auth-log" aria-hidden="true">
        <li v-for="(line, index) in lines" :key="index" :data-line="line.prompt + line.text">
          <span v-if="typedLines[index]"><span class="ag-auth-prompt">{{ line.prompt }}</span>{{ typedLines[index]?.text }}<span v-if="index === typedLines.length - 1" class="ag-auth-caret">_</span></span>
        </li>
      </ol>
      <p v-if="log" class="sr-only">{{ siteSubtitle }}</p>
    </section>

    <main class="ag-auth-main">
      <section class="ag-set ag-auth-frame" :aria-labelledby="titleId">
        <!-- The theme's square at the right wall is answered by an empty one at the left. -->
        <header class="ag-auth-head">
          <span />
          <!-- The one part that stays while the steps change, so it says each new step aloud. -->
          <h1 :id="titleId" :data-long="long" aria-live="polite">{{ title }}</h1>
          <ThemeToggle />
        </header>
        <slot />
      </section>
    </main>

    <footer class="ag-auth-foot">© {{ currentYear }} {{ siteName }} · {{ t('auth.terminal.rights') }}</footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useDocumentVisibility, usePreferredReducedMotion } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { GLITCH_SIGNS, useGlitchClock } from '@/components/brand/glitchClock'
import { useAppStore } from '@/stores'
import { DEFAULT_SITE_NAME } from '@/utils/branding'

const props = withDefaults(defineProps<{
  title: string
  /** The session log under the mark; a page that signs nobody in has none. */
  log?: boolean
}>(), { log: true })

const titleId = useId()
/** The squares stand beside a title that fits one line between them (220px on a phone, 494px elsewhere); a longer one
    takes their room. The type is monospaced, so its length is known: 11.4px a letter, 19px a Chinese character. */
const long = computed(() => {
  const width = [...props.title].reduce((sum, char) => sum + (char > '\u2e80' ? 19 : 11.4), 0)
  return width > 494 ? 'always' : width > 220 ? 'phone' : undefined
})
const appStore = useAppStore()
const { t } = useI18n()

const siteName = computed(() => appStore.siteName || DEFAULT_SITE_NAME)
const siteSubtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle || 'Subscription to API Conversion Platform')
const currentYear = computed(() => new Date().getFullYear())
const host = computed(() => (typeof window !== 'undefined' ? window.location.host : ''))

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
const reducedMotion = usePreferredReducedMotion()
const visibility = useDocumentVisibility()
let typer: ReturnType<typeof setInterval> | undefined
function finishTyping() {
  if (typer) clearInterval(typer)
  typer = undefined
  typed.value = Number.POSITIVE_INFINITY
}
onMounted(() => {
  appStore.fetchPublicSettings()
  if (reducedMotion.value === 'reduce' || visibility.value === 'hidden') return
  typed.value = 0
  const total = computed(() => lines.value.reduce((sum, line) => sum + line.text.length, 0))
  typer = setInterval(() => {
    typed.value += 2
    if (typed.value >= total.value) finishTyping()
  }, 28)
})
watch([reducedMotion, visibility], () => {
  if (reducedMotion.value === 'reduce' || visibility.value === 'hidden') finishTyping()
})
onBeforeUnmount(finishTyping)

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

  // Half a row and its reflection, set out from the page's axis: the texture is as symmetrical as the page on it.
  const columns = Math.ceil(width / 14) + 1
  const rows = Math.ceil(height / LINE) + 1
  const tick = frame.value.phase === 'rest' ? 0 : frame.value.tick
  const next = tick ? [tick % rows, (tick * 7) % rows] : []
  const paint = (index: number) => {
    const top = index * LINE - 4
    context.clearRect(0, top, width, LINE)
    const seed = next.includes(index) ? index + tick * 1000 : index
    const half = row(seed, columns)
    context.fillText([...half].reverse().join('') + half, width / 2, top)
  }
  if (resized || reset || width !== lastWidth || height !== lastHeight) {
    lastWidth = width
    lastHeight = height
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)
    const style = getComputedStyle(canvas)
    context.font = `12px ${style.getPropertyValue('--ag-font-mono') || 'monospace'}`
    context.fillStyle = style.getPropertyValue('--ag-ink').trim() || 'currentColor'
    context.globalAlpha = 0.095
    context.textBaseline = 'top'
    context.textAlign = 'center'
    for (let i = 0; i < rows; i++) paint(i)
  } else {
    // Restore the previous two rows and draw the next two.
    for (const index of new Set([...changedRows, ...next])) paint(index)
  }
  changedRows = next
}

let theme: MutationObserver | undefined
let resize: ResizeObserver | undefined
onMounted(() => {
  drawNoise(true)
  // Theme changes do not resize the canvas. Repaint its ink in place.
  const root = document.documentElement
  let dark = root.classList.contains('dark')
  theme = new MutationObserver(() => {
    const next = root.classList.contains('dark')
    if (next === dark) return
    dark = next
    drawNoise(true)
  })
  theme.observe(root, { attributes: true, attributeFilter: ['class'] })
  if (typeof ResizeObserver !== 'undefined' && noiseCanvas.value) {
    resize = new ResizeObserver(() => drawNoise())
    resize.observe(noiseCanvas.value)
  }
  if (document.fonts?.status === 'loading') void document.fonts.ready.then(() => drawNoise(true))
})
onBeforeUnmount(() => {
  theme?.disconnect()
  resize?.disconnect()
})
watch(() => frame.value.tick, () => drawNoise())
</script>

<style scoped>
/* The page: mark, log, frame and foot on one axis. The top margin depends on the window alone, never on the step, so the
   mark and the frame stand still while the steps change. The scrollbar's lane has a twin at the left wall: the page's axis
   is the window's axis, with and without a scrollbar. */
:global(html:has(.ag-auth)) { scrollbar-gutter: stable both-edges; }
:root body .ag-auth:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr; justify-items: center; padding: var(--ag-margin) var(--ag-margin) 0; padding-top: max(var(--ag-margin), round(down, (100dvh - var(--ag-auth-span)) / 2, 4px)); }
.ag-auth { --ag-auth-span: 760px; }
.ag-auth:not(:has(.ag-auth-log)) { --ag-auth-span: 664px; }
:root body .ag-auth-terminal:not(#ag) { position: static; display: grid; grid-template-columns: minmax(0, 1fr); justify-content: stretch; justify-items: center; gap: calc(var(--ag-u) * 1.5); width: 100%; margin: 0; padding: 0 0 calc(var(--ag-u) * 2); overflow: visible; }
/* The texture hangs at both sides of the window like a curtain, leaves the axis clear and stays while a long page moves. */
:root body .ag-auth-noise:not(#ag) { position: fixed; mask-image: linear-gradient(to right, black, transparent calc(50% - 320px), transparent calc(50% + 320px), black); }
:root body .ag-auth-mark:not(#ag) { position: relative; width: 240px; height: 136px; margin: 0; }
/* The log is one block on the axis: its lines share one left edge and keep their final width while the words type in. The
   caret hangs outside it. */
:root body .ag-auth-log:not(#ag) { position: relative; gap: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-auth-log > li::before, .ag-auth-log > li > span { padding-inline-start: 2ch; text-indent: -2ch; white-space: pre-wrap; }
.ag-auth-caret { position: absolute; text-indent: 0; }
:root body .ag-auth-main:not(#ag) { position: relative; display: block; width: 100%; max-width: 640px; padding: 0; }
:root body .ag-auth-foot:not(#ag) { position: relative; align-self: end; padding: 14px 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: var(--ag-term-faint) !important; }

/* The frame: head 48, room 276, floor 48 (a captcha that shows itself takes 97 of the room). A step with less to say
   leaves the room emptier, not the frame smaller. The stage is the part of a step down to its floor: what stands under it
   (the ways in from outside, the reason why the last try stopped) adds itself to the frame, so the main button is at the
   same place with and without it. */
:root body .ag-auth-frame:not(#ag) { --height: var(--ag-auth-height, 376px); grid-template-rows: auto minmax(0, 1fr); min-height: var(--height); }
.ag-auth-frame :deep(.ag-auth-stage) { min-height: calc(var(--height) - var(--ag-band) - 3px); }
.ag-auth-head { display: grid; grid-template-columns: var(--ag-band) minmax(0, 1fr) var(--ag-band); min-height: var(--ag-band); }
:root body .ag-auth-head > h1:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-u); margin: 0; padding-block: 4px; font-size: var(--ag-type-title); font-weight: 700; line-height: 20px; text-align: center; text-wrap: balance; }
.ag-auth-head > h1:not([data-long='always'])::before, .ag-auth-head > h1:not([data-long='always'])::after { content: ''; flex: none; width: 8px; height: 8px; background: var(--ag-zone); }
:root body .ag-auth-head > .ag-theme-toggle:not(#ag) { width: 100%; min-width: 0; height: 100%; border: 0 !important; }

/* A step is a stack of bands in the frame's own lines; its room takes what the frame has left. */
.ag-auth-frame :deep(.ag-auth-step) { display: flex; flex-direction: column; gap: 1px; min-width: 0; background: var(--ag-rule); }
.ag-auth-frame :deep(.ag-auth-step > *) { flex: none; min-width: 0; margin: 0; }
.ag-auth-frame :deep(.ag-auth-step > :is(.ag-auth-step, .ag-auth-body)) { flex: 1 0 auto; }
.ag-auth-frame :deep(.ag-auth-step > :not(.ag-floor, .ag-rooms, .ag-auth-doors, .ag-auth-step)) { background: var(--ag-paper); }
:root body .ag-auth-frame :deep(.ag-floor:not(#ag)) { grid-auto-flow: column; grid-template-columns: none; gap: 1px !important; margin: 0; padding: 0; }
:root body .ag-auth-frame :deep(.ag-floor > .btn:not(#ag)) { height: auto; min-height: var(--ag-band) !important; padding: 4px 8px !important; line-height: 20px; text-align: center; white-space: normal; text-wrap: balance; }
.ag-auth-frame :deep(.ag-auth-body) { align-content: center; }
/* One line on the axis under the fields: the way out of a forgotten password, the address a code went to. */
:root body .ag-auth-frame :deep(.ag-auth-line:not(#ag)) { grid-column: 1 / -1; justify-self: center; margin: 0; overflow-wrap: anywhere; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .ag-auth-frame :deep(a.ag-auth-line:not(#ag)) { padding: 10px var(--ag-u); text-decoration: underline; text-underline-offset: 4px; }
/* A room with one thing to say. */
.ag-auth-frame :deep(.ag-auth-say) { display: grid; justify-items: center; gap: 12px; padding: calc(var(--ag-u) * 1.5); text-align: center; text-wrap: balance; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-say > p:not(#ag)) { margin: 0; border: 0 !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); white-space: pre-line; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-say > p[role='alert']:not(#ag):not(#ag-error))::before { content: '[x]'; display: block; margin: 0 0 8px; font: inherit; font-weight: 700; letter-spacing: 0; }
/* A field alone keeps the middle half; the frame's quarter lines are its edges. */
.ag-auth-frame :deep(.ag-auth-solo) { grid-column: 1 / -1; justify-self: center; width: min(100%, 320px); }

/* Ways in from outside: equal rooms, the mark over its name. */
.ag-auth-frame :deep(.ag-auth-doors) { display: grid; grid-template-columns: repeat(var(--doors), minmax(0, 1fr)); gap: 1px !important; background: var(--ag-rule); }
:root body .ag-auth-frame :deep(.ag-auth-door:not(#ag)) { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 8px; width: 100%; height: 96px; min-height: 0; padding: 24px 4px 0 !important; border: 0 !important; font-size: var(--ag-type-caption); line-height: 16px; overflow-wrap: anywhere; white-space: normal; }
:root body .ag-auth-frame :deep(.ag-auth-door > :is(svg, .ag-auth-letter):not(#ag)) { flex: none; width: 24px; height: 24px; margin: 0; }
/* The site may name a provider at any length: two lines stand here, the whole name in its title. */
:root body .ag-auth-frame :deep(.ag-auth-door-name:not(#ag)) { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
/* A provider without a mark of its own is its first letter in a tile; a shut door is drawn in outline. */
.ag-auth-frame :deep(.ag-auth-letter) { background: var(--ag-ink); font-size: var(--ag-type-body); font-weight: 700; line-height: 24px; text-align: center; }
.ag-auth-frame :deep(.ag-auth-letter)::before { content: attr(data-letter); color: var(--ag-paper) !important; }
:root body .ag-auth-frame :deep(.ag-auth-door:disabled:not(#ag)) { opacity: 1 !important; }
.ag-auth-frame :deep(.ag-auth-door:disabled > .ag-auth-letter) { outline: 1px solid; outline-offset: -1px; background: transparent; }
.ag-auth-frame :deep(.ag-auth-door:disabled > .ag-auth-letter)::before { color: inherit !important; }
:root body .ag-auth-frame :deep(.ag-auth-door-note:not(#ag)) { order: 1; grid-column: 1 / -1; margin: 0; padding: 14px var(--ag-u) 13px; background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }

/* Terms: the sentence that asks, the documents as rooms, consent as one line on the axis. */
.ag-auth-frame :deep(.ag-auth-documents > a) { display: grid; place-items: center; min-height: var(--ag-band); padding: 4px var(--ag-u); font-size: var(--ag-type-body); font-weight: 600; line-height: 20px; text-align: center; text-decoration: underline; text-underline-offset: 4px; }
.ag-auth-frame :deep(.ag-auth-documents > a:is(:hover, :focus-visible)) { outline: 1px solid var(--ag-ink) !important; outline-offset: -5px !important; }
:root body .ag-auth-frame :deep(.ag-auth-consent:not(#ag)) { font-size: var(--ag-type-caption); }
:root body .ag-auth-frame :deep(.ag-auth-consent a:not(#ag)) { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.ag-auth-frame :deep(.ag-auth-document) { display: inline-block; }
:root body .ag-auth-frame :deep(.ag-auth-reason:not(#ag)) { display: grid; place-items: center; margin: 0; padding: 4px var(--ag-u); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }

/* A code and the button that sends it are twins: one height, one floor line. */
:root body .ag-auth-frame :deep(.ag-auth-twin:not(#ag)) { align-self: end; justify-content: center; width: 100%; height: var(--ag-control); padding: 0 8px !important; opacity: 1 !important; }
:root body .ag-auth-frame :deep(.ag-auth-code:not(#ag)) { padding: 0 0 0 .5em !important; font-weight: 700; letter-spacing: .5em; text-align: center; }
/* A label and its aside stand at the two walls of the field. */
:root body .ag-auth-frame :deep(.ag-auth-label:not(#ag)) { display: flex; justify-content: space-between; gap: 8px; }
:root body .ag-auth-frame :deep(.ag-auth-label > span:not(#ag)) { font-size: var(--ag-type-caption); font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.ag-auth-frame :deep(.ag-auth-answer) { position: absolute; inset: 0 0 0 auto; display: grid; place-items: center; width: 40px; pointer-events: none; }
:root body .ag-auth-frame :deep(.ag-auth-answer[data-state='valid']:not(#ag)) { color: var(--ag-good-ink) !important; }
:root body .ag-auth-frame :deep(.ag-auth-answer[data-state='invalid']:not(#ag)) { color: var(--ag-crit-ink) !important; }

/* A value to carry away: its mark stands in the field like the eye in a password. */
:root body .ag-auth-frame :deep(.ag-auth-copy:not(#ag)) { position: absolute; inset: 0 0 0 auto; display: grid; place-items: center; width: 40px; padding: 0; }
:root body .ag-auth-frame :deep(.ag-auth-address:not(#ag)) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }

/* Two ways on: two doors as high as the room. */
.ag-auth-frame :deep(.ag-auth-step > .ag-rooms.ag-auth-body) { align-content: stretch; }
:root body .ag-auth-frame :deep(.ag-auth-choice > button:not(#ag)) { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; min-height: 160px; padding: var(--ag-u); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; }
:root body .ag-auth-frame :deep(.ag-auth-choice > button > svg:not(#ag)) { flex: none; width: 24px; height: 24px; }
:root body .ag-auth-frame :deep(.ag-auth-choice > button:is(:hover, :focus-visible):not(:disabled):not(#ag)) { outline: 1px solid var(--ag-ink) !important; outline-offset: -5px; }
:root body .ag-auth-frame :deep(.ag-auth-note:not(#ag)) { margin: 0; overflow-wrap: anywhere; min-height: 47px; padding: 13px var(--ag-u) 14px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }

/* What the provider knows of the visitor: a name and a picture, taken or left. Beside a form it is one band; alone it is
   the room, and the name and the picture stand over their ticks. */
.ag-auth-frame :deep(.ag-auth-profile > label) { display: flex; align-items: center; justify-content: center; gap: 12px; min-height: 47px; padding: 4px var(--ag-u) 3px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); cursor: pointer; }
.ag-auth-frame :deep(.ag-auth-profile > label > span) { display: flex; flex: none; align-items: center; gap: 8px; }
.ag-auth-frame :deep(.ag-auth-profile > label > strong) { min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.ag-auth-frame :deep(.ag-auth-profile:not(.ag-auth-body) > label > strong) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-auth-frame :deep(.ag-auth-profile > label > img) { flex: none; width: 32px; height: 32px; object-fit: cover; }
.ag-auth-frame :deep(.ag-auth-profile input) { flex: none; margin: 0; }
.ag-auth-frame :deep(.ag-auth-profile.ag-auth-body > label) { flex-direction: column-reverse; gap: var(--ag-u); }
.ag-auth-frame :deep(.ag-auth-profile.ag-auth-body > label > strong) { min-height: 64px; align-content: center; font-size: var(--ag-type-title); line-height: var(--ag-lead-title); text-align: center; }
.ag-auth-frame :deep(.ag-auth-profile.ag-auth-body > label > img) { width: 64px; height: 64px; }

/* Why it stopped, and what must be read first: bands of the frame, on the axis. */
:root body .ag-auth .ag-auth-frame :deep([role='alert']:not(#ag)) { border: 0 !important; }
:root body .ag-auth .ag-auth-frame :deep([role='alert']:not(#ag))::before { content: none; }
:root body .ag-auth-frame :deep(.ag-auth-label > .input-error-text:not(#ag):not(#ag-error)) { margin: 0; line-height: var(--ag-lead-body); white-space: nowrap; color: var(--ag-crit-ink) !important; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-error:not(#ag)) { margin: 0; min-height: 47px; padding: 13px var(--ag-u) 14px; border: 0 !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; color: var(--ag-crit-ink) !important; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-error:not(#ag):not(#ag-error))::before { content: '[x]'; margin: 0 8px 0 0; font: inherit; font-weight: 700; letter-spacing: 0; }
:root body .ag-auth-frame :deep(.ag-private-notice:not(#ag)) { display: grid; justify-items: center; gap: 0; margin: 0 !important; padding: var(--ag-u) !important; border: 0 !important; text-align: center; text-wrap: balance; }
:root body .ag-auth-frame :deep(.ag-private-notice-title:not(#ag)) { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); letter-spacing: 0; }
.ag-auth-frame :deep(.ag-private-notice-title)::before, .ag-auth-frame :deep(.ag-private-notice-title)::after { content: ''; flex: none; width: 8px; height: 8px; background: var(--ag-warn); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
/* A consent is one centred sentence that begins with its box. */
:root body .ag-auth-frame :deep(:is(.ag-private-ack, .ag-auth-consent):not(#ag)) { display: block; min-height: 47px; margin: 0; padding: 13px var(--ag-u) 14px; line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .ag-auth-frame :deep(:is(.ag-private-ack, .ag-auth-consent) > input:not(#ag):not(#ag)) { width: 16px; height: 16px; margin: 0 8px 0 0; vertical-align: -4px; }

/* A captcha the visitor sees is a band of its own; one that opens by itself takes no room until it does. */
.ag-auth-frame :deep(.ag-auth-captcha) { display: grid; justify-items: center; }
.ag-auth-frame :deep(.ag-auth-captcha:not(:has(*))) { display: none; }
.ag-auth-frame :deep(.ag-auth-captcha:has(> [data-testid^='tencent'])) { padding: var(--ag-u); }
.ag-auth-frame :deep(.ag-auth-captcha:has(> .fixed)) { position: absolute; }

@media (max-width: 767px) {
  :root body .ag-auth-terminal:not(#ag) { gap: 12px; padding-bottom: calc(var(--ag-u) * 1.5); }
  :root body .ag-auth-mark:not(#ag) { width: 160px; height: 92px; }
  :root body .ag-auth-frame:not(#ag) { --height: var(--ag-auth-height, 436px); }
  :root body .ag-auth-head > h1:not(#ag) { gap: 12px; }
  .ag-auth-head > h1[data-long]::before, .ag-auth-head > h1[data-long]::after { display: none; }
  .ag-auth-frame :deep(.ag-auth-solo) { width: 100%; }
  :root body .ag-auth-log:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
  :root body .ag-auth-noise:not(#ag) { position: absolute; height: 208px; mask-image: linear-gradient(to right, black, transparent 32%, transparent 68%, black); }
  /* What is read before signing speaks at the reading size on a phone. */
  :root body .ag-auth-frame :deep(.ag-private-notice:not(#ag)) { gap: 8px; }
  :root body .ag-auth-frame :deep(:is(.ag-auth-consent, .ag-auth-note):not(#ag)) { font-size: var(--ag-type-body); }
  :root body .ag-auth-frame :deep(:is(.ag-private-ack, .ag-auth-consent) > input:not(#ag):not(#ag)) { vertical-align: -3px; }
  /* In a band half a phone wide the ticked name and the ticked picture speak for themselves. */
  .ag-auth-frame :deep(.ag-auth-profile:not(.ag-auth-body) > label > span > span) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='6']), .ag-auth-frame :deep(.ag-auth-doors[data-doors='7']) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='7'] > :first-child) { grid-column: 1 / -1; }
  /* Five in a row would cut their names: two halves over three thirds. */
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='5']) { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='5'] > .ag-auth-door) { grid-column: span 2; }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='5'] > .ag-auth-door:nth-of-type(-n + 2)) { grid-column: span 3; }
}
/* A short window gives the height to the frame, so its floor stays in view. */
@media (min-width: 768px) and (max-height: 720px) { :root body .ag-auth-mark:not(#ag) { width: 160px; height: 92px; } :root body .ag-auth-terminal:not(#ag) { gap: var(--ag-u); } }
@media (max-width: 767px) and (max-height: 700px) { :root body .ag-auth-mark:not(#ag) { width: 120px; height: 68px; } :root body .ag-auth-terminal:not(#ag) { gap: 8px; } }
@media (max-height: 620px) { :root body .ag-auth-log:not(#ag) { display: none; } }
</style>
